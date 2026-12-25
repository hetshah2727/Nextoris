//! Built-in providers that need no outside API. They make the whole flow work
//! today; swap any of them for your API with `NEXTORIS_*_PROVIDER=http`.

use anyhow::Result;
use async_trait::async_trait;

use super::{AckCtx, AutoAnswer, PromptCtx, PromptProvider, QuestionCtx, ReplyProvider, SummaryCtx};

pub struct MockReply;

#[async_trait]
impl ReplyProvider for MockReply {
    async fn ack(&self, ctx: &AckCtx) -> String {
        if ctx.follow_up {
            format!("Got it. Continuing in {}.", ctx.project.name)
        } else {
            format!("On it. Opening {} and starting a Claude session.", ctx.project.name)
        }
    }

    /// Without a model to judge, every question goes to the user.
    async fn auto_answer(&self, _ctx: &QuestionCtx) -> Option<AutoAnswer> {
        None
    }

    /// Claude's own closing sentence, trimmed to one line.
    async fn summarize(&self, ctx: &SummaryCtx) -> String {
        let last = ctx
            .claude_text
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !l.starts_with("```"))
            .last()
            .unwrap_or("");
        let line = if last.is_empty() { format!("Done: {}", ctx.comment) } else { last.to_string() };
        truncate(&line, 120)
    }
}

/// Writes Claude's prompt from a fixed template: the comment, the project, the
/// screenshot if there is one, and a few house rules.
pub struct TemplatePrompt;

#[async_trait]
impl PromptProvider for TemplatePrompt {
    async fn write(&self, ctx: &PromptCtx) -> Result<String> {
        let mut p = String::new();
        p.push_str(ctx.comment.trim());
        p.push_str("\n\n");
        if !ctx.follow_up {
            p.push_str(&format!(
                "Project: {} ({}), at {}.\n",
                ctx.project.name, ctx.project.kind, ctx.project.path
            ));
        }
        if let Some(shot) = &ctx.screenshot_path {
            p.push_str(&format!(
                "The user was looking at this screen when they asked: {shot}\n\
                 Read that image first so you change exactly what they mean.\n"
            ));
            if let Some(label) = &ctx.tab_label {
                p.push_str(&format!("The shared tab was \"{label}\".\n"));
            }
        }
        p.push_str(
            "Keep the change focused on what was asked and match the existing code style. \
             If the project has a quick check (lint, type-check or tests), run it before you finish.",
        );
        Ok(p)
    }
}

pub fn truncate(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let cut: String = s.chars().take(max.saturating_sub(1)).collect();
    format!("{}…", cut.trim_end())
}
