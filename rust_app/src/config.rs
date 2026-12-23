use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

pub const ALL_MATERIAL_CLASSES: [&str; 12] = [
    "METAL",
    "SEMI_METAL",
    "GLASS",
    "CARPAINT_COAT",
    "FABRIC",
    "WOOD",
    "FOLIAGE",
    "LEATHER",
    "RUBBER_MATTE",
    "CERAMIC_STONE",
    "EMISSIVE",
    "DIELECTRIC",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BgMode {
    Dark,
    Light,
    White,
    Hdri,
}

impl BgMode {
    pub fn as_env(self) -> &'static str {
        match self {
            BgMode::Dark => "DARK",
            BgMode::Light => "LIGHT",
            BgMode::White => "WHITE",
            BgMode::Hdri => "HDRI",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            BgMode::Dark => "Тёмный",
            BgMode::Light => "Светлый",
            BgMode::White => "Белый",
            BgMode::Hdri => "HDRI",
        }
    }

    pub const ALL: [BgMode; 4] = [BgMode::Dark, BgMode::Light, BgMode::White, BgMode::Hdri];
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ExportScope {
    Auto,
    Scene,
}

impl ExportScope {
    pub fn as_arg(self) -> &'static str {
        match self {
            ExportScope::Auto => "AUTO",
            ExportScope::Scene => "SCENE",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            ExportScope::Auto => "Авто (модель без студии)",
            ExportScope::Scene => "Вся сцена целиком",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub hdri_dir: String,
    pub hdri_file: String,
    pub hdri_mult: f32,
    pub hdri_rot: f32,
    pub exposure_ev: f32,
    pub bg_mode: BgMode,
    pub passes: u32,
    pub width: u32,
    pub height: u32,
    pub scope: ExportScope,
    pub bake_size: u32,
    pub do_render: bool,
    pub keep_subd: bool,
    pub collapse_single: bool,
    pub overwrite: bool,
    pub blender_exe_override: String,
    pub maxbatch_exe_override: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            hdri_dir: r"D:\HDRI".to_string(),
            hdri_file: r"D:\HDRI\monochrome_studio_02_4k.exr".to_string(),
            hdri_mult: 1.4,
            hdri_rot: 0.0,
            exposure_ev: 0.35,
            bg_mode: BgMode::Dark,
            passes: 16,
            width: 1200,
            height: 1200,
            scope: ExportScope::Auto,
            bake_size: 2048,
            do_render: true,
            keep_subd: true,
            collapse_single: true,
            overwrite: true,
            blender_exe_override: String::new(),
            maxbatch_exe_override: String::new(),
        }
    }
}

impl AppConfig {
    pub fn config_path() -> PathBuf {
        let base = std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        base.join("Blend2CoronaV2").join("settings.json")
    }

    pub fn load() -> Self {
        let path = Self::config_path();
        if let Ok(text) = fs::read_to_string(&path) {
            let clean = text.trim_start_matches('\u{feff}');
            if let Ok(cfg) = serde_json::from_str::<AppConfig>(clean) {
                return cfg;
            }
        }
        Self::default()
    }

    pub fn save(&self) {
        let path = Self::config_path();
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(text) = serde_json::to_string_pretty(self) {
            let _ = fs::write(path, text);
        }
    }
}
