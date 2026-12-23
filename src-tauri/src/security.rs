use std::path::{Component, Path, PathBuf};

/// System directories that must never be used as a vault root or written to.
#[cfg(windows)]
const FORBIDDEN_PREFIXES: &[&str] = &[
    "c:\\windows",
    "c:\\program files",
    "c:\\program files (x86)",
    "c:\\programdata",
    "c:\\system volume information",
];

#[cfg(not(windows))]
const FORBIDDEN_PREFIXES: &[&str] = &[
    "/etc",
    "/usr",
    "/bin",
    "/sbin",
    "/var",
    "/proc",
    "/sys",
    "/dev",
    "/boot",
];

/// Normalize path string for prefix comparison (lowercase on Windows, strip \\?\ verbatim prefix).
fn normalize_for_check(path: &Path) -> String {
    let raw = path.to_string_lossy().to_string();
    let stripped = raw.strip_prefix("\\\\?\\").unwrap_or(&raw);
    if cfg!(windows) {
        stripped.replace('/', "\\").to_lowercase()
    } else {
        stripped.to_string()
    }
}

/// Returns true if the given path points inside a forbidden OS directory.
pub fn is_forbidden_dir(path: &Path) -> bool {
    let norm = normalize_for_check(path);
    FORBIDDEN_PREFIXES.iter().any(|prefix| {
        norm == *prefix || norm.starts_with(&format!("{prefix}\\")) || norm.starts_with(&format!("{prefix}/"))
    })
}

/// Validate a user-selected vault root directory.
pub fn validate_vault_root(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Vault path cannot be empty".to_string());
    }
    let candidate = PathBuf::from(trimmed);
    if is_forbidden_dir(&candidate) {
        return Err("Refusing to open a system directory as a vault".to_string());
    }
    let canonical = candidate
        .canonicalize()
        .map_err(|e| format!("Vault path does not exist or cannot be accessed: {e}"))?;
    if !canonical.is_dir() {
        return Err("Vault path must be a directory".to_string());
    }
    if is_forbidden_dir(&canonical) {
        return Err("Refusing to open a system directory as a vault".to_string());
    }
    Ok(canonical)
}

/// Validate a relative path within the active vault root and return the resolved full path.
/// Rejects absolute paths, drive prefixes, and parent (`..`) traversal.
pub fn resolve_in_vault(vault_root: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let trimmed = rel_path.trim().replace('\\', "/");
    if trimmed.is_empty() {
        return Err("Relative path cannot be empty".to_string());
    }
    if trimmed.starts_with('/') || trimmed.contains('\0') {
        return Err("Invalid path: absolute or null byte rejected".to_string());
    }
    // Reject Windows drive prefixes like "C:" or "e:/foo"
    if trimmed.len() >= 2 && trimmed.as_bytes()[1] == b':' {
        return Err("Invalid path: drive prefix rejected".to_string());
    }

    let rel = Path::new(&trimmed);
    for comp in rel.components() {
        match comp {
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err("Invalid path: traversal or root component rejected".to_string());
            }
            _ => {}
        }
    }

    let joined = vault_root.join(rel);

    // If the path already exists, canonicalize and double-check containment.
    if joined.exists() {
        let canon_root = vault_root
            .canonicalize()
            .unwrap_or_else(|_| vault_root.to_path_buf());
        let canon_target = joined
            .canonicalize()
            .map_err(|e| format!("Failed to canonicalize path: {e}"))?;
        if !canon_target.starts_with(&canon_root) {
            return Err("Path escapes vault root".to_string());
        }
        if is_forbidden_dir(&canon_target) {
            return Err("Path is inside a forbidden system directory".to_string());
        }
        return Ok(canon_target);
    }

    // For non-existing targets (writes / mkdir), verify containment via closest existing ancestor.
    let canon_root = vault_root
        .canonicalize()
        .unwrap_or_else(|_| vault_root.to_path_buf());
    let mut ancestor = joined.as_path();
    while !ancestor.exists() {
        match ancestor.parent() {
            Some(p) => ancestor = p,
            None => return Err("Path has no valid ancestor".to_string()),
        }
    }
    let canon_ancestor = ancestor
        .canonicalize()
        .map_err(|e| format!("Failed to resolve ancestor: {e}"))?;
    if !canon_ancestor.starts_with(&canon_root) {
        return Err("Target path escapes vault root".to_string());
    }
    Ok(joined)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn rejects_traversal_and_absolute_paths() {
        let tmp = std::env::temp_dir().join("cinnabar_sec_test");
        let _ = fs::create_dir_all(&tmp);
        assert!(resolve_in_vault(&tmp, "../secret.txt").is_err());
        assert!(resolve_in_vault(&tmp, "a/../../secret.txt").is_err());
        assert!(resolve_in_vault(&tmp, "/etc/passwd").is_err());
        assert!(resolve_in_vault(&tmp, "C:\\Windows\\win.ini").is_err());
        assert!(resolve_in_vault(&tmp, "").is_err());
        assert!(resolve_in_vault(&tmp, "manuscript/vol-01/ch-01.md").is_ok());
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn detects_forbidden_system_dirs() {
        #[cfg(windows)]
        {
            assert!(is_forbidden_dir(Path::new("C:\\Windows\\System32")));
            assert!(is_forbidden_dir(Path::new("C:\\Program Files\\App")));
            assert!(!is_forbidden_dir(Path::new("E:\\Projects\\MyNovel")));
        }
        #[cfg(not(windows))]
        {
            assert!(is_forbidden_dir(Path::new("/etc/passwd")));
            assert!(!is_forbidden_dir(Path::new("/home/author/MyNovel")));
        }
    }
}
