//! The three pluggable APIs. Each is a trait with a working built-in default,
//! so the server runs end-to-end before any real API is connected:
//!
//! | slot     | what it does                                              | default            |
//! |----------|-----------------------------------------------------------|--------------------|
//! | `reply`  | Nextoris's own words: acknowledge, auto-answer Claude's    | `mock` (templates) |
//! |          | questions from context, summarise the result               |                    |
//! | `voice`  | speech-to-text and text-to-speech                          | `none` (browser)   |
//! | `prompt` | turn your comment into the prompt Claude Code receives     | `template`         |
//!
//! To connect a real API, set `NEXTORIS_<SLOT>_PROVIDER=http` plus its URL and
//! key (see `.env.example`). The request/response mapping for each lives in
//! `http.rs`, one small function per call, so adapting it to a specific API is
//! a local change.

pub mod mock;
#[cfg(feature = "http-providers")]
pub mod http;

use std::sync::Arc;

use anyhow::{bail, Result};
use async_trait::async_trait;
use bytes::Bytes;
use serde::Serialize;

use crate::{config::ProviderConfig, model::Project};

// ── contexts handed to the providers ──

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInfo {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub path: String,
}

impl From<&Project> for ProjectInfo {
    fn from(p: &Project) -> Self {
        Self {
            id: p.id.clone(),
            name: p.name.clone(),
            kind: serde_json::to_value(p.kind).ok().and_then(|v| v.as_str().map(String::from)).unwrap_or_default(),
            path: p.path.display().to_string(),
        }
    }
}

/// A new comment arrived for a task.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AckCtx {
    pub comment: String,
    pub project: ProjectInfo,
    pub follow_up: bool,
}

/// Claude stopped to ask something. The reply provider may answer it itself.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionCtx {
    pub comment: String,
    pub project: ProjectInfo,
    pub question: String,
    pub options: Vec<String>,
    /// Everything Claude wrote in this turn before asking.
    pub claude_text: String,
}

#[derive(Clone, Debug, serde::Deserialize)]
pub struct AutoAnswer {
    pub answer: String,
    pub reason: String,
}

/// A run finished; say what changed in one line.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SummaryCtx {
    pub comment: String,
    pub project: ProjectInfo,
    pub claude_text: String,
    pub files: Vec<String>,
}

/// Build the prompt Claude Code will receive for a comment.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptCtx {
    pub comment: String,
    pub project: ProjectInfo,
    /// Absolute path of the screenshot of the shared tab, if one was sent.
    pub screenshot_path: Option<String>,
    pub tab_label: Option<String>,
    /// True when the comment continues an existing task (Claude resumes its session).
    pub follow_up: bool,
}

// ── the slots ──

#[async_trait]
pub trait ReplyProvider: Send + Sync {
    /// First words after a comment, e.g. "On it. Opening Shopfront…".
    async fn ack(&self, ctx: &AckCtx) -> String;
    /// Answer Claude's question without bothering the user, or `None` to ask them.
    async fn auto_answer(&self, ctx: &QuestionCtx) -> Option<AutoAnswer>;
    /// One-line summary shown on the result card and in the task list.
    async fn summarize(&self, ctx: &SummaryCtx) -> String;
}

#[async_trait]
pub trait PromptProvider: Send + Sync {
    async fn write(&self, ctx: &PromptCtx) -> Result<String>;
}

#[async_trait]
pub trait VoiceProvider: Send + Sync {
    /// Audio in (any format the API accepts), text out.
    async fn transcribe(&self, audio: Bytes, mime: &str) -> Result<String>;
    /// Text in, audio out with its MIME type.
    async fn speak(&self, text: &str) -> Result<(Bytes, String)>;
}

#[derive(Clone)]
pub struct Providers {
    pub reply: Arc<dyn ReplyProvider>,
    pub prompt: Arc<dyn PromptProvider>,
    /// `None` when no voice API is configured: the web app keeps using the browser's speech.
    pub voice: Option<Arc<dyn VoiceProvider>>,
}

impl Providers {
    pub fn from_config(cfg: &ProviderConfig) -> Result<Self> {
        let reply: Arc<dyn ReplyProvider> = match cfg.reply.as_str() {
            "mock" => Arc::new(mock::MockReply),
            "http" => http_reply(cfg)?,
            other => bail!("NEXTORIS_REPLY_PROVIDER must be mock or http, not {other}"),
        };
        let prompt: Arc<dyn PromptProvider> = match cfg.prompt.as_str() {
            "template" => Arc::new(mock::TemplatePrompt),
            "http" => http_prompt(cfg)?,
            other => bail!("NEXTORIS_PROMPT_PROVIDER must be template or http, not {other}"),
        };
        let voice: Option<Arc<dyn VoiceProvider>> = match cfg.voice.as_str() {
            "none" => None,
            "http" => Some(http_voice(cfg)?),
            other => bail!("NEXTORIS_VOICE_PROVIDER must be none or http, not {other}"),
        };
        Ok(Self { reply, prompt, voice })
    }

    pub fn describe(cfg: &ProviderConfig) -> String {
        format!("reply={} prompt={} voice={}", cfg.reply, cfg.prompt, cfg.voice)
    }
}

#[cfg(feature = "http-providers")]
fn http_reply(cfg: &ProviderConfig) -> Result<Arc<dyn ReplyProvider>> {
    Ok(Arc::new(http::HttpReply::new(required(&cfg.reply_url, "REPLY_API_URL")?, cfg.reply_key.clone())))
}
#[cfg(feature = "http-providers")]
fn http_prompt(cfg: &ProviderConfig) -> Result<Arc<dyn PromptProvider>> {
    Ok(Arc::new(http::HttpPrompt::new(required(&cfg.prompt_url, "PROMPT_API_URL")?, cfg.prompt_key.clone())))
}
#[cfg(feature = "http-providers")]
fn http_voice(cfg: &ProviderConfig) -> Result<Arc<dyn VoiceProvider>> {
    Ok(Arc::new(http::HttpVoice::new(
        required(&cfg.voice_stt_url, "VOICE_STT_URL")?,
        required(&cfg.voice_tts_url, "VOICE_TTS_URL")?,
        cfg.voice_key.clone(),
    )))
}
#[cfg(feature = "http-providers")]
fn required(v: &Option<String>, name: &str) -> Result<String> {
    v.clone().ok_or_else(|| anyhow::anyhow!("{name} must be set for the http provider"))
}

#[cfg(not(feature = "http-providers"))]
fn http_reply(_: &ProviderConfig) -> Result<Arc<dyn ReplyProvider>> {
    bail!("this build has no HTTP providers (built with --no-default-features)")
}
#[cfg(not(feature = "http-providers"))]
fn http_prompt(_: &ProviderConfig) -> Result<Arc<dyn PromptProvider>> {
    bail!("this build has no HTTP providers (built with --no-default-features)")
}
#[cfg(not(feature = "http-providers"))]
fn http_voice(_: &ProviderConfig) -> Result<Arc<dyn VoiceProvider>> {
    bail!("this build has no HTTP providers (built with --no-default-features)")
}
