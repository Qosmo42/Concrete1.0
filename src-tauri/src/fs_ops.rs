use crate::security::resolve_in_vault;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use walkdir::WalkDir;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ProjectFile {
    pub path: String,      // normalized forward-slash relative path from vault root
    pub name: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified_ms: u64,
}

/// Convert an absolute path inside vault_root into a normalized forward-slash relative path.
fn to_rel_path(vault_root: &Path, full: &Path) -> Option<String> {
    let rel = full.strip_prefix(vault_root).ok()?;
    let s = rel.to_string_lossy().replace('\\', "/");
    if s.is_empty() { None } else { Some(s) }
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Recursively list files inside the vault (skipping .git, node_modules, target).
pub fn list_vault_files(vault_root: &Path, sub_dir: Option<&str>) -> Result<Vec<ProjectFile>, String> {
    let start = match sub_dir {
        Some(rel) if !rel.trim().is_empty() => resolve_in_vault(vault_root, rel)?,
        _ => vault_root.to_path_buf(),
    };
    if !start.exists() {
        return Ok(Vec::new());
    }

    let canon_root = vault_root
        .canonicalize()
        .unwrap_or_else(|_| vault_root.to_path_buf());

    let mut out = Vec::new();
    for entry in WalkDir::new(&start)
        .min_depth(1)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            name != ".git" && name != "node_modules" && name != "target"
        })
        .flatten()
    {
        let p = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let rel = match to_rel_path(&canon_root, p).or_else(|| to_rel_path(vault_root, p)) {
            Some(r) => r,
            None => continue,
        };
        let name = p
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        out.push(ProjectFile {
            path: rel,
            name,
            is_dir: meta.is_dir(),
            size: meta.len(),
            modified_ms: modified_ms(&meta),
        });
    }

    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.path.cmp(&b.path)));
    Ok(out)
}

/// Read UTF-8 text file safely inside vault.
pub fn read_vault_file(vault_root: &Path, rel_path: &str) -> Result<String, String> {
    let target = resolve_in_vault(vault_root, rel_path)?;
    fs::read_to_string(&target).map_err(|e| format!("Failed to read '{rel_path}': {e}"))
}

/// Atomic UTF-8 write: writes to sibling `.cinnabar-tmp`, flushes with `sync_all`, then renames.
pub fn write_vault_file_atomic(
    vault_root: &Path,
    rel_path: &str,
    content: &str,
) -> Result<(), String> {
    write_vault_bytes_atomic(vault_root, rel_path, content.as_bytes())
}

/// Atomic binary write inside vault (used for maps, portraits, .docx, .epub exports).
pub fn write_vault_bytes_atomic(
    vault_root: &Path,
    rel_path: &str,
    bytes: &[u8],
) -> Result<(), String> {
    let target = resolve_in_vault(vault_root, rel_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dirs: {e}"))?;
    }

    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file");
    let tmp_name = format!(".{file_name}.{}.cinnabar-tmp", std::process::id());
    let tmp_path = target.with_file_name(tmp_name);

    {
        let mut f = File::create(&tmp_path)
            .map_err(|e| format!("Failed to create temp file: {e}"))?;
        f.write_all(bytes)
            .map_err(|e| format!("Failed to write temp file: {e}"))?;
        f.sync_all()
            .map_err(|e| format!("Failed to flush temp file: {e}"))?;
    }

    if let Err(rename_err) = fs::rename(&tmp_path, &target) {
        // On Windows, rename fails if target exists; retry after removing target safely.
        if target.exists() {
            fs::remove_file(&target)
                .map_err(|e| format!("Failed to replace existing file: {e}"))?;
            fs::rename(&tmp_path, &target).map_err(|e| {
                let _ = fs::remove_file(&tmp_path);
                format!("Failed to rename temp file into place: {e}")
            })?;
        } else {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Failed to rename temp file: {rename_err}"));
        }
    }
    Ok(())
}

/// Read raw bytes from a vault file.
pub fn read_vault_bytes(vault_root: &Path, rel_path: &str) -> Result<Vec<u8>, String> {
    let target = resolve_in_vault(vault_root, rel_path)?;
    fs::read(&target).map_err(|e| format!("Failed to read bytes '{rel_path}': {e}"))
}

/// Check if a relative path exists inside the vault.
pub fn vault_path_exists(vault_root: &Path, rel_path: &str) -> Result<bool, String> {
    let target = resolve_in_vault(vault_root, rel_path)?;
    Ok(target.exists())
}

/// Create a directory (and any missing parents) inside the vault.
pub fn create_vault_dir(vault_root: &Path, rel_path: &str) -> Result<(), String> {
    let target = resolve_in_vault(vault_root, rel_path)?;
    fs::create_dir_all(&target).map_err(|e| format!("Failed to create dir '{rel_path}': {e}"))
}

/// Delete a file or empty/recursive directory inside the vault.
pub fn delete_vault_path(vault_root: &Path, rel_path: &str) -> Result<(), String> {
    let target = resolve_in_vault(vault_root, rel_path)?;
    if !target.exists() {
        return Ok(());
    }
    if target.is_dir() {
        fs::remove_dir_all(&target).map_err(|e| format!("Failed to remove dir '{rel_path}': {e}"))
    } else {
        fs::remove_file(&target).map_err(|e| format!("Failed to remove file '{rel_path}': {e}"))
    }
}

/// Rename/move a file or directory within the active vault.
pub fn rename_vault_path(vault_root: &Path, from_rel: &str, to_rel: &str) -> Result<(), String> {
    let src = resolve_in_vault(vault_root, from_rel)?;
    let dst = resolve_in_vault(vault_root, to_rel)?;
    if !src.exists() {
        return Err(format!("Source path does not exist: '{from_rel}'"));
    }
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create target dir: {e}"))?;
    }
    fs::rename(&src, &dst).map_err(|e| format!("Failed to rename '{from_rel}' -> '{to_rel}': {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn atomic_write_read_rename_delete_roundtrip() {
        let root = std::env::temp_dir().join(format!("cinnabar_fs_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();

        write_vault_file_atomic(&root, "manuscript/arc-01/ch-01.md", "Hello jade world").unwrap();
        assert!(vault_path_exists(&root, "manuscript/arc-01/ch-01.md").unwrap());
        assert_eq!(
            read_vault_file(&root, "manuscript/arc-01/ch-01.md").unwrap(),
            "Hello jade world"
        );

        // Overwrite atomically
        write_vault_file_atomic(&root, "manuscript/arc-01/ch-01.md", "Updated prose").unwrap();
        assert_eq!(
            read_vault_file(&root, "manuscript/arc-01/ch-01.md").unwrap(),
            "Updated prose"
        );

        rename_vault_path(&root, "manuscript/arc-01/ch-01.md", "manuscript/arc-01/ch-01-renamed.md").unwrap();
        assert!(!vault_path_exists(&root, "manuscript/arc-01/ch-01.md").unwrap());
        assert!(vault_path_exists(&root, "manuscript/arc-01/ch-01-renamed.md").unwrap());

        let files = list_vault_files(&root, None).unwrap();
        assert!(files.iter().any(|f| f.path == "manuscript/arc-01/ch-01-renamed.md"));

        delete_vault_path(&root, "manuscript/arc-01/ch-01-renamed.md").unwrap();
        assert!(!vault_path_exists(&root, "manuscript/arc-01/ch-01-renamed.md").unwrap());

        let _ = fs::remove_dir_all(&root);
    }
}
