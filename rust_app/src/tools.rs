use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const BLENDER_EXPORT_PY: &str = include_str!("../../blender_export.py");
pub const MAX_IMPORT_PY: &str = include_str!("../../max_import.py");

#[derive(Debug, Clone)]
pub struct ExtractedScripts {
    pub blender_export: PathBuf,
    pub max_import: PathBuf,
}

pub fn extract_embedded_scripts() -> Result<ExtractedScripts, String> {
    let mut hasher = DefaultHasher::new();
    BLENDER_EXPORT_PY.hash(&mut hasher);
    MAX_IMPORT_PY.hash(&mut hasher);
    let tag = format!("{:016x}", hasher.finish());

    let dir = std::env::temp_dir().join(format!("blend2corona_v2_scripts_{tag}"));
    fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать временную папку: {e}"))?;

    let blender_export = dir.join("blender_export.py");
    let max_import = dir.join("max_import.py");

    if !blender_export.is_file() {
        fs::write(&blender_export, BLENDER_EXPORT_PY)
            .map_err(|e| format!("Не удалось записать blender_export.py: {e}"))?;
    }
    if !max_import.is_file() {
        fs::write(&max_import, MAX_IMPORT_PY)
            .map_err(|e| format!("Не удалось записать max_import.py: {e}"))?;
    }

    Ok(ExtractedScripts {
        blender_export,
        max_import,
    })
}

pub fn find_blender(override_path: &str) -> Option<PathBuf> {
    let trimmed = override_path.trim();
    if !trimmed.is_empty() {
        let p = PathBuf::from(trimmed);
        if p.is_file() {
            return Some(p);
        }
    }
    if let Ok(env_p) = std::env::var("BLENDER_EXE") {
        let p = PathBuf::from(env_p);
        if p.is_file() {
            return Some(p);
        }
    }
    let base = Path::new(r"C:\Program Files\Blender Foundation");
    if let Ok(entries) = fs::read_dir(base) {
        let mut dirs: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        dirs.sort();
        dirs.reverse();
        for d in dirs {
            let exe = d.join("blender.exe");
            if exe.is_file() {
                return Some(exe);
            }
        }
    }
    which_exe("blender.exe")
}

pub fn find_maxbatch(override_path: &str) -> Option<PathBuf> {
    let trimmed = override_path.trim();
    if !trimmed.is_empty() {
        let p = PathBuf::from(trimmed);
        if p.is_file() {
            return Some(p);
        }
    }
    if let Ok(env_p) = std::env::var("MAXBATCH_EXE") {
        let p = PathBuf::from(env_p);
        if p.is_file() {
            return Some(p);
        }
    }
    let base = Path::new(r"C:\Program Files\Autodesk");
    if let Ok(entries) = fs::read_dir(base) {
        let mut dirs: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.is_dir()
                    && p.file_name()
                        .and_then(|n| n.to_str())
                        .map(|s| s.to_ascii_lowercase().contains("3ds max"))
                        .unwrap_or(false)
            })
            .collect();
        dirs.sort();
        dirs.reverse();
        for d in dirs {
            let exe = d.join("3dsmaxbatch.exe");
            if exe.is_file() {
                return Some(exe);
            }
        }
    }
    which_exe("3dsmaxbatch.exe")
}

fn which_exe(name: &str) -> Option<PathBuf> {
    let out = Command::new("where")
        .arg(name)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout);
    s.lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_file())
}

pub fn scan_hdris(dir: &str) -> Vec<PathBuf> {
    let mut result = Vec::new();
    let root = Path::new(dir);
    if !root.is_dir() {
        return result;
    }
    if let Ok(entries) = fs::read_dir(root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
                    let low = ext.to_ascii_lowercase();
                    if low == "exr" || low == "hdr" {
                        result.push(path);
                    }
                }
            }
        }
    }
    result.sort_by(|a, b| {
        a.file_name()
            .unwrap_or_default()
            .to_ascii_lowercase()
            .cmp(&b.file_name().unwrap_or_default().to_ascii_lowercase())
    });
    result
}

pub fn scan_blends_in_dir(dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
                    if ext.eq_ignore_ascii_case("blend") {
                        found.push(path);
                    }
                }
            }
        }
    }
    found.sort_by(|a, b| {
        a.file_name()
            .unwrap_or_default()
            .to_ascii_lowercase()
            .cmp(&b.file_name().unwrap_or_default().to_ascii_lowercase())
    });
    found
}

pub fn short_tool_name(path: &Path) -> String {
    path.parent()
        .and_then(|p| p.file_name())
        .and_then(|n| n.to_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| path.display().to_string())
}

pub fn open_with_default_app(path: &Path) {
    let _ = Command::new("cmd")
        .args(["/C", "start", "", &path.to_string_lossy()])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

pub fn open_folder_in_explorer(dir: &Path) {
    let _ = Command::new("explorer").arg(dir).spawn();
}
