//! The task orchestrator: one comment (or answer) in, one Claude turn out.
//!
//! ```text
//! comment ──► ack (reply API) ──► project lock ──► git branch ──► prompt (prompt API)
//!         ──► claude -p … (progress steps streamed to the chat) ──► commit on the branch
//!         ──► question?  ── auto-answer (reply API) ──► resume Claude
//!                        └─ else ask the user (status needs-you)
//!         ──► result card: branch, changed files, summary (reply API)
//! ```

pub mod claude;
pub mod git;

use std::{path::PathBuf, sync::Arc};

use anyhow::{anyhow, bail, Context, Result};
use base64::Engine;
use tokio_util::sync::CancellationToken;

use crate::{
    app::App,
    error::{ApiError, ApiResult},
    model::{new_id, now_ms, AnsweredBy, ChatItem, Outcome, Project, Task, TaskStatus},
    providers::{mock::truncate, AckCtx, ProjectInfo, PromptCtx, QuestionCtx, SummaryCtx},
};

/// How many of Claude's questions in a row Nextoris may answer on its own.
const MAX_AUTO_ANSWERS: usize = 3;

/// A comment from the web app.
#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Submit {
    pub text: String,
    /// The project picked in the UI. If missing, the comment is searched for a project name.
    pub project_id: Option<String>,
    /// Continue this task (a message inside its chat) instead of starting a new one.
    pub task_id: Option<String>,
    /// JPEG data URL of the shared tab at the moment of asking.
    pub screenshot: Option<String>,
    pub tab_label: Option<String>,
}

enum Input {
    Comment { text: String, screenshot: Option<PathBuf>, tab_label: Option<String>, follow_up: bool },
    Answer { question: String, answer: String },
}

/// Picks a project if the comment names one ("on the shop…").
pub fn detect_project<'a>(text: &str, projects: &'a [Project]) -> Option<&'a Project> {
    let t = text.to_lowercase();
    projects.iter().find(|p| {
        std::iter::once(&p.name).chain(p.aliases.iter()).any(|a| !a.is_empty() && t.contains(&a.to_lowercase()))
    })
}

/// Starts a task (or continues one) and returns at once; the run streams over the WebSocket.
pub async fn submit(app: &Arc<App>, req: Submit) -> ApiResult<Task> {
    let text = req.text.trim().to_string();
    if text.is_empty() {
        return Err(ApiError::bad_request("Say or type what to change."));
    }
    let projects = app.projects()?;

    let existing = match &req.task_id {
        Some(id) => Some(app.task(id).ok_or_else(|| ApiError::not_found("That task no longer exists."))?),
        None => None,
    };
    if let Some(t) = &existing {
        if app.is_running(&t.id) {
            return Err(ApiError::conflict("This task is still working. Wait for it to finish, or stop it first."));
        }
        if let Some(o) = t.outcome {
            let what = if o == Outcome::Merged { "merged" } else { "undone" };
            return Err(ApiError::conflict(format!("This task was already {what}. Start a new chat for more changes.")));
        }
    }

    let confirmation = text.to_lowercase().replace('\u{2019}', "'");
    let confirmation = confirmation.trim_end_matches(|c: char| c == '.' || c == '!' || c.is_whitespace());
    if matches!(confirmation, "its done" | "it's done" | "it is done") {
        let mut task = existing.ok_or_else(|| ApiError::bad_request("Open the task you want to mark Done first."))?;
        task.status = TaskStatus::Done;
        task.pending_question = None;
        task.summary = Some("Done. Confirmed by you.".to_string());
        app.save_item(&task.id, ChatItem::User { id: new_id("u"), text, screenshot: None, tab_label: None })?;
        app.save_item(&task.id, ChatItem::nextoris("Marked this task as Done."))?;
        app.save_task(&task)?;
        return Ok(task);
    }

    let project = match (&existing, &req.project_id) {
        (Some(t), _) => projects.iter().find(|p| p.id == t.project_id),
        (None, Some(id)) => projects.iter().find(|p| &p.id == id),
        (None, None) => detect_project(&text, &projects),
    }
    .cloned()
    .ok_or_else(|| ApiError::bad_request("Which project? Pick one, or say its name in the command."))?;

    let mut task = match existing.clone() {
        Some(t) => t,
        None => Task {
            id: new_id("t"),
            project_id: project.id.clone(),
            prompt: text.clone(),
            status: TaskStatus::Running,
            created_at: now_ms(),
            summary: None,
            session_id: None,
            branch: None,
            base_branch: None,
            pending_question: None,
            outcome: None,
        },
    };

    // a typed reply while Claude waits on a question answers that question
    if let Some(qid) = task.pending_question.take() {
        mark_answered(app, &task.id, &qid, &text, AnsweredBy::User);
    }

    let (screenshot_url, screenshot_path) = match &req.screenshot {
        Some(data_url) => {
            let (url, path) = save_screenshot(app, &task.id, data_url)?;
            (Some(url), Some(path))
        }
        None => (None, None),
    };

    task.status = TaskStatus::Running;
    app.save_task(&task)?;
    app.save_item(
        &task.id,
        ChatItem::User { id: new_id("u"), text: text.clone(), screenshot: screenshot_url, tab_label: req.tab_label.clone() },
    )?;

    let input = Input::Comment { text, screenshot: screenshot_path, tab_label: req.tab_label, follow_up: existing.is_some() };
    spawn_turn(app.clone(), task.id.clone(), project, input);
    Ok(task)
}

/// The user picked one of the options of Claude's question.
pub async fn answer(app: &Arc<App>, task_id: &str, question_id: &str, option: &str) -> ApiResult<Task> {
    let mut task = app.task(task_id).ok_or_else(|| ApiError::not_found("That task no longer exists."))?;
    if task.pending_question.as_deref() != Some(question_id) {
        return Err(ApiError::conflict("That question was already answered."));
    }
    let project = app.project(&task.project_id).ok_or_else(|| ApiError::not_found("This task's project is gone from the registry."))?;
    let question = mark_answered(app, task_id, question_id, option, AnsweredBy::User).unwrap_or_default();

    task.pending_question = None;
    task.status = TaskStatus::Running;
    app.save_task(&task)?;
    spawn_turn(app.clone(), task.id.clone(), project, Input::Answer { question, answer: option.to_string() });
    Ok(task)
}

/// Merge the task's branch into the branch it started from.
pub async fn merge(app: &Arc<App>, task_id: &str) -> ApiResult<Task> {
    let (mut task, project, base, branch) = reviewable(app, task_id)?;
    let _guard = app.project_lock(&project.id).lock_owned().await;
    git::merge(&project.path, &base, &branch, &format!("Merge {branch}: {}", truncate(&task.prompt, 60)))
        .await
        .map_err(|e| ApiError::conflict(format!("{e:#}")))?;
    task.outcome = Some(Outcome::Merged);
    app.save_task(&task)?;
    app.put_item(task_id, ChatItem::nextoris(format!("Merged {branch} into {base}.")));
    Ok(task)
}

/// Throw the task's branch away.
pub async fn undo(app: &Arc<App>, task_id: &str) -> ApiResult<Task> {
    let (mut task, project, base, branch) = reviewable(app, task_id)?;
    let _guard = app.project_lock(&project.id).lock_owned().await;
    git::discard(&project.path, &base, &branch).await?;
    task.outcome = Some(Outcome::Undone);
    app.save_task(&task)?;
    app.put_item(task_id, ChatItem::nextoris(format!("Undone. {} is back on {base} and these changes are gone.", project.name)));
    Ok(task)
}

fn reviewable(app: &Arc<App>, task_id: &str) -> ApiResult<(Task, Project, String, String)> {
    let task = app.task(task_id).ok_or_else(|| ApiError::not_found("That task no longer exists."))?;
    if app.is_running(task_id) {
        return Err(ApiError::conflict("This task is still working."));
    }
    if task.outcome.is_some() {
        return Err(ApiError::conflict("This task was already merged or undone."));
    }
    let (Some(base), Some(branch)) = (task.base_branch.clone(), task.branch.clone()) else {
        return Err(ApiError::bad_request("This project isn't a git repository, so there's no branch to merge or undo."));
    };
    let project = app.project(&task.project_id).ok_or_else(|| ApiError::not_found("This task's project is gone from the registry."))?;
    Ok((task, project, base, branch))
}

/// Records the answer on the question item. Returns the question text.
fn mark_answered(app: &App, task_id: &str, question_id: &str, answer: &str, by: AnsweredBy) -> Option<String> {
    let item = app.chat(task_id).into_iter().find(|x| x.id() == question_id)?;
    if let ChatItem::Question { id, question, options, reason, .. } = item {
        let plain = question.strip_prefix("Claude asked: ").unwrap_or(&question).to_string();
        app.put_item(
            task_id,
            ChatItem::Question { id, question, options, answered_by: Some(by), answer: Some(answer.to_string()), reason },
        );
        return Some(plain);
    }
    None
}

fn save_screenshot(app: &App, task_id: &str, data_url: &str) -> ApiResult<(String, PathBuf)> {
    let b64 = data_url
        .split_once("base64,")
        .map(|(_, b)| b)
        .ok_or_else(|| ApiError::bad_request("The screenshot must be a base64 data URL."))?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64.trim())
        .map_err(|_| ApiError::bad_request("The screenshot isn't valid base64."))?;
    let file = format!("{}.jpg", new_id(task_id));
    let path = app.shots_dir().join(&file);
    std::fs::write(&path, bytes).context("saving the screenshot")?;
    let abs = std::fs::canonicalize(&path).unwrap_or(path);
    Ok((format!("/api/shots/{file}"), abs))
}

// ── the run ──

fn spawn_turn(app: Arc<App>, task_id: String, project: Project, input: Input) {
    tokio::spawn(async move {
        let cancel = app.start_run(&task_id);
        let res = turn(&app, &task_id, &project, input, &cancel).await;
        app.finish_run(&task_id);
        if let Err(e) = res {
            let stopped = e.downcast_ref::<claude::Cancelled>().is_some();
            tracing::warn!("task {task_id}: {e:#}");
            // keep whatever Claude did so far on the task branch, so undo can remove it
            if let Some(task) = app.task(&task_id) {
                if let Some(branch) = &task.branch {
                    if git::current_branch(&project.path).await.ok().as_deref() == Some(branch) {
                        let _ = git::commit_all(&project.path, "nextoris: partial work").await;
                    }
                }
            }
            let msg = if stopped {
                "Stopped. Anything changed so far stays on the task branch.".to_string()
            } else {
                format!("That didn't work: {e:#}")
            };
            app.put_item(&task_id, ChatItem::nextoris(msg));
            if let Some(mut task) = app.task(&task_id) {
                task.status = TaskStatus::Failed;
                task.summary = Some(if stopped { "Stopped".into() } else { truncate(&format!("{e}"), 120) });
                if let Err(error) = app.save_task(&task) {
                    tracing::error!("saving failed task {task_id}: {error:#}");
                }
            }
        }
    });
}

async fn turn(app: &Arc<App>, task_id: &str, project: &Project, input: Input, cancel: &CancellationToken) -> Result<()> {
    let info = ProjectInfo::from(project);
    let task = app.task(task_id).ok_or_else(|| anyhow!("task {task_id} disappeared"))?;

    if let Input::Comment { text, follow_up, .. } = &input {
        let ack = app.providers.reply.ack(&AckCtx { comment: text.clone(), project: info.clone(), follow_up: *follow_up }).await;
        app.put_item(task_id, ChatItem::nextoris(ack));
    }

    // one run per project at a time: runs share the project's working tree
    let lock = app.project_lock(&project.id);
    let _guard = match lock.clone().try_lock_owned() {
        Ok(g) => g,
        Err(_) => {
            let wait = ChatItem::progress(format!("Waiting for another {} task to finish", project.name), false);
            app.put_item(task_id, wait.clone());
            let g = tokio::select! {
                g = lock.lock_owned() => g,
                _ = cancel.cancelled() => return Err(claude::Cancelled.into()),
            };
            if let ChatItem::Progress { id, text, .. } = wait {
                app.put_item(task_id, ChatItem::Progress { id, text, done: true });
            }
            g
        }
    };

    let cwd = project.path.clone();
    if !cwd.is_dir() {
        bail!("{} is not a folder on this server. Check the path in nextoris.projects.json.", cwd.display());
    }
    let repo = git::is_repo(&cwd).await;
    let mut task = if repo { prepare_branch(app, task, project).await? } else { task };

    let shots_dir = app.shots_dir();
    let shots_dir = std::fs::canonicalize(&shots_dir).unwrap_or(shots_dir);
    let mut input = input;
    let mut auto_answers = 0;

    loop {
        let prompt = match &input {
            Input::Comment { text, screenshot, tab_label, follow_up } => app
                .providers
                .prompt
                .write(&PromptCtx {
                    comment: text.clone(),
                    project: info.clone(),
                    screenshot_path: screenshot.as_ref().map(|p| p.display().to_string()),
                    tab_label: tab_label.clone(),
                    follow_up: *follow_up,
                })
                .await
                .context("the prompt API failed, so Claude was not started")?,
            Input::Answer { question, answer } => {
                format!("The user's answer to your question \"{question}\": {answer}\n\nContinue with the task.")
            }
        };

        // each tool call becomes a progress line; the previous one ticks off when the next starts
        let mut open: Option<(String, String)> = None;
        let out = claude::run(
            &app.cfg.claude,
            claude::RunSpec {
                cwd: &cwd,
                prompt: &prompt,
                resume: task.session_id.as_deref(),
                add_dirs: std::slice::from_ref(&shots_dir),
            },
            cancel,
            |step| {
                if let Some((id, text)) = open.take() {
                    app.put_item(task_id, ChatItem::Progress { id, text, done: true });
                }
                let item = ChatItem::progress(step.clone(), false);
                open = Some((item.id().to_string(), step));
                app.put_item(task_id, item);
            },
        )
        .await;
        if let Some((id, text)) = open.take() {
            app.put_item(task_id, ChatItem::Progress { id, text, done: true });
        }
        let out = out?;

        task = app.task(task_id).unwrap_or(task);
        if out.session_id.is_some() {
            task.session_id = out.session_id.clone();
            app.save_task(&task)?;
        }
        if repo {
            git::commit_all(&cwd, &format!("nextoris: {}", truncate(&task.prompt, 60))).await?;
        }
        if out.is_error {
            bail!("Claude stopped with an error: {}", truncate(out.text.trim(), 400));
        }

        let (body, question) = claude::parse_question(&out.text);

        if let Some(q) = question {
            let asked = format!("Claude asked: {}", q.question);
            if auto_answers < MAX_AUTO_ANSWERS {
                let ctx = QuestionCtx {
                    comment: task.prompt.clone(),
                    project: info.clone(),
                    question: q.question.clone(),
                    options: q.options.clone(),
                    claude_text: body.clone(),
                };
                if let Some(a) = app.providers.reply.auto_answer(&ctx).await {
                    auto_answers += 1;
                    app.put_item(
                        task_id,
                        ChatItem::Question {
                            id: new_id("q"),
                            question: asked,
                            options: q.options,
                            answered_by: Some(AnsweredBy::Nextoris),
                            answer: Some(a.answer.clone()),
                            reason: (!a.reason.is_empty()).then_some(a.reason),
                        },
                    );
                    input = Input::Answer { question: q.question, answer: a.answer };
                    continue;
                }
            }
            let qid = new_id("q");
            app.put_item(
                task_id,
                ChatItem::Question { id: qid.clone(), question: asked, options: q.options, answered_by: None, answer: None, reason: None },
            );
            task.status = TaskStatus::NeedsYou;
            task.pending_question = Some(qid);
            app.save_task(&task)?;
            return Ok(());
        }

        let files = match (repo, &task.base_branch, &task.branch) {
            (true, Some(base), Some(branch)) => git::changed_files(&cwd, base, branch).await.unwrap_or(out.edited),
            _ => out.edited,
        };
        let summary = app
            .providers
            .reply
            .summarize(&SummaryCtx { comment: task.prompt.clone(), project: info.clone(), claude_text: body, files: files.clone() })
            .await;
        app.save_item(
            task_id,
            ChatItem::Result {
                id: new_id("r"),
                project_id: project.id.clone(),
                branch: task.branch.clone().unwrap_or_default(),
                files,
                summary: summary.clone(),
            },
        )?;
        task.status = TaskStatus::Done;
        task.summary = Some(summary);
        app.save_task(&task)?;
        return Ok(());
    }
}

/// Puts the project on this task's branch, creating it for a new task.
async fn prepare_branch(app: &Arc<App>, mut task: Task, project: &Project) -> Result<Task> {
    let cwd = &project.path;
    let current = git::current_branch(cwd).await?;
    let dirty_msg = |on: &str| {
        anyhow!(
            "{} has uncommitted changes on {on}. Commit or stash them first, so Nextoris can keep its work on its own branch.",
            project.name
        )
    };

    match task.branch.clone() {
        None => {
            // another task's branch may still be checked out: its work is committed there, go back to its base
            let mut base = current.clone();
            if current.starts_with("nextoris/") {
                if git::is_dirty(cwd).await? {
                    git::commit_all(cwd, "nextoris: work in progress").await?;
                }
                base = app
                    .tasks()
                    .into_iter()
                    .find(|t| t.branch.as_deref() == Some(current.as_str()))
                    .and_then(|t| t.base_branch)
                    .unwrap_or_else(|| "main".into());
                git::checkout(cwd, &base).await?;
            }
            if git::is_dirty(cwd).await? {
                return Err(dirty_msg(&base));
            }
            let branch = format!("nextoris/{}", task.id);
            git::start_branch(cwd, &base, &branch).await?;
            task.branch = Some(branch.clone());
            task.base_branch = Some(base);
            app.save_task(&task)?;
            app.put_item(&task.id, ChatItem::progress(format!("Working on branch {branch}"), true));
        }
        Some(branch) if branch != current => {
            if git::is_dirty(cwd).await? {
                if current.starts_with("nextoris/") {
                    git::commit_all(cwd, "nextoris: work in progress").await?;
                } else {
                    return Err(dirty_msg(&current));
                }
            }
            git::checkout(cwd, &branch)
                .await
                .with_context(|| format!("switching {} to {branch}", project.name))?;
        }
        Some(_) => {}
    }
    Ok(task)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::ProjectType;

    fn project(id: &str, name: &str, aliases: &[&str]) -> Project {
        Project {
            id: id.into(),
            name: name.into(),
            aliases: aliases.iter().map(|s| s.to_string()).collect(),
            kind: ProjectType::Frontend,
            path: PathBuf::from("/tmp"),
            dev_command: None,
            preview_url: None,
            color: String::new(),
        }
    }

    #[test]
    fn detects_project_by_name_or_alias() {
        let ps = vec![project("shop", "Shopfront", &["store"]), project("api", "Orders API", &["orders"])];
        assert_eq!(detect_project("make the STORE header blue", &ps).unwrap().id, "shop");
        assert_eq!(detect_project("paginate the orders list", &ps).unwrap().id, "api");
        assert!(detect_project("hello there", &ps).is_none());
    }
}
