//! Shapes shared with the web app. They serialise to exactly the JSON that
//! `src/lib/types.ts` describes, so the frontend can use them as they are.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ProjectType {
    Frontend,
    Backend,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    #[serde(rename = "type")]
    pub kind: ProjectType,
    /// Absolute path of the project on this server.
    pub path: PathBuf,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dev_command: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preview_url: Option<String>,
    /// Accent for the project in lists (a CSS colour). Filled in if missing.
    #[serde(default)]
    pub color: String,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum TaskStatus {
    Running,
    NeedsYou,
    Done,
    Failed,
}

/// What happened to the task's branch after the result was reviewed.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Merged,
    Undone,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub project_id: String,
    /// The comment that started the task.
    pub prompt: String,
    pub status: TaskStatus,
    /// Milliseconds since the Unix epoch.
    pub created_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,

    // ── server-side bookkeeping (also sent, the UI may ignore it) ──
    /// Claude Code session, resumed for follow-ups and answers.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    /// `nextoris/<id>`, the branch this task's changes live on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    /// The branch the task started from, which merge goes back into.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_branch: Option<String>,
    /// Id of the question item waiting for the user, while status is needs-you.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pending_question: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outcome: Option<Outcome>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AnsweredBy {
    Nextoris,
    User,
}

/// One entry in a task's chat, tagged by `kind` like the TypeScript union.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ChatItem {
    #[serde(rename_all = "camelCase")]
    User {
        id: String,
        text: String,
        /// URL the web app can load the screenshot from (not the raw image).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        screenshot: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        tab_label: Option<String>,
    },
    Nextoris { id: String, text: String },
    Progress { id: String, text: String, done: bool },
    #[serde(rename_all = "camelCase")]
    Question {
        id: String,
        question: String,
        options: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        answered_by: Option<AnsweredBy>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        answer: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    Result {
        id: String,
        project_id: String,
        branch: String,
        files: Vec<String>,
        summary: String,
    },
}

impl ChatItem {
    pub fn id(&self) -> &str {
        match self {
            ChatItem::User { id, .. }
            | ChatItem::Nextoris { id, .. }
            | ChatItem::Progress { id, .. }
            | ChatItem::Question { id, .. }
            | ChatItem::Result { id, .. } => id,
        }
    }

    pub fn nextoris(text: impl Into<String>) -> Self {
        ChatItem::Nextoris { id: new_id("n"), text: text.into() }
    }

    pub fn progress(text: impl Into<String>, done: bool) -> Self {
        ChatItem::Progress { id: new_id("p"), text: text.into(), done }
    }
}

/// Pushed to every connected web app over the WebSocket.
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Event {
    /// A task was created or changed (status, summary, …). Replace it by id.
    Task { task: Task },
    /// A chat item was added or changed. Upsert it by id in that task's chat.
    #[serde(rename_all = "camelCase")]
    Item { task_id: String, item: ChatItem },
}

/// Short random id with a readable prefix, e.g. `t-3f9a1c2e`.
pub fn new_id(prefix: &str) -> String {
    let u = uuid::Uuid::new_v4().simple().to_string();
    format!("{prefix}-{}", &u[..10])
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}
