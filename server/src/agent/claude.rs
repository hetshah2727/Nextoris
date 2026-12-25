//! Runs the Claude Code CLI headless in a project folder and turns its
//! `stream-json` output into progress steps.
//!
//! ```text
//! claude -p --output-format stream-json --verbose --permission-mode acceptEdits \
//!        --allowedTools "Read,Edit,…" --append-system-prompt "<protocol>" [--resume <session>]
//! ```
//!
//! The prompt goes in on stdin (no length limit, no shell quoting). Each line
//! of stdout is one JSON event: `system/init` carries the session id,
//! `assistant` carries text and tool calls, `result` closes the run.

use std::{
    fmt,
    path::{Path, PathBuf},
    process::Stdio,
};

use anyhow::{anyhow, Context, Result};
use serde_json::Value;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::Command,
};
use tokio_util::sync::CancellationToken;

use crate::{config::ClaudeConfig, providers::mock::truncate};

/// Tells Claude how to behave when driven by Nextoris: no terminal, no git,
/// and a machine-readable way to ask the user something.
pub const PROTOCOL: &str = "You are being driven by Nextoris, a voice assistant. The user is not \
watching this terminal and cannot answer prompts here.\n\
- Make the requested change directly in this project.\n\
- Do not commit, create branches, merge or push: Nextoris keeps every task on its own git branch.\n\
- If you truly cannot continue without a decision from the user, stop and end your final message \
with exactly one block like this (2 to 4 short options):\n\
```nextoris-question\n{\"question\": \"Should the banner show to logged-out visitors?\", \"options\": [\"Yes, everyone\", \"Only logged-in users\"]}\n```\n\
- Otherwise end your final message with one short sentence saying what you changed.";

/// The run was stopped on purpose (the user pressed stop).
#[derive(Debug)]
pub struct Cancelled;

impl fmt::Display for Cancelled {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("stopped")
    }
}
impl std::error::Error for Cancelled {}

pub struct RunSpec<'a> {
    pub cwd: &'a Path,
    pub prompt: &'a str,
    /// Continue this Claude session (follow-ups and answers keep Claude's memory of the task).
    pub resume: Option<&'a str>,
    /// Extra folders Claude may read, e.g. where screenshots are saved.
    pub add_dirs: &'a [PathBuf],
}

#[derive(Debug, Default)]
pub struct RunOutput {
    pub session_id: Option<String>,
    /// Claude's final message.
    pub text: String,
    pub is_error: bool,
    /// Files Claude wrote or edited (used when the project isn't a git repo).
    pub edited: Vec<String>,
}

/// `claude --version`, to check at startup that the CLI is installed.
pub async fn version(bin: &str) -> Result<String> {
    let out = Command::new(bin).arg("--version").output().await.with_context(|| format!("running `{bin} --version`"))?;
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

pub async fn run(
    cfg: &ClaudeConfig,
    spec: RunSpec<'_>,
    cancel: &CancellationToken,
    mut on_step: impl FnMut(String) + Send,
) -> Result<RunOutput> {
    let mut cmd = Command::new(&cfg.bin);
    cmd.current_dir(spec.cwd)
        .arg("-p")
        .args(["--output-format", "stream-json", "--verbose"])
        .args(["--permission-mode", &cfg.permission_mode])
        .args(["--allowedTools", &cfg.allowed_tools])
        .args(["--append-system-prompt", PROTOCOL]);
    if let Some(m) = &cfg.model {
        cmd.args(["--model", m]);
    }
    if let Some(n) = cfg.max_turns {
        cmd.args(["--max-turns", &n.to_string()]);
    }
    if let Some(s) = spec.resume {
        cmd.args(["--resume", s]);
    }
    for d in spec.add_dirs {
        cmd.arg("--add-dir").arg(d);
    }
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);

    let mut child = cmd
        .spawn()
        .with_context(|| format!("starting `{}` (is Claude Code installed on the server and on PATH?)", cfg.bin))?;

    let mut stdin = child.stdin.take().expect("piped stdin");
    stdin.write_all(spec.prompt.as_bytes()).await?;
    drop(stdin);

    // keep the tail of stderr for error messages
    let mut stderr = child.stderr.take().expect("piped stderr");
    let stderr_task = tokio::spawn(async move {
        let mut buf = Vec::new();
        let _ = stderr.read_to_end(&mut buf).await;
        let s = String::from_utf8_lossy(&buf).to_string();
        s.chars().rev().take(2000).collect::<Vec<_>>().into_iter().rev().collect::<String>()
    });

    let mut lines = BufReader::new(child.stdout.take().expect("piped stdout")).lines();
    let mut out = RunOutput::default();
    let mut texts: Vec<String> = Vec::new();
    let mut result_text: Option<String> = None;

    loop {
        tokio::select! {
            _ = cancel.cancelled() => {
                let _ = child.kill().await;
                return Err(Cancelled.into());
            }
            line = lines.next_line() => {
                let Some(line) = line? else { break };
                let Ok(ev) = serde_json::from_str::<Value>(&line) else { continue };
                match ev.get("type").and_then(Value::as_str) {
                    Some("system") => {
                        if let Some(id) = ev.get("session_id").and_then(Value::as_str) {
                            out.session_id = Some(id.to_string());
                        }
                    }
                    Some("assistant") => {
                        let blocks = ev.pointer("/message/content").and_then(Value::as_array).cloned().unwrap_or_default();
                        for b in blocks {
                            match b.get("type").and_then(Value::as_str) {
                                Some("text") => {
                                    if let Some(t) = b.get("text").and_then(Value::as_str) {
                                        texts.push(t.to_string());
                                    }
                                }
                                Some("tool_use") => {
                                    let name = b.get("name").and_then(Value::as_str).unwrap_or("tool");
                                    let input = b.get("input").cloned().unwrap_or(Value::Null);
                                    if matches!(name, "Edit" | "MultiEdit" | "Write" | "NotebookEdit") {
                                        if let Some(p) = input.get("file_path").or_else(|| input.get("notebook_path")).and_then(Value::as_str) {
                                            let rel = relative(p, spec.cwd);
                                            if !out.edited.contains(&rel) {
                                                out.edited.push(rel);
                                            }
                                        }
                                    }
                                    on_step(describe(name, &input, spec.cwd));
                                }
                                _ => {}
                            }
                        }
                    }
                    Some("result") => {
                        result_text = ev.get("result").and_then(Value::as_str).map(str::to_string);
                        out.is_error = ev.get("is_error").and_then(Value::as_bool).unwrap_or(false);
                        if let Some(id) = ev.get("session_id").and_then(Value::as_str) {
                            out.session_id = Some(id.to_string());
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    let status = child.wait().await?;
    let stderr_tail = stderr_task.await.unwrap_or_default();

    match result_text {
        Some(t) => out.text = t,
        None if status.success() => out.text = texts.last().cloned().unwrap_or_default(),
        None => {
            return Err(anyhow!(
                "Claude Code exited with {status} without finishing. {}",
                truncate(stderr_tail.trim(), 600)
            ))
        }
    }
    Ok(out)
}

/// One human line per tool call, shown as a progress step in the chat.
fn describe(name: &str, input: &Value, cwd: &Path) -> String {
    let s = |k: &str| input.get(k).and_then(Value::as_str);
    let path = |k: &str| s(k).map(|p| relative(p, cwd)).unwrap_or_else(|| "a file".into());
    match name {
        "Read" => format!("Reading {}", path("file_path")),
        "Edit" | "MultiEdit" => format!("Editing {}", path("file_path")),
        "Write" => format!("Writing {}", path("file_path")),
        "NotebookEdit" => format!("Editing {}", path("notebook_path")),
        "Glob" | "Grep" => match s("pattern") {
            Some(p) => format!("Searching for {}", truncate(p, 50)),
            None => "Searching the code".into(),
        },
        "Bash" => format!("Running `{}`", truncate(s("command").unwrap_or("a command"), 70)),
        "TodoWrite" => "Planning the steps".into(),
        "WebSearch" | "WebFetch" => "Looking things up online".into(),
        "Task" | "Agent" => "Handing part of the work to a helper".into(),
        other => format!("Using {other}"),
    }
}

fn relative(p: &str, cwd: &Path) -> String {
    let path = Path::new(p);
    path.strip_prefix(cwd).unwrap_or(path).to_string_lossy().replace('\\', "/")
}

/// Claude's question, when its final message ends with a `nextoris-question` block.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct Question {
    pub question: String,
    #[serde(default)]
    pub options: Vec<String>,
}

/// Splits Claude's final message into the text before the question block and the question.
pub fn parse_question(text: &str) -> (String, Option<Question>) {
    const OPEN: &str = "```nextoris-question";
    let Some(start) = text.find(OPEN) else { return (text.trim().to_string(), None) };
    let rest = &text[start + OPEN.len()..];
    let Some(end) = rest.find("```") else { return (text.trim().to_string(), None) };
    match serde_json::from_str::<Question>(rest[..end].trim()) {
        Ok(q) if !q.question.trim().is_empty() => (text[..start].trim().to_string(), Some(q)),
        _ => (text.trim().to_string(), None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_question_block() {
        let t = "I looked at the page.\n```nextoris-question\n{\"question\": \"Dark or light?\", \"options\": [\"Dark\", \"Light\"]}\n```";
        let (body, q) = parse_question(t);
        assert_eq!(body, "I looked at the page.");
        let q = q.unwrap();
        assert_eq!(q.question, "Dark or light?");
        assert_eq!(q.options, vec!["Dark", "Light"]);
    }

    #[test]
    fn plain_text_has_no_question() {
        let (body, q) = parse_question("Made the button green.");
        assert_eq!(body, "Made the button green.");
        assert!(q.is_none());
    }

    #[test]
    fn describes_tools() {
        let cwd = Path::new("/srv/shop");
        let input = serde_json::json!({ "file_path": "/srv/shop/src/Button.tsx" });
        assert_eq!(describe("Edit", &input, cwd), "Editing src/Button.tsx");
        let bash = serde_json::json!({ "command": "npm run lint" });
        assert_eq!(describe("Bash", &bash, cwd), "Running `npm run lint`");
    }
}
