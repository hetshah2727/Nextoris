//! Tasks and their chats, kept as JSON files under the data directory:
//!
//! ```text
//! data/tasks.json          every task, newest first
//! data/chats/<task>.json   that task's chat items
//! data/shots/<id>.jpg      screenshots sent with commands
//! ```
//!
//! Small and dependency-free on purpose: a home server has tens of tasks a
//! day, and plain files are easy to back up, read and delete.

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

use anyhow::{Context, Result};

use crate::model::{ChatItem, Task};

pub struct Store {
    dir: PathBuf,
    tasks: Vec<Task>,
    chats: HashMap<String, Vec<ChatItem>>,
}

impl Store {
    pub fn open(dir: &Path) -> Result<Self> {
        fs::create_dir_all(dir.join("chats")).context("creating the data directory")?;
        fs::create_dir_all(dir.join("shots"))?;

        let tasks_path = dir.join("tasks.json");
        let mut tasks: Vec<Task> = if tasks_path.exists() {
            serde_json::from_slice(&fs::read(&tasks_path)?).context("reading tasks.json")?
        } else {
            Vec::new()
        };

        // a task can't still be running after a restart: its Claude process is gone
        for t in tasks.iter_mut() {
            if t.status == crate::model::TaskStatus::Running {
                t.status = crate::model::TaskStatus::Failed;
                t.summary.get_or_insert_with(|| "Stopped: the server restarted".into());
            }
        }

        let mut chats = HashMap::new();
        for t in &tasks {
            let p = dir.join("chats").join(format!("{}.json", t.id));
            if let Ok(bytes) = fs::read(&p) {
                if let Ok(items) = serde_json::from_slice::<Vec<ChatItem>>(&bytes) {
                    chats.insert(t.id.clone(), items);
                }
            }
        }

        let store = Self { dir: dir.to_path_buf(), tasks, chats };
        store.save_tasks()?;
        Ok(store)
    }

    pub fn shots_dir(&self) -> PathBuf {
        self.dir.join("shots")
    }

    pub fn tasks(&self) -> Vec<Task> {
        let mut v = self.tasks.clone();
        v.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        v
    }

    pub fn task(&self, id: &str) -> Option<Task> {
        self.tasks.iter().find(|t| t.id == id).cloned()
    }

    pub fn chat(&self, id: &str) -> Vec<ChatItem> {
        self.chats.get(id).cloned().unwrap_or_default()
    }

    pub fn put_task(&mut self, task: Task) -> Result<()> {
        match self.tasks.iter_mut().find(|t| t.id == task.id) {
            Some(t) => *t = task,
            None => self.tasks.push(task),
        }
        self.save_tasks()
    }

    /// Adds the item, or replaces the one with the same id.
    pub fn put_item(&mut self, task_id: &str, item: ChatItem) -> Result<()> {
        let chat = self.chats.entry(task_id.to_string()).or_default();
        match chat.iter_mut().find(|x| x.id() == item.id()) {
            Some(x) => *x = item,
            None => chat.push(item),
        }
        self.save_chat(task_id)
    }

    fn save_tasks(&self) -> Result<()> {
        write_atomic(&self.dir.join("tasks.json"), &serde_json::to_vec_pretty(&self.tasks)?)
    }

    fn save_chat(&self, task_id: &str) -> Result<()> {
        let items = self.chats.get(task_id).map(|v| v.as_slice()).unwrap_or(&[]);
        write_atomic(
            &self.dir.join("chats").join(format!("{task_id}.json")),
            &serde_json::to_vec_pretty(items)?,
        )
    }
}

/// Write to a temp file, then rename, so a crash never leaves half a file.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)?;
    Ok(())
}
