use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

pub struct VaultWatcher(pub Mutex<Option<RecommendedWatcher>>);

pub fn start_watching(app: AppHandle, state: &VaultWatcher, vault_root: &Path) -> Result<(), String> {
    let app_clone = app.clone();
    let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        if let Ok(event) = res {
            let paths: Vec<String> = event
                .paths
                .iter()
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .filter(|p| !p.contains(".cinnabar-tmp") && !p.contains("/.git/"))
                .collect();
            if !paths.is_empty() {
                let _ = app_clone.emit("vault-changed", paths);
            }
        }
    })
    .map_err(|e| format!("Failed to initialize file watcher: {e}"))?;

    watcher
        .watch(vault_root, RecursiveMode::Recursive)
        .map_err(|e| format!("Failed to watch vault directory: {e}"))?;

    let mut guard = state.0.lock().map_err(|_| "Watcher lock poisoned")?;
    *guard = Some(watcher);
    Ok(())
}
