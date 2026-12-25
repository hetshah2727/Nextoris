//! Git per task: every task works on its own `nextoris/<task>` branch, so
//! review, merge and undo are plain git operations and `main` is never
//! touched until you merge.

use std::path::Path;

use anyhow::{bail, Context, Result};
use tokio::process::Command;

/// Commits are made as "Nextoris", so they're easy to tell apart in the log.
const IDENTITY: [&str; 4] = ["-c", "user.name=Nextoris", "-c", "user.email=nextoris@localhost"];

async fn git(cwd: &Path, args: &[&str]) -> Result<String> {
    let out = Command::new("git")
        .current_dir(cwd)
        .args(args)
        .output()
        .await
        .context("running git (is it installed on the server?)")?;
    if !out.status.success() {
        bail!("git {} failed: {}", args.join(" "), String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

pub async fn is_repo(cwd: &Path) -> bool {
    git(cwd, &["rev-parse", "--is-inside-work-tree"]).await.map(|s| s == "true").unwrap_or(false)
}

pub async fn current_branch(cwd: &Path) -> Result<String> {
    git(cwd, &["rev-parse", "--abbrev-ref", "HEAD"]).await
}

/// Uncommitted changes, including untracked files.
pub async fn is_dirty(cwd: &Path) -> Result<bool> {
    Ok(!git(cwd, &["status", "--porcelain"]).await?.is_empty())
}

pub async fn checkout(cwd: &Path, branch: &str) -> Result<()> {
    git(cwd, &["checkout", branch]).await.map(drop)
}

/// Creates `branch` from `base` and switches to it.
pub async fn start_branch(cwd: &Path, base: &str, branch: &str) -> Result<()> {
    git(cwd, &["checkout", "-b", branch, base]).await.map(drop)
}

/// Commits everything in the working tree. False when there was nothing to commit.
pub async fn commit_all(cwd: &Path, message: &str) -> Result<bool> {
    git(cwd, &["add", "-A"]).await?;
    // `diff --cached --quiet` fails exactly when something is staged
    if git(cwd, &["diff", "--cached", "--quiet"]).await.is_ok() {
        return Ok(false);
    }
    let mut args: Vec<&str> = IDENTITY.to_vec();
    args.extend(["commit", "-m", message]);
    git(cwd, &args).await?;
    Ok(true)
}

/// Files the task branch changed compared with where it started.
pub async fn changed_files(cwd: &Path, base: &str, branch: &str) -> Result<Vec<String>> {
    let range = format!("{base}...{branch}");
    Ok(git(cwd, &["diff", "--name-only", &range]).await?.lines().map(str::to_string).collect())
}

/// Merges the task branch into its base and deletes it.
pub async fn merge(cwd: &Path, base: &str, branch: &str, message: &str) -> Result<()> {
    if is_dirty(cwd).await? {
        commit_all(cwd, "nextoris: work in progress").await?;
    }
    checkout(cwd, base).await?;
    let mut args: Vec<&str> = IDENTITY.to_vec();
    args.extend(["merge", "--no-ff", "-m", message, branch]);
    if let Err(e) = git(cwd, &args).await {
        let _ = git(cwd, &["merge", "--abort"]).await;
        bail!("the merge has conflicts, so nothing was changed. Resolve it by hand with `git merge {branch}`. ({e})");
    }
    git(cwd, &["branch", "-d", branch]).await.map(drop)
}

/// Throws the task branch away and returns to its base.
pub async fn discard(cwd: &Path, base: &str, branch: &str) -> Result<()> {
    git(cwd, &["checkout", "-f", base]).await?;
    git(cwd, &["branch", "-D", branch]).await.map(drop)
}
