//! HTTP adapters for your own APIs.
//!
//! Each call is one JSON POST with `Authorization: Bearer <key>`. The request
//! and response shapes below are Nextoris's own contract; when you hand over
//! the real API, only the `request`/`parse` pair of that call changes.
//!
//! A failing reply API never fails a task: Nextoris falls back to its built-in
//! wording and logs a warning. A failing prompt API does fail the turn, since
//! Claude would otherwise get a prompt you didn't intend.

use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use async_trait::async_trait;
use bytes::Bytes;
use serde_json::{json, Value};

use super::{
    mock::{MockReply, TemplatePrompt},
    AckCtx, AutoAnswer, PromptCtx, PromptProvider, QuestionCtx, ReplyProvider, SummaryCtx, VoiceProvider,
};

fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .expect("building the HTTP client")
}

async fn post_json(client: &reqwest::Client, url: &str, key: Option<&str>, body: &Value) -> Result<Value> {
    let mut req = client.post(url).json(body);
    if let Some(k) = key {
        req = req.bearer_auth(k);
    }
    let res = req.send().await.with_context(|| format!("calling {url}"))?;
    let status = res.status();
    let text = res.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(anyhow!("{url} answered {status}: {}", text.chars().take(300).collect::<String>()));
    }
    serde_json::from_str(&text).with_context(|| format!("{url} did not return JSON"))
}

fn text_field(v: &Value) -> Option<String> {
    v.get("text").and_then(Value::as_str).map(str::to_string).filter(|s| !s.trim().is_empty())
}

// ── reply (to-and-fro conversation) ──
//
// POST REPLY_API_URL
//   { "kind": "ack",        "context": AckCtx }      -> { "text": "…" }
//   { "kind": "autoAnswer", "context": QuestionCtx } -> { "answer": "…", "reason": "…" } or { "answer": null }
//   { "kind": "summarize",  "context": SummaryCtx }  -> { "text": "…" }

pub struct HttpReply {
    url: String,
    key: Option<String>,
    http: reqwest::Client,
}

impl HttpReply {
    pub fn new(url: String, key: Option<String>) -> Self {
        Self { url, key, http: client() }
    }

    async fn call(&self, kind: &str, context: Value) -> Result<Value> {
        post_json(&self.http, &self.url, self.key.as_deref(), &json!({ "kind": kind, "context": context })).await
    }
}

#[async_trait]
impl ReplyProvider for HttpReply {
    async fn ack(&self, ctx: &AckCtx) -> String {
        match self.call("ack", json!(ctx)).await.map(|v| text_field(&v)) {
            Ok(Some(t)) => t,
            other => {
                if let Err(e) = other {
                    tracing::warn!("reply API (ack) failed, using built-in wording: {e:#}");
                }
                MockReply.ack(ctx).await
            }
        }
    }

    async fn auto_answer(&self, ctx: &QuestionCtx) -> Option<AutoAnswer> {
        match self.call("autoAnswer", json!(ctx)).await {
            Ok(v) => {
                let answer = v.get("answer").and_then(Value::as_str)?.to_string();
                // only accept one of the offered options, so Claude gets an answer it asked for
                if !ctx.options.is_empty() && !ctx.options.iter().any(|o| o == &answer) {
                    tracing::warn!("reply API answered {answer:?}, which isn't one of the options; asking the user");
                    return None;
                }
                let reason = v.get("reason").and_then(Value::as_str).unwrap_or("").to_string();
                Some(AutoAnswer { answer, reason })
            }
            Err(e) => {
                tracing::warn!("reply API (autoAnswer) failed, asking the user: {e:#}");
                None
            }
        }
    }

    async fn summarize(&self, ctx: &SummaryCtx) -> String {
        match self.call("summarize", json!(ctx)).await.map(|v| text_field(&v)) {
            Ok(Some(t)) => t,
            other => {
                if let Err(e) = other {
                    tracing::warn!("reply API (summarize) failed, using Claude's last line: {e:#}");
                }
                MockReply.summarize(ctx).await
            }
        }
    }
}

// ── prompt (agentic side: comment -> Claude prompt) ──
//
// POST PROMPT_API_URL  PromptCtx  ->  { "prompt": "…" }

pub struct HttpPrompt {
    url: String,
    key: Option<String>,
    http: reqwest::Client,
}

impl HttpPrompt {
    pub fn new(url: String, key: Option<String>) -> Self {
        Self { url, key, http: client() }
    }
}

#[async_trait]
impl PromptProvider for HttpPrompt {
    async fn write(&self, ctx: &PromptCtx) -> Result<String> {
        let v = post_json(&self.http, &self.url, self.key.as_deref(), &json!(ctx)).await?;
        let prompt = v
            .get("prompt")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| anyhow!("prompt API returned no \"prompt\" field"))?;
        // the screenshot path must reach Claude even if the API's prompt leaves it out
        if let Some(shot) = &ctx.screenshot_path {
            if !prompt.contains(shot.as_str()) {
                let base = TemplatePrompt.write(ctx).await?;
                let extra = base.lines().filter(|l| l.contains(shot.as_str())).collect::<Vec<_>>().join("\n");
                return Ok(format!("{prompt}\n\n{extra}"));
            }
        }
        Ok(prompt.to_string())
    }
}

// ── voice ──
//
// POST VOICE_STT_URL  raw audio bytes (Content-Type: the recording's MIME)  ->  { "text": "…" }
// POST VOICE_TTS_URL  { "text": "…" }  ->  audio bytes (Content-Type: e.g. audio/mpeg)

pub struct HttpVoice {
    stt_url: String,
    tts_url: String,
    key: Option<String>,
    http: reqwest::Client,
}

impl HttpVoice {
    pub fn new(stt_url: String, tts_url: String, key: Option<String>) -> Self {
        Self { stt_url, tts_url, key, http: client() }
    }

    fn auth(&self, req: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        match &self.key {
            Some(k) => req.bearer_auth(k),
            None => req,
        }
    }
}

#[async_trait]
impl VoiceProvider for HttpVoice {
    async fn transcribe(&self, audio: Bytes, mime: &str) -> Result<String> {
        let res = self
            .auth(self.http.post(&self.stt_url))
            .header(reqwest::header::CONTENT_TYPE, mime)
            .body(audio)
            .send()
            .await
            .context("calling the speech-to-text API")?
            .error_for_status()?;
        let v: Value = res.json().await.context("speech-to-text API did not return JSON")?;
        text_field(&v).ok_or_else(|| anyhow!("speech-to-text API returned no \"text\""))
    }

    async fn speak(&self, text: &str) -> Result<(Bytes, String)> {
        let res = self
            .auth(self.http.post(&self.tts_url))
            .json(&json!({ "text": text }))
            .send()
            .await
            .context("calling the text-to-speech API")?
            .error_for_status()?;
        let mime = res
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("audio/mpeg")
            .to_string();
        Ok((res.bytes().await?, mime))
    }
}
