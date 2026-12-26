//! Task and chat persistence with PostgreSQL and a legacy JSON fallback.

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

use anyhow::{Context, Result};
use serde_json::Value;
use tokio::runtime::Handle;
use tokio_postgres::{Client, NoTls};

use crate::model::{ChatItem, Task};

pub struct Store {
    dir: PathBuf,
    tasks: Vec<Task>,
    chats: HashMap<String, Vec<ChatItem>>,
    database: Option<Database>,
}

impl Store {
    pub async fn open(dir: &Path, database_url: Option<&str>) -> Result<Self> {
        fs::create_dir_all(dir.join("chats")).context("creating the data directory")?;
        fs::create_dir_all(dir.join("shots"))?;

        if let Some(url) = database_url {
            return Self::open_database(dir, url).await;
        }

        let mut tasks = read_legacy_tasks(dir)?;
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

        let store = Self { dir: dir.to_path_buf(), tasks, chats, database: None };
        store.save_tasks()?;
        Ok(store)
    }

    async fn open_database(dir: &Path, url: &str) -> Result<Self> {
        let mut database = Database { url: url.to_owned(), client: connect(url).await? };
        let transaction = database.client.transaction().await?;
        transaction.batch_execute(include_str!("../migrations/001_task_history.sql")).await?;
        transaction.batch_execute("LOCK TABLE schema_migrations IN EXCLUSIVE MODE").await?;
        let import_needed = transaction.execute(
            "INSERT INTO schema_migrations (name) VALUES ('legacy_json_import') ON CONFLICT DO NOTHING",
            &[],
        ).await? == 1;
        if import_needed {
            for task in read_legacy_tasks(dir)? {
                transaction.execute(
                    "INSERT INTO tasks (id, payload) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                    &[&task.id, &serde_json::to_value(&task)?],
                ).await?;
                let chat_path = dir.join("chats").join(format!("{}.json", task.id));
                if chat_path.try_exists()? {
                    let items: Vec<ChatItem> = serde_json::from_slice(&fs::read(&chat_path)?)
                        .with_context(|| format!("reading {}", chat_path.display()))?;
                    for item in items {
                        transaction.execute(
                            "INSERT INTO chat_items (task_id, id, payload) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
                            &[&task.id, &item.id(), &serde_json::to_value(&item)?],
                        ).await?;
                    }
                }
            }
        }
        transaction.batch_execute(
            "UPDATE tasks SET payload = payload || jsonb_build_object(
                'status', 'failed', 'summary', COALESCE(summary, 'Stopped: the server restarted')
            ) WHERE status = 'running'",
        ).await?;
        let tasks = transaction.query("SELECT payload FROM tasks", &[]).await?
            .into_iter()
            .map(|row| serde_json::from_value(row.get::<_, Value>(0)))
            .collect::<std::result::Result<Vec<Task>, _>>()?;
        let mut chats = HashMap::<String, Vec<ChatItem>>::new();
        for row in transaction.query("SELECT task_id, payload FROM chat_items ORDER BY sequence", &[]).await? {
            chats.entry(row.get(0)).or_default().push(serde_json::from_value(row.get(1))?);
        }
        transaction.commit().await?;
        Ok(Self { dir: dir.to_path_buf(), tasks, chats, database: Some(database) })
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
        if let Some(database) = &mut self.database {
            let payload = serde_json::to_value(&task)?;
            Handle::current().block_on(async {
                database.client().await?.execute(
                    "INSERT INTO tasks (id, payload) VALUES ($1, $2)
                     ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload",
                    &[&task.id, &payload],
                ).await.context("writing task to PostgreSQL")
            })?;
        }
        match self.tasks.iter_mut().find(|t| t.id == task.id) {
            Some(t) => *t = task,
            None => self.tasks.push(task),
        }
        if self.database.is_none() {
            self.save_tasks()?;
        }
        Ok(())
    }

    /// Adds the item, or replaces the one with the same id.
    pub fn put_item(&mut self, task_id: &str, item: ChatItem) -> Result<()> {
        if let Some(database) = &mut self.database {
            let payload = serde_json::to_value(&item)?;
            Handle::current().block_on(async {
                database.client().await?.execute(
                    "INSERT INTO chat_items (task_id, id, payload) VALUES ($1, $2, $3)
                     ON CONFLICT (task_id, id) DO UPDATE SET payload = EXCLUDED.payload",
                    &[&task_id, &item.id(), &payload],
                ).await.context("writing chat to PostgreSQL")
            })?;
        }
        let chat = self.chats.entry(task_id.to_string()).or_default();
        match chat.iter_mut().find(|x| x.id() == item.id()) {
            Some(x) => *x = item,
            None => chat.push(item),
        }
        if self.database.is_none() {
            self.save_chat(task_id)?;
        }
        Ok(())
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

struct Database {
    url: String,
    client: Client,
}

impl Database {
    async fn client(&mut self) -> Result<&Client> {
        if self.client.is_closed() {
            self.client = connect(&self.url).await?;
        }
        Ok(&self.client)
    }
}

async fn connect(url: &str) -> Result<Client> {
    let mut config = url.parse::<tokio_postgres::Config>().context("invalid DATABASE_URL")?;
    config.connect_timeout(std::time::Duration::from_secs(5));
    let (client, connection) = config.connect(NoTls).await.context("connecting to PostgreSQL")?;
    tokio::spawn(async move {
        if let Err(error) = connection.await {
            tracing::warn!("PostgreSQL connection closed: {error}");
        }
    });
    Ok(client)
}

fn read_legacy_tasks(dir: &Path) -> Result<Vec<Task>> {
    let path = dir.join("tasks.json");
    if path.try_exists()? {
        serde_json::from_slice(&fs::read(path)?).context("reading tasks.json")
    } else {
        Ok(Vec::new())
    }
}

/// Write to a temp file, then rename, so a crash never leaves half a file.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)?;
    Ok(())
}
