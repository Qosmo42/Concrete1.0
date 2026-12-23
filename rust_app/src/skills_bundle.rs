use std::fs;
use std::path::{Path, PathBuf};

pub const SKILL_IDS: [&str; 3] = [
    "blend-corona-asset-pack",
    "professional-subd-topology",
    "procedural-product-modeling",
];

pub struct EmbeddedFile {
    pub rel_path: &'static str,
    pub bytes: &'static [u8],
}

pub const BUNDLED_SKILL_FILES: &[EmbeddedFile] = &[
    // 1. blend-corona-asset-pack
    EmbeddedFile {
        rel_path: "blend-corona-asset-pack/SKILL.md",
        bytes: include_bytes!("../bundled_skills/blend-corona-asset-pack/SKILL.md"),
    },
    EmbeddedFile {
        rel_path: "blend-corona-asset-pack/references/AI_ASSET_SPEC.md",
        bytes: include_bytes!("../bundled_skills/blend-corona-asset-pack/references/AI_ASSET_SPEC.md"),
    },
    EmbeddedFile {
        rel_path: "blend-corona-asset-pack/scripts/pbr_map_gen.py",
        bytes: include_bytes!("../bundled_skills/blend-corona-asset-pack/scripts/pbr_map_gen.py"),
    },
    EmbeddedFile {
        rel_path: "blend-corona-asset-pack/scripts/validate_asset_pack.py",
        bytes: include_bytes!("../bundled_skills/blend-corona-asset-pack/scripts/validate_asset_pack.py"),
    },
    // 2. professional-subd-topology
    EmbeddedFile {
        rel_path: "professional-subd-topology/SKILL.md",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/SKILL.md"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/README.md",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/README.md"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/scripts/check_obj.py",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/scripts/check_obj.py"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/00-arches.jpg",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/00-arches.jpg"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/01-flow.md",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/01-flow.md"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/01-flow.jpeg",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/01-flow.jpeg"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/02-holes.md",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/02-holes.md"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/02-holes.jpeg",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/02-holes.jpeg"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/03-revolution.md",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/03-revolution.md"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/03-revolution.jpeg",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/03-revolution.jpeg"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/04-density.md",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/04-density.md"),
    },
    EmbeddedFile {
        rel_path: "professional-subd-topology/references/04-density.jpeg",
        bytes: include_bytes!("../bundled_skills/professional-subd-topology/references/04-density.jpeg"),
    },
    // 3. procedural-product-modeling
    EmbeddedFile {
        rel_path: "procedural-product-modeling/SKILL.md",
        bytes: include_bytes!("../bundled_skills/procedural-product-modeling/SKILL.md"),
    },
];

pub const AGENTS_MD_BYTES: &[u8] = include_bytes!("../bundled_skills/AGENTS.md");
pub const AI_ASSET_SPEC_BYTES: &[u8] =
    include_bytes!("../bundled_skills/blend-corona-asset-pack/references/AI_ASSET_SPEC.md");

const AGENTS_MARKER: &str = "<!-- Managed by Blend2Corona v2 portable skills bundle -->";

fn user_home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
}

fn write_skills_into(skills_root: &Path) -> Result<usize, String> {
    let mut count = 0usize;
    for file in BUNDLED_SKILL_FILES {
        let dest = skills_root.join(file.rel_path);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Не удалось создать папку {}: {e}", parent.display()))?;
        }
        fs::write(&dest, file.bytes)
            .map_err(|e| format!("Не удалось записать {}: {e}", dest.display()))?;
        count += 1;
    }
    Ok(count)
}

fn count_installed_in(skills_root: &Path) -> usize {
    SKILL_IDS
        .iter()
        .filter(|id| skills_root.join(id).join("SKILL.md").is_file())
        .count()
}

pub fn project_installed_count(project_dir: &Path) -> (usize, usize) {
    let oc = count_installed_in(&project_dir.join(".opencode").join("skills"));
    let ag = count_installed_in(&project_dir.join(".agents").join("skills"));
    (oc, ag)
}

pub fn global_installed_count() -> (usize, usize) {
    let Some(home) = user_home_dir() else {
        return (0, 0);
    };
    let oc = count_installed_in(&home.join(".config").join("opencode").join("skills"));
    let ag = count_installed_in(&home.join(".agents").join("skills"));
    (oc, ag)
}

pub fn deploy_to_project(
    project_dir: &Path,
    write_agents_md: bool,
    write_spec_md: bool,
) -> Result<String, String> {
    let oc_root = project_dir.join(".opencode").join("skills");
    let ag_root = project_dir.join(".agents").join("skills");
    let n1 = write_skills_into(&oc_root)?;
    let n2 = write_skills_into(&ag_root)?;

    let mut extras = Vec::new();
    if write_agents_md {
        let agents_path = project_dir.join("AGENTS.md");
        let can_write = if !agents_path.exists() {
            true
        } else {
            fs::read_to_string(&agents_path)
                .map(|s| s.contains(AGENTS_MARKER))
                .unwrap_or(false)
        };
        if can_write {
            fs::write(&agents_path, AGENTS_MD_BYTES)
                .map_err(|e| format!("Не удалось записать AGENTS.md: {e}"))?;
            extras.push("AGENTS.md");
        }
    }
    if write_spec_md {
        let spec_path = project_dir.join("AI_ASSET_SPEC.md");
        fs::write(&spec_path, AI_ASSET_SPEC_BYTES)
            .map_err(|e| format!("Не удалось записать AI_ASSET_SPEC.md: {e}"))?;
        extras.push("AI_ASSET_SPEC.md");
    }

    let extra_str = if extras.is_empty() {
        String::new()
    } else {
        format!(" + {}", extras.join(", "))
    };
    Ok(format!(
        "Развёрнуты 3 скилла в .opencode/skills ({n1} ф.) и .agents/skills ({n2} ф.){extra_str} -> {}",
        project_dir.display()
    ))
}

pub fn deploy_global() -> Result<String, String> {
    let home = user_home_dir().ok_or_else(|| "Не найдена домашняя папка пользователя (USERPROFILE)".to_string())?;
    let oc_root = home.join(".config").join("opencode").join("skills");
    let ag_root = home.join(".agents").join("skills");
    let n1 = write_skills_into(&oc_root)?;
    let n2 = write_skills_into(&ag_root)?;
    Ok(format!(
        "Установлены глобально на этот ПК: ~/.config/opencode/skills ({n1} ф.) и ~/.agents/skills ({n2} ф.). OpenCode подхватит их сразу без перезапуска."
    ))
}

pub fn remove_from_project(project_dir: &Path) -> Result<String, String> {
    for root in [
        project_dir.join(".opencode").join("skills"),
        project_dir.join(".agents").join("skills"),
    ] {
        for id in SKILL_IDS {
            let dir = root.join(id);
            if dir.is_dir() {
                fs::remove_dir_all(&dir)
                    .map_err(|e| format!("Не удалось удалить {}: {e}", dir.display()))?;
            }
        }
    }
    let agents_path = project_dir.join("AGENTS.md");
    if agents_path.is_file() {
        if let Ok(txt) = fs::read_to_string(&agents_path) {
            if txt.contains(AGENTS_MARKER) {
                let _ = fs::remove_file(&agents_path);
            }
        }
    }
    Ok(format!("Наши 3 скилла удалены из {}", project_dir.display()))
}

pub fn save_spec_only(target_dir: &Path) -> Result<PathBuf, String> {
    let spec_path = target_dir.join("AI_ASSET_SPEC.md");
    fs::write(&spec_path, AI_ASSET_SPEC_BYTES)
        .map_err(|e| format!("Не удалось записать AI_ASSET_SPEC.md: {e}"))?;
    Ok(spec_path)
}
