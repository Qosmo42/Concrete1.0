use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Command;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct GitStatusInfo {
    pub git_available: bool,
    pub is_repo: bool,
    pub branch: String,
    pub changed_files: usize,
    pub summary: String,
}

fn git_available() -> bool {
    Command::new("git").arg("--version").output().is_ok()
}

pub fn get_git_status(vault_root: &Path) -> GitStatusInfo {
    if !git_available() {
        return GitStatusInfo {
            git_available: false,
            is_repo: false,
            branch: String::new(),
            changed_files: 0,
            summary: "Git CLI not installed".to_string(),
        };
    }

    let is_repo = vault_root.join(".git").exists();
    if !is_repo {
        return GitStatusInfo {
            git_available: true,
            is_repo: false,
            branch: String::new(),
            changed_files: 0,
            summary: "Not a local Git repository yet".to_string(),
        };
    }

    let branch = Command::new("git")
        .args(["branch", "--show-current"])
        .current_dir(vault_root)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();

    let porcelain = Command::new("git")
        .args(["status", "--porcelain"])
        .current_dir(vault_root)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();

    let changed = porcelain.lines().filter(|l| !l.trim().is_empty()).count();
    let summary = if changed == 0 {
        "Clean working tree".to_string()
    } else {
        format!("{changed} uncommitted change(s)")
    };

    GitStatusInfo {
        git_available: true,
        is_repo: true,
        branch,
        changed_files: changed,
        summary,
    }
}

pub fn init_git_repo(vault_root: &Path) -> Result<String, String> {
    if !git_available() {
        return Err("Git CLI is not installed on this machine".to_string());
    }
    let out = Command::new("git")
        .arg("init")
        .current_dir(vault_root)
        .output()
        .map_err(|e| format!("Failed to run git init: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).to_string());
    }
    Ok("Initialized local Git repository".to_string())
}

pub fn commit_backup(vault_root: &Path, message: &str) -> Result<String, String> {
    if !git_available() {
        return Err("Git CLI is not installed on this machine".to_string());
    }
    let add = Command::new("git")
        .args(["add", "-A"])
        .current_dir(vault_root)
        .output()
        .map_err(|e| format!("git add failed: {e}"))?;
    if !add.status.success() {
        return Err(String::from_utf8_lossy(&add.stderr).to_string());
    }
    let msg = if message.trim().is_empty() {
        "Cinnabar backup snapshot"
    } else {
        message.trim()
    };
    let commit = Command::new("git")
        .args(["commit", "-m", msg])
        .current_dir(vault_root)
        .output()
        .map_err(|e| format!("git commit failed: {e}"))?;
    if !commit.status.success() {
        let stderr = String::from_utf8_lossy(&commit.stderr).to_string();
        let stdout = String::from_utf8_lossy(&commit.stdout).to_string();
        if stdout.contains("nothing to commit") || stderr.contains("nothing to commit") {
            return Ok("Nothing new to commit".to_string());
        }
        return Err(format!("{stderr}{stdout}"));
    }
    Ok(format!("Backup commit created: {msg}"))
}
