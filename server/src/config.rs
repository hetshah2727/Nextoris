use std::{env, net::SocketAddr, path::PathBuf};

use anyhow::{bail, Context, Result};

/// Everything the server reads from the environment (or `server/.env`).
/// See `.env.example` for what each value does.
#[derive(Clone)]
pub struct Config {
    pub bind: SocketAddr,
    /// Shared secret the web app sends as `Authorization: Bearer …` (or `?token=` on the WebSocket).
    pub token: String,
    pub projects_file: PathBuf,
    pub projects_json: Option<String>,
    pub data_dir: PathBuf,
    pub database_url: Option<String>,
    pub cors_origins: Vec<String>,
    pub claude: ClaudeConfig,
    pub providers: ProviderConfig,
}

#[derive(Clone, Debug)]
pub struct ClaudeConfig {
    /// The Claude Code CLI binary (`claude`, or a full path).
    pub bin: String,
    pub model: Option<String>,
    /// `acceptEdits` (default): file edits go through, other tools only if allowed below.
    pub permission_mode: String,
    /// Claude Code permission rules, comma separated, e.g. `Read,Edit,Bash(npm run test:*)`.
    pub allowed_tools: String,
    pub max_turns: Option<u32>,
}

#[derive(Clone, Debug)]
// the URL/key fields are only read by the HTTP adapters
#[cfg_attr(not(feature = "http-providers"), allow(dead_code))]
pub struct ProviderConfig {
    /// `mock` or `http`
    pub reply: String,
    pub reply_url: Option<String>,
    pub reply_key: Option<String>,
    /// `template` or `http`
    pub prompt: String,
    pub prompt_url: Option<String>,
    pub prompt_key: Option<String>,
    /// `none` or `http`
    pub voice: String,
    pub voice_stt_url: Option<String>,
    pub voice_tts_url: Option<String>,
    pub voice_key: Option<String>,
}

fn var(name: &str) -> Option<String> {
    env::var(name).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

const DEFAULT_ALLOWED_TOOLS: &str = "Read,Edit,MultiEdit,Write,Glob,Grep,TodoWrite,\
Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(ls:*),\
Bash(npm run lint:*),Bash(npm run test:*),Bash(npm run build:*),Bash(npx tsc:*),\
Bash(cargo check:*),Bash(cargo test:*),Bash(cargo build:*)";

impl Config {
    pub fn from_env() -> Result<Self> {
        let bind: SocketAddr = var("NEXTORIS_BIND")
            .unwrap_or_else(|| "0.0.0.0:8787".into())
            .parse()
            .context("NEXTORIS_BIND must look like 0.0.0.0:8787")?;
        let token = var("NEXTORIS_TOKEN").unwrap_or_default();
        if token.is_empty() && !bind.ip().is_loopback() {
            bail!(
                "NEXTORIS_TOKEN is not set. The server can edit code on this machine, so it needs a \
                 secret when it listens on the network. Set NEXTORIS_TOKEN in server/.env, or bind to \
                 127.0.0.1 for local-only use."
            );
        }

        let providers = ProviderConfig {
            reply: var("NEXTORIS_REPLY_PROVIDER").unwrap_or_else(|| "mock".into()),
            reply_url: var("REPLY_API_URL"),
            reply_key: var("REPLY_API_KEY"),
            prompt: var("NEXTORIS_PROMPT_PROVIDER").unwrap_or_else(|| "template".into()),
            prompt_url: var("PROMPT_API_URL"),
            prompt_key: var("PROMPT_API_KEY"),
            voice: var("NEXTORIS_VOICE_PROVIDER").unwrap_or_else(|| "none".into()),
            voice_stt_url: var("VOICE_STT_URL"),
            voice_tts_url: var("VOICE_TTS_URL"),
            voice_key: var("VOICE_API_KEY"),
        };

        Ok(Self {
            bind,
            token,
            projects_file: var("NEXTORIS_PROJECTS")
                .unwrap_or_else(|| "../nextoris.projects.json".into())
                .into(),
            projects_json: var("NEXTORIS_PROJECTS_JSON"),
            data_dir: var("NEXTORIS_DATA_DIR").unwrap_or_else(|| "./data".into()).into(),
            database_url: var("DATABASE_URL"),
            cors_origins: var("NEXTORIS_CORS_ORIGINS")
                .unwrap_or_else(|| "http://localhost:3000".into())
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect(),
            claude: ClaudeConfig {
                bin: var("CLAUDE_BIN").unwrap_or_else(|| "claude".into()),
                model: var("CLAUDE_MODEL"),
                permission_mode: var("CLAUDE_PERMISSION_MODE").unwrap_or_else(|| "acceptEdits".into()),
                allowed_tools: var("CLAUDE_ALLOWED_TOOLS").unwrap_or_else(|| DEFAULT_ALLOWED_TOOLS.into()),
                max_turns: var("CLAUDE_MAX_TURNS").and_then(|v| v.parse().ok()),
            },
            providers,
        })
    }
}
