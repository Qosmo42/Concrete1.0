use std::path::{Path, PathBuf};

fn storage_path(root: &Path, relative: &str) -> Result<PathBuf, &'static str> {
    let relative = Path::new(relative);
    if relative.is_absolute()
        || relative
            .components()
            .any(|item| !matches!(item, std::path::Component::Normal(_)))
    {
        return Err("INVALID_STORAGE_PATH");
    }
    Ok(root.join("KnowledgeVault/vault").join(relative))
}

#[test]
fn portable_storage_keeps_user_data_outside_application_directory() {
    let root = Path::new("X:/");
    let audio = storage_path(root, "data/audio/meeting.wav").unwrap();
    assert!(audio.starts_with(root.join("KnowledgeVault/vault")));
    assert!(!audio.starts_with(root.join("KnowledgeVault/app")));
    assert!(storage_path(root, "../app/client.exe").is_err());
}
