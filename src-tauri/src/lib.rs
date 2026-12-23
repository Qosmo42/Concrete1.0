#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fs_ops;
mod git_ops;
mod indexer;
mod security;
mod watcher;

use fs_ops::ProjectFile;
use git_ops::GitStatusInfo;
use indexer::VaultIndex;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use watcher::VaultWatcher;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppDataPaths {
    pub active_vault: Option<String>,
    pub app_data_dir: String,
    pub app_config_dir: String,
    pub local_data_dir: String,
    pub demo_sandbox_dir: String,
}

pub struct ActiveVault(pub Mutex<Option<PathBuf>>);

fn require_vault(state: &State<'_, ActiveVault>) -> Result<PathBuf, String> {
    let guard = state.0.lock().map_err(|_| "Vault state lock poisoned")?;
    guard
        .clone()
        .ok_or_else(|| "No active vault open. Call set_active_vault first.".to_string())
}

#[tauri::command]
fn set_active_vault(
    app: AppHandle,
    path: String,
    vault_state: State<'_, ActiveVault>,
    watcher_state: State<'_, VaultWatcher>,
) -> Result<String, String> {
    let validated = security::validate_vault_root(&path)?;
    {
        let mut guard = vault_state.0.lock().map_err(|_| "Vault state lock poisoned")?;
        *guard = Some(validated.clone());
    }
    let _ = watcher::start_watching(app, &watcher_state, &validated);
    Ok(validated.to_string_lossy().replace('\\', "/"))
}

#[tauri::command]
fn list_project_files(
    sub_dir: Option<String>,
    vault_state: State<'_, ActiveVault>,
) -> Result<Vec<ProjectFile>, String> {
    let root = require_vault(&vault_state)?;
    fs_ops::list_vault_files(&root, sub_dir.as_deref())
}

#[tauri::command]
fn read_file(path: String, vault_state: State<'_, ActiveVault>) -> Result<String, String> {
    let root = require_vault(&vault_state)?;
    fs_ops::read_vault_file(&root, &path)
}

#[tauri::command]
fn write_file(
    path: String,
    content: String,
    vault_state: State<'_, ActiveVault>,
) -> Result<(), String> {
    let root = require_vault(&vault_state)?;
    fs_ops::write_vault_file_atomic(&root, &path, &content)
}

#[tauri::command]
fn read_binary_file(path: String, vault_state: State<'_, ActiveVault>) -> Result<Vec<u8>, String> {
    let root = require_vault(&vault_state)?;
    fs_ops::read_vault_bytes(&root, &path)
}

#[tauri::command]
fn write_binary_file(
    path: String,
    bytes: Vec<u8>,
    vault_state: State<'_, ActiveVault>,
) -> Result<(), String> {
    let root = require_vault(&vault_state)?;
    fs_ops::write_vault_bytes_atomic(&root, &path, &bytes)
}

#[tauri::command]
fn path_exists(path: String, vault_state: State<'_, ActiveVault>) -> Result<bool, String> {
    let root = require_vault(&vault_state)?;
    fs_ops::vault_path_exists(&root, &path)
}

#[tauri::command]
fn create_dir(path: String, vault_state: State<'_, ActiveVault>) -> Result<(), String> {
    let root = require_vault(&vault_state)?;
    fs_ops::create_vault_dir(&root, &path)
}

#[tauri::command]
fn delete_path(path: String, vault_state: State<'_, ActiveVault>) -> Result<(), String> {
    let root = require_vault(&vault_state)?;
    fs_ops::delete_vault_path(&root, &path)
}

#[tauri::command]
fn rename_path(
    from: String,
    to: String,
    vault_state: State<'_, ActiveVault>,
) -> Result<(), String> {
    let root = require_vault(&vault_state)?;
    fs_ops::rename_vault_path(&root, &from, &to)
}

#[tauri::command]
fn index_vault(vault_state: State<'_, ActiveVault>) -> Result<VaultIndex, String> {
    let root = require_vault(&vault_state)?;
    Ok(indexer::build_vault_index(&root))
}

#[tauri::command]
fn git_status(vault_state: State<'_, ActiveVault>) -> Result<GitStatusInfo, String> {
    let root = require_vault(&vault_state)?;
    Ok(git_ops::get_git_status(&root))
}

#[tauri::command]
fn git_init(vault_state: State<'_, ActiveVault>) -> Result<String, String> {
    let root = require_vault(&vault_state)?;
    git_ops::init_git_repo(&root)
}

#[tauri::command]
fn git_commit_backup(
    message: String,
    vault_state: State<'_, ActiveVault>,
) -> Result<String, String> {
    let root = require_vault(&vault_state)?;
    git_ops::commit_backup(&root, &message)
}

#[tauri::command]
fn get_app_paths(
    app: AppHandle,
    vault_state: State<'_, ActiveVault>,
) -> Result<AppDataPaths, String> {
    let active_vault = vault_state
        .0
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .map(|p| p.to_string_lossy().to_string());
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))?;
    let app_config = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed to resolve app_config_dir: {e}"))?;
    let local_data = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Failed to resolve app_local_data_dir: {e}"))?;
    let demo_sandbox = local_data.join("demo-sandbox");

    Ok(AppDataPaths {
        active_vault,
        app_data_dir: app_data.to_string_lossy().to_string(),
        app_config_dir: app_config.to_string_lossy().to_string(),
        local_data_dir: local_data.to_string_lossy().to_string(),
        demo_sandbox_dir: demo_sandbox.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn open_path_in_explorer(path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Path cannot be empty".to_string());
    }
    let target = PathBuf::from(trimmed);
    if !target.exists() {
        std::fs::create_dir_all(&target)
            .map_err(|e| format!("Could not create directory: {e}"))?;
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {e}"))?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn factory_reset_app_data(app: AppHandle) -> Result<(), String> {
    // Only clears Cinnabar's own config/cache/sandbox dirs — NEVER touches user novel vaults.
    let targets = [
        app.path().app_local_data_dir().ok().map(|p| p.join("demo-sandbox")),
        app.path().app_config_dir().ok(),
        app.path().app_data_dir().ok(),
    ];
    for dir in targets.into_iter().flatten() {
        if dir.exists() {
            let _ = std::fs::remove_dir_all(&dir);
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ActiveVault(Mutex::new(None)))
        .manage(VaultWatcher(Mutex::new(None)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            set_active_vault,
            list_project_files,
            read_file,
            write_file,
            read_binary_file,
            write_binary_file,
            path_exists,
            create_dir,
            delete_path,
            rename_path,
            index_vault,
            git_status,
            git_init,
            git_commit_backup,
            get_app_paths,
            open_path_in_explorer,
            factory_reset_app_data,
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Cinnabar Studio");
}
