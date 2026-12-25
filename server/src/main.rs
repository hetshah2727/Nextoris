//! Nextoris server: takes your comments from the web app, turns each into a
//! prompt, runs Claude Code in the project's folder on this machine, keeps the
//! work on a git branch per task and streams progress back live.
//!
//! See ARCHITECTURE.md for the whole picture and README.md for setup.

mod agent;
mod api;
mod app;
mod config;
mod error;
mod model;
mod providers;
mod store;

use anyhow::Result;
use tracing_subscriber::EnvFilter;

use crate::{app::App, config::Config, providers::Providers};

#[tokio::main]
async fn main() -> Result<()> {
    let _ = dotenvy::dotenv();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "nextoris_server=info".into()))
        .init();

    let cfg = Config::from_env()?;
    let providers = Providers::from_config(&cfg.providers)?;
    tracing::info!("providers: {}", Providers::describe(&cfg.providers));

    match agent::claude::version(&cfg.claude.bin).await {
        Ok(v) => tracing::info!("Claude Code {v}"),
        Err(e) => tracing::warn!("Claude Code not found, tasks will fail until it's installed: {e:#}"),
    }

    let app = App::new(cfg.clone(), providers)?;
    match app.projects() {
        Ok(ps) => tracing::info!("{} project(s) in {}", ps.len(), cfg.projects_file.display()),
        Err(e) => tracing::warn!("{e:#}"),
    }

    let listener = tokio::net::TcpListener::bind(cfg.bind).await?;
    tracing::info!("Nextoris server listening on http://{}", cfg.bind);
    axum::serve(listener, api::router(app))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
