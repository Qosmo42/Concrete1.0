use crate::config::AppConfig;
use crate::tools::{extract_embedded_scripts, CREATE_NO_WINDOW};
use serde::Deserialize;
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Mutex};
use std::thread;

#[derive(Debug, Clone)]
pub struct PassportMaterialInfo {
    pub name: String,
    pub class: String,
    pub mode: String,
    pub maps_count: usize,
    pub missing_maps: usize,
    pub description: String,
}

#[derive(Debug, Clone)]
pub struct AssetPassportInfo {
    pub path: PathBuf,
    pub asset: String,
    pub materials: Vec<PassportMaterialInfo>,
}

#[derive(Deserialize)]
struct RawPassport {
    schema: Option<String>,
    version: Option<u32>,
    asset: Option<String>,
    materials: Option<BTreeMap<String, RawPassportMtl>>,
}

#[derive(Deserialize)]
struct RawPassportMtl {
    class: Option<String>,
    mode: Option<String>,
    description: Option<String>,
    maps: Option<BTreeMap<String, String>>,
}

pub fn load_passport_for_blend(blend_file: &Path) -> Option<AssetPassportInfo> {
    let dir = blend_file.parent()?;
    let path = dir.join("asset_materials.json");
    if !path.is_file() {
        return None;
    }
    let text = fs::read_to_string(&path).ok()?;
    let raw: RawPassport = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    if raw.schema.as_deref() != Some("blend-corona-asset-materials") || raw.version != Some(1) {
        return None;
    }
    let mut materials = Vec::new();
    for (name, m) in raw.materials.unwrap_or_default() {
        let maps = m.maps.unwrap_or_default();
        let maps_count = maps.len();
        let missing_maps = maps
            .values()
            .filter(|rel| !dir.join(rel).is_file())
            .count();
        materials.push(PassportMaterialInfo {
            name,
            class: m.class.unwrap_or_else(|| "DIELECTRIC".into()).to_uppercase(),
            mode: m.mode.unwrap_or_else(|| "parametric".into()),
            maps_count,
            missing_maps,
            description: m.description.unwrap_or_default(),
        });
    }
    materials.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Some(AssetPassportInfo {
        path,
        asset: raw.asset.unwrap_or_else(|| {
            blend_file
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default()
        }),
        materials,
    })
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct CoronaMtlRow {
    pub name: String,
    pub class: String,
    pub source: String,
    pub mtl_class: String,
    pub diffuse: String,
    pub reflect: String,
    pub glossiness: String,
    pub fresnel_ior: String,
    pub refract: String,
    pub translucency: String,
    pub self_illum: String,
    pub bump: String,
}

#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct RunResult {
    pub blend_file: PathBuf,
    pub out_dir: PathBuf,
    pub max_file: PathBuf,
    pub preview_file: Option<PathBuf>,
    pub materials_md: PathBuf,
    pub materials_csv: PathBuf,
    pub report_json: PathBuf,
    pub asset: String,
    pub passport: Option<String>,
    pub corona_version: String,
    pub objects_count: usize,
    pub triangles: u64,
    pub lights: usize,
    pub files_count: usize,
    pub max_bounds_error_mm: f64,
    pub render_seconds: Option<f64>,
    pub hdri_used: Option<String>,
    pub materials: Vec<CoronaMtlRow>,
}

#[derive(Debug, Clone)]
pub enum RunnerEvent {
    Log(String),
    Phase {
        file_index: usize,
        file_total: usize,
        file_name: String,
        step: String,
        progress: f32,
    },
    FileDone(RunResult),
    FileError {
        file_name: String,
        error: String,
    },
    Finished {
        ok: usize,
        failed: usize,
        cancelled: bool,
    },
}

#[derive(Clone)]
pub struct CancelHandle {
    cancelled: Arc<AtomicBool>,
    active_pid: Arc<Mutex<Option<u32>>>,
}

impl CancelHandle {
    pub fn new() -> Self {
        Self {
            cancelled: Arc::new(AtomicBool::new(false)),
            active_pid: Arc::new(Mutex::new(None)),
        }
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }

    pub fn set_pid(&self, pid: Option<u32>) {
        if let Ok(mut guard) = self.active_pid.lock() {
            *guard = pid;
        }
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        if let Ok(guard) = self.active_pid.lock() {
            if let Some(pid) = *guard {
                let _ = Command::new("taskkill")
                    .args(["/PID", &pid.to_string(), "/T", "/F"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .status();
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
pub fn spawn_batch(
    files: Vec<PathBuf>,
    cfg: AppConfig,
    class_overrides: HashMap<String, String>,
    blender_exe: PathBuf,
    maxbatch_exe: PathBuf,
    tx: Sender<RunnerEvent>,
    cancel: CancelHandle,
    repaint: Arc<dyn Fn() + Send + Sync>,
) {
    thread::spawn(move || {
        let send = |ev: RunnerEvent| {
            let _ = tx.send(ev);
            repaint();
        };

        let scripts = match extract_embedded_scripts() {
            Ok(s) => s,
            Err(e) => {
                send(RunnerEvent::Log(format!("[ОШИБКА] {e}")));
                send(RunnerEvent::Finished {
                    ok: 0,
                    failed: files.len(),
                    cancelled: false,
                });
                return;
            }
        };

        let total = files.len();
        let mut ok = 0usize;
        let mut failed = 0usize;

        for (idx, blend_file) in files.iter().enumerate() {
            if cancel.is_cancelled() {
                break;
            }
            let file_name = blend_file
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| blend_file.display().to_string());

            match run_single(
                idx,
                total,
                &file_name,
                blend_file,
                &cfg,
                &class_overrides,
                &blender_exe,
                &maxbatch_exe,
                &scripts.blender_export,
                &scripts.max_import,
                &cancel,
                &send,
            ) {
                Ok(res) => {
                    ok += 1;
                    send(RunnerEvent::FileDone(res));
                }
                Err(err) => {
                    if cancel.is_cancelled() {
                        send(RunnerEvent::Log("[ОТМЕНЕНО] Процесс остановлен пользователем.".into()));
                        break;
                    }
                    failed += 1;
                    send(RunnerEvent::Log(format!("[ОШИБКА] {file_name}: {err}")));
                    send(RunnerEvent::FileError {
                        file_name,
                        error: err,
                    });
                }
            }
        }

        send(RunnerEvent::Finished {
            ok,
            failed,
            cancelled: cancel.is_cancelled(),
        });
    });
}

#[allow(clippy::too_many_arguments)]
fn run_single<F>(
    idx: usize,
    total: usize,
    file_name: &str,
    blend_file: &Path,
    cfg: &AppConfig,
    class_overrides: &HashMap<String, String>,
    blender_exe: &Path,
    maxbatch_exe: &Path,
    blender_export_py: &Path,
    max_import_py: &Path,
    cancel: &CancelHandle,
    send: &F,
) -> Result<RunResult, String>
where
    F: Fn(RunnerEvent),
{
    let blend_dir = blend_file
        .parent()
        .ok_or_else(|| "Не удалось определить папку файла .blend".to_string())?;
    let blend_stem = blend_file
        .file_stem()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "Некорректное имя файла .blend".to_string())?;

    let out_dir = blend_dir.join(format!("{blend_stem}_Corona"));
    let manifest = out_dir.join("materials.json");
    let max_file = out_dir.join(format!("{blend_stem}_CoronaLegacy.max"));
    let preview_file = out_dir.join(format!("{blend_stem}_preview.png"));
    let report_json = out_dir.join("import_report.json");
    let max_log = out_dir.join("max_listener.log");

    let base_p = idx as f32 / total.max(1) as f32;
    let slice = 1.0 / total.max(1) as f32;

    send(RunnerEvent::Log(format!(
        "=== [{}/{}] {} ===",
        idx + 1,
        total,
        blend_file.display()
    )));
    send(RunnerEvent::Phase {
        file_index: idx + 1,
        file_total: total,
        file_name: file_name.to_string(),
        step: "Шаг 1/2: Экспорт из Blender v2 (геометрия + паспорт/текстуры + таблицы)...".into(),
        progress: base_p + slice * 0.12,
    });

    let mut bcmd = Command::new(blender_exe);
    bcmd.arg("-b")
        .arg(blend_file)
        .arg("--python")
        .arg(blender_export_py)
        .arg("--")
        .arg("--out")
        .arg(&out_dir)
        .arg("--scope")
        .arg(cfg.scope.as_arg())
        .arg("--bake-size")
        .arg(cfg.bake_size.to_string());
    if !cfg.keep_subd {
        bcmd.arg("--bake-subd");
    }
    if cfg.overwrite {
        bcmd.arg("--overwrite");
    }
    bcmd.creation_flags(CREATE_NO_WINDOW);

    run_streaming_command(bcmd, "Blender", cancel, send)?;

    if !manifest.is_file() {
        return Err(format!("После экспорта не найден {}", manifest.display()));
    }
    if cancel.is_cancelled() {
        return Err("Отменено".into());
    }

    let step2_label = if cfg.do_render {
        format!(
            "Шаг 2/2: 3ds Max v2 (CoronaLegacyMtl / Layered + рендер {}x{}, {} пассов)...",
            cfg.width, cfg.height, cfg.passes
        )
    } else {
        "Шаг 2/2: 3ds Max v2 (настройка материалов Corona и сохранение .max)...".into()
    };
    send(RunnerEvent::Phase {
        file_index: idx + 1,
        file_total: total,
        file_name: file_name.to_string(),
        step: step2_label,
        progress: base_p + slice * 0.40,
    });

    let overrides_json = if class_overrides.is_empty() {
        String::new()
    } else {
        serde_json::to_string(class_overrides).unwrap_or_default()
    };

    let mut mcmd = Command::new(maxbatch_exe);
    mcmd.arg(max_import_py)
        .arg("-v")
        .arg("2")
        .arg("-listenerlog")
        .arg(&max_log)
        .env("BCB_MANIFEST", &manifest)
        .env("BCB_SAVE_AS", &max_file)
        .env("BCB_PREVIEW", &preview_file)
        .env("BCB_REPORT", &report_json)
        .env("BCB_HDRI", &cfg.hdri_file)
        .env("BCB_HDRI_MULT", format!("{:.3}", cfg.hdri_mult))
        .env("BCB_HDRI_ROT", format!("{:.1}", cfg.hdri_rot))
        .env("BCB_EXPOSURE", format!("{:.3}", cfg.exposure_ev))
        .env("BCB_BG_MODE", cfg.bg_mode.as_env())
        .env("BCB_PASSES", cfg.passes.to_string())
        .env("BCB_WIDTH", cfg.width.to_string())
        .env("BCB_HEIGHT", cfg.height.to_string())
        .env("BCB_OVERWRITE", if cfg.overwrite { "1" } else { "0" })
        .env("BCB_NO_RENDER", if cfg.do_render { "0" } else { "1" })
        .env("BCB_COLLAPSE_SINGLE", if cfg.collapse_single { "1" } else { "0" })
        .env("BCB_CLASS_OVERRIDES", &overrides_json)
        .creation_flags(CREATE_NO_WINDOW);

    run_streaming_command(mcmd, "3ds Max", cancel, send)?;

    if max_log.is_file() {
        if let Ok(log_txt) = fs::read_to_string(&max_log) {
            for line in log_txt.lines() {
                let t = line.trim();
                if t.starts_with("RENDER")
                    || t.starts_with("SUMMARY")
                    || t.starts_with("MAX_SCENE")
                    || t.starts_with("PREVIEW")
                    || t.starts_with("REVIEW")
                    || t.contains("Exception")
                    || t.contains("Error")
                {
                    send(RunnerEvent::Log(format!("[Max] {t}")));
                }
            }
        }
    }

    if !max_file.is_file() {
        return Err(format!("Файл сцены .max не создан: {}", max_file.display()));
    }

    send(RunnerEvent::Phase {
        file_index: idx + 1,
        file_total: total,
        file_name: file_name.to_string(),
        step: "Готово!".into(),
        progress: base_p + slice,
    });

    load_existing_result(blend_file, &out_dir)
        .ok_or_else(|| "Сцена создана, но не удалось прочитать import_report.json".to_string())
}

fn run_streaming_command<F>(
    mut cmd: Command,
    tag: &str,
    cancel: &CancelHandle,
    send: &F,
) -> Result<(), String>
where
    F: Fn(RunnerEvent),
{
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Не удалось запустить {tag}: {e}"))?;
    let pid = child.id();
    cancel.set_pid(Some(pid));

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let t_out = thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut s) = stdout {
            let _ = s.read_to_end(&mut buf);
        }
        buf
    });
    let t_err = thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut s) = stderr {
            let _ = s.read_to_end(&mut buf);
        }
        buf
    });

    let status = child
        .wait()
        .map_err(|e| format!("Ошибка ожидания {tag}: {e}"))?;
    cancel.set_pid(None);

    let out_bytes = t_out.join().unwrap_or_default();
    let err_bytes = t_err.join().unwrap_or_default();

    for line in decode_process_bytes(&out_bytes).lines() {
        let l = line.trim();
        if !l.is_empty() && !l.starts_with("BlenderMCP addon") {
            send(RunnerEvent::Log(format!("[{tag}] {l}")));
        }
    }
    for line in decode_process_bytes(&err_bytes).lines() {
        let l = line.trim();
        if !l.is_empty() {
            send(RunnerEvent::Log(format!("[{tag}!] {l}")));
        }
    }

    if cancel.is_cancelled() {
        return Err("Отменено".into());
    }
    if !status.success() {
        return Err(format!("{tag} завершился с кодом {}", status.code().unwrap_or(-1)));
    }
    Ok(())
}

fn decode_process_bytes(bytes: &[u8]) -> String {
    if bytes.is_empty() {
        return String::new();
    }
    let slice = if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
        &bytes[2..]
    } else {
        bytes
    };
    let sample_len = slice.len().min(200);
    let zero_odd = slice[..sample_len]
        .iter()
        .skip(1)
        .step_by(2)
        .filter(|&&b| b == 0)
        .count();
    let is_utf16le = (bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE)
        || (sample_len >= 8 && zero_odd * 3 >= sample_len / 2);

    if is_utf16le {
        let u16s: Vec<u16> = slice
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        String::from_utf16_lossy(&u16s)
    } else {
        String::from_utf8_lossy(bytes).into_owned()
    }
}

#[derive(Deserialize)]
struct RawReport {
    asset: String,
    passport: Option<String>,
    corona: Option<String>,
    objects: Option<Vec<serde_json::Value>>,
    triangles: Option<u64>,
    lights: Option<usize>,
    files: Option<usize>,
    max_bounds_error_mm: Option<f64>,
    render_seconds: Option<f64>,
    hdri: Option<String>,
    max_file: Option<String>,
    preview: Option<String>,
    corona_materials: Option<BTreeMap<String, RawMtl>>,
}

#[derive(Deserialize)]
struct RawMtl {
    name: String,
    class: Option<String>,
    source: Option<String>,
    mtl_class: Option<String>,
    #[serde(rename = "levelDiffuse")]
    level_diffuse: Option<serde_json::Value>,
    diffuse: Option<String>,
    #[serde(rename = "levelReflect")]
    level_reflect: Option<serde_json::Value>,
    reflect: Option<String>,
    #[serde(rename = "reflectGlossiness")]
    reflect_glossiness: Option<serde_json::Value>,
    #[serde(rename = "fresnelIor")]
    fresnel_ior: Option<serde_json::Value>,
    #[serde(rename = "levelRefract")]
    level_refract: Option<serde_json::Value>,
    ior: Option<serde_json::Value>,
    #[serde(rename = "levelTranslucency")]
    level_translucency: Option<serde_json::Value>,
    #[serde(rename = "levelSelfIllum")]
    level_self_illum: Option<serde_json::Value>,
    bump: Option<String>,
}

fn fmt_json_val(v: &Option<serde_json::Value>) -> String {
    match v {
        None => "0".into(),
        Some(serde_json::Value::String(s)) => s.clone(),
        Some(serde_json::Value::Number(n)) => {
            if let Some(f) = n.as_f64() {
                if (f - f.round()).abs() < 1e-4 {
                    format!("{:.1}", f)
                } else {
                    format!("{:.3}", f)
                        .trim_end_matches('0')
                        .trim_end_matches('.')
                        .to_string()
                }
            } else {
                n.to_string()
            }
        }
        Some(other) => other.to_string(),
    }
}

pub fn load_existing_for_blend(blend_file: &Path) -> Option<RunResult> {
    let dir = blend_file.parent()?;
    let stem = blend_file.file_stem()?.to_str()?;
    let out_dir = dir.join(format!("{stem}_Corona"));
    if out_dir.is_dir() {
        load_existing_result(blend_file, &out_dir)
    } else {
        None
    }
}

pub fn load_existing_result(blend_file: &Path, out_dir: &Path) -> Option<RunResult> {
    let report_json = out_dir.join("import_report.json");
    let text = fs::read_to_string(&report_json).ok()?;
    let raw: RawReport = serde_json::from_str(&text).ok()?;

    let stem = blend_file.file_stem()?.to_str()?;
    let max_file = raw
        .max_file
        .map(PathBuf::from)
        .unwrap_or_else(|| out_dir.join(format!("{stem}_CoronaLegacy.max")));
    let preview_cand = raw
        .preview
        .map(PathBuf::from)
        .unwrap_or_else(|| out_dir.join(format!("{stem}_preview.png")));
    let preview_file = if preview_cand.is_file() {
        Some(preview_cand)
    } else {
        None
    };

    let mut materials: Vec<CoronaMtlRow> = raw
        .corona_materials
        .unwrap_or_default()
        .into_values()
        .map(|m| CoronaMtlRow {
            name: m.name,
            class: m.class.unwrap_or_else(|| "DIELECTRIC".into()),
            source: m.source.unwrap_or_else(|| "AUTO".into()),
            mtl_class: m.mtl_class.unwrap_or_else(|| "CoronaLegacyMtl".into()),
            diffuse: format!("{} / {}", fmt_json_val(&m.level_diffuse), m.diffuse.unwrap_or_else(|| "—".into())),
            reflect: format!("{} / {}", fmt_json_val(&m.level_reflect), m.reflect.unwrap_or_else(|| "—".into())),
            glossiness: fmt_json_val(&m.reflect_glossiness),
            fresnel_ior: fmt_json_val(&m.fresnel_ior),
            refract: format!("{} / {}", fmt_json_val(&m.level_refract), fmt_json_val(&m.ior)),
            translucency: fmt_json_val(&m.level_translucency),
            self_illum: fmt_json_val(&m.level_self_illum),
            bump: m.bump.unwrap_or_else(|| "—".into()),
        })
        .collect();
    materials.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    Some(RunResult {
        blend_file: blend_file.to_path_buf(),
        out_dir: out_dir.to_path_buf(),
        max_file,
        preview_file,
        materials_md: out_dir.join("materials.md"),
        materials_csv: out_dir.join("materials_table.csv"),
        report_json,
        asset: raw.asset,
        passport: raw.passport,
        corona_version: raw.corona.unwrap_or_else(|| "Corona".into()),
        objects_count: raw.objects.map(|v| v.len()).unwrap_or(0),
        triangles: raw.triangles.unwrap_or(0),
        lights: raw.lights.unwrap_or(0),
        files_count: raw.files.unwrap_or(0),
        max_bounds_error_mm: raw.max_bounds_error_mm.unwrap_or(0.0),
        render_seconds: raw.render_seconds,
        hdri_used: raw.hdri,
        materials,
    })
}
