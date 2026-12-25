//! Shared server state: config, storage, live events, per-project locks and
//! the cancel handles of running Claude processes.

use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{Arc, Mutex},
};

use anyhow::{Context, Result};
use serde::Deserialize;
use tokio::sync::broadcast;
use tokio_util::sync::CancellationToken;

use crate::{
    config::Config,
    model::{ChatItem, Event, Project, Task},
    providers::Providers,
    store::Store,
};

/// Accents handed out to projects that don't name a colour (CSS variables of the web app).
const PALETTE: [&str; 5] = [
    "var(--color-bar-yellow)",
    "var(--color-bar-purple)",
    "var(--color-sky)",
    "var(--color-sage)",
    "var(--color-apricot)",
];

#[derive(Deserialize)]
struct ProjectsFile {
    projects: Vec<Project>,
}

pub struct App {
    pub cfg: Config,
    pub providers: Providers,
    store: Mutex<Store>,
    events: broadcast::Sender<Event>,
    /// One Claude run per project at a time: they share the working tree.
    locks: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    running: Mutex<HashMap<String, CancellationToken>>,
}

impl App {
    pub fn new(cfg: Config, providers: Providers) -> Result<Arc<Self>> {
        let store = Store::open(&cfg.data_dir)?;
        let (events, _) = broadcast::channel(512);
        Ok(Arc::new(Self {
            cfg,
            providers,
            store: Mutex::new(store),
            events,
            locks: Mutex::new(HashMap::new()),
            running: Mutex::new(HashMap::new()),
        }))
    }

    // ── projects ──

    /// Read fresh from the registry file each time, so edits apply without a restart.
    pub fn projects(&self) -> Result<Vec<Project>> {
        let raw = fs::read(&self.cfg.projects_file).with_context(|| {
            format!(
                "reading the project registry at {} (copy nextoris.projects.example.json to start)",
                self.cfg.projects_file.display()
            )
        })?;
        let mut list = serde_json::from_slice::<ProjectsFile>(&raw)
            .context("nextoris.projects.json is not valid")?
            .projects;
        for (i, p) in list.iter_mut().enumerate() {
            if p.color.is_empty() {
                p.color = PALETTE[i % PALETTE.len()].to_string();
            }
        }
        Ok(list)
    }

    pub fn project(&self, id: &str) -> Option<Project> {
        self.projects().ok()?.into_iter().find(|p| p.id == id)
    }

    // ── tasks and chats ──

    pub fn tasks(&self) -> Vec<Task> {
        self.store.lock().unwrap().tasks()
    }

    pub fn task(&self, id: &str) -> Option<Task> {
        self.store.lock().unwrap().task(id)
    }

    pub fn chat(&self, id: &str) -> Vec<ChatItem> {
        self.store.lock().unwrap().chat(id)
    }

    pub fn shots_dir(&self) -> PathBuf {
        self.store.lock().unwrap().shots_dir()
    }

    /// Save a task and tell every open web app.
    pub fn save_task(&self, task: &Task) {
        if let Err(e) = self.store.lock().unwrap().put_task(task.clone()) {
            tracing::error!("saving task {}: {e:#}", task.id);
        }
        let _ = self.events.send(Event::Task { task: task.clone() });
    }

    /// Add or replace a chat item and tell every open web app.
    pub fn put_item(&self, task_id: &str, item: ChatItem) {
        if let Err(e) = self.store.lock().unwrap().put_item(task_id, item.clone()) {
            tracing::error!("saving chat of {task_id}: {e:#}");
        }
        let _ = self.events.send(Event::Item { task_id: task_id.to_string(), item });
    }

    pub fn subscribe(&self) -> broadcast::Receiver<Event> {
        self.events.subscribe()
    }

    // ── runs ──

    pub fn project_lock(&self, project_id: &str) -> Arc<tokio::sync::Mutex<()>> {
        self.locks.lock().unwrap().entry(project_id.to_string()).or_default().clone()
    }

    pub fn start_run(&self, task_id: &str) -> CancellationToken {
        let token = CancellationToken::new();
        self.running.lock().unwrap().insert(task_id.to_string(), token.clone());
        token
    }

    pub fn finish_run(&self, task_id: &str) {
        self.running.lock().unwrap().remove(task_id);
    }

    pub fn is_running(&self, task_id: &str) -> bool {
        self.running.lock().unwrap().contains_key(task_id)
    }

    /// Stops the task's Claude process. False if nothing was running.
    pub fn cancel(&self, task_id: &str) -> bool {
        match self.running.lock().unwrap().get(task_id) {
            Some(t) => {
                t.cancel();
                true
            }
            None => false,
        }
    }
}
