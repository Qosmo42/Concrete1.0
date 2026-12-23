#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod config;
mod runner;
mod shell_menu;
mod skills_bundle;
mod tools;

use crate::config::{AppConfig, BgMode, ExportScope, ALL_MATERIAL_CLASSES};
use crate::runner::{
    load_existing_for_blend, load_passport_for_blend, spawn_batch, AssetPassportInfo, CancelHandle,
    RunResult, RunnerEvent,
};
use crate::shell_menu::MenuStatus;
use eframe::egui;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver};
use std::sync::Arc;
use std::time::{Duration, Instant};

const APP_ICON_PNG: &[u8] = include_bytes!("../assets/icon.png");

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RightTab {
    Preview,
    Materials,
    Log,
}

#[derive(Debug, Clone)]
struct BlendEntry {
    path: PathBuf,
    selected: bool,
}

struct App {
    cfg: AppConfig,
    blender_exe: Option<PathBuf>,
    maxbatch_exe: Option<PathBuf>,
    hdri_list: Vec<PathBuf>,
    menu_status: MenuStatus,
    menu_feedback: Option<String>,
    show_skills_dialog: bool,
    skills_target_dir: PathBuf,
    skills_write_agents_md: bool,
    skills_write_spec_md: bool,
    skills_feedback: Option<String>,

    entries: Vec<BlendEntry>,
    active_folder: Option<PathBuf>,
    passport_info: Option<AssetPassportInfo>,
    class_overrides: HashMap<String, String>,
    auto_start_pending: bool,

    running: bool,
    cancel_handle: Option<CancelHandle>,
    rx: Option<Receiver<RunnerEvent>>,
    started_at: Option<Instant>,
    status_text: String,
    progress: f32,
    logs: Vec<String>,

    tab: RightTab,
    last_result: Option<RunResult>,
    preview_tex: Option<egui::TextureHandle>,
    preview_size: [f32; 2],
}

impl App {
    fn new(cc: &eframe::CreationContext<'_>, initial_args: Vec<String>, auto_start: bool) -> Self {
        install_windows_fonts(&cc.egui_ctx);
        apply_studio_theme(&cc.egui_ctx);

        let mut cfg = AppConfig::load();
        let blender_exe = tools::find_blender(&cfg.blender_exe_override);
        let maxbatch_exe = tools::find_maxbatch(&cfg.maxbatch_exe_override);
        let hdri_list = tools::scan_hdris(&cfg.hdri_dir);

        if !Path::new(&cfg.hdri_file).is_file() {
            if let Some(best) = hdri_list.iter().find(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|s| {
                        s.eq_ignore_ascii_case("monochrome_studio_02_4k.exr")
                            || s.eq_ignore_ascii_case("studio_kontrast_04_4k.exr")
                            || s.eq_ignore_ascii_case("brown_photostudio_02_4k.exr")
                    })
                    .unwrap_or(false)
            }) {
                cfg.hdri_file = best.display().to_string();
            } else if let Some(first) = hdri_list.first() {
                cfg.hdri_file = first.display().to_string();
            }
        }

        let menu_status = shell_menu::check_status();

        let initial_skills_dir = std::env::current_dir()
            .or_else(|_| {
                std::env::current_exe()
                    .map(|p| p.parent().unwrap_or(Path::new(".")).to_path_buf())
            })
            .unwrap_or_else(|_| PathBuf::from("."));

        let mut app = Self {
            cfg,
            blender_exe,
            maxbatch_exe,
            hdri_list,
            menu_status,
            menu_feedback: None,
            show_skills_dialog: false,
            skills_target_dir: initial_skills_dir,
            skills_write_agents_md: true,
            skills_write_spec_md: true,
            skills_feedback: None,
            entries: Vec::new(),
            active_folder: None,
            passport_info: None,
            class_overrides: HashMap::new(),
            auto_start_pending: auto_start,
            running: false,
            cancel_handle: None,
            rx: None,
            started_at: None,
            status_text: "Готов к работе (v2: поддержка asset_materials.json + 12 классов Corona).".into(),
            progress: 0.0,
            logs: Vec::new(),
            tab: RightTab::Preview,
            last_result: None,
            preview_tex: None,
            preview_size: [1.0, 1.0],
        };

        if !initial_args.is_empty() {
            for arg in initial_args {
                app.ingest_path(Path::new(&arg), false);
            }
        } else if let Ok(cwd) = std::env::current_dir() {
            let blends = tools::scan_blends_in_dir(&cwd);
            if !blends.is_empty() {
                app.active_folder = Some(cwd);
                for b in blends {
                    app.add_blend(b, true);
                }
            }
        }

        if let Some(first) = app.entries.iter().find(|e| e.selected).cloned() {
            app.inspect_blend_context(&cc.egui_ctx, &first.path);
        }
        if let Some(ref f) = app.active_folder {
            app.skills_target_dir = f.clone();
        }

        app
    }

    fn inspect_blend_context(&mut self, ctx: &egui::Context, blend_path: &Path) {
        self.passport_info = load_passport_for_blend(blend_path);
        self.class_overrides.clear();
        if let Some(existing) = load_existing_for_blend(blend_path) {
            self.status_text = format!("Загружен последний результат для {}", existing.asset);
            self.load_result(ctx, existing);
        } else if let Some(ref pp) = self.passport_info {
            self.status_text = format!(
                "Найден паспорт asset_materials.json ({} материалов) — проверьте классы или нажмите «Старт».",
                pp.materials.len()
            );
            self.tab = RightTab::Materials;
        }
    }

    fn ingest_path(&mut self, path: &Path, clear_existing: bool) {
        if clear_existing {
            self.entries.clear();
        }
        if path.is_file() {
            if path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("blend"))
                .unwrap_or(false)
            {
                if let Some(p) = path.parent() {
                    self.active_folder = Some(p.to_path_buf());
                    self.skills_target_dir = p.to_path_buf();
                }
                self.add_blend(path.to_path_buf(), true);
            }
        } else if path.is_dir() {
            self.active_folder = Some(path.to_path_buf());
            self.skills_target_dir = path.to_path_buf();
            for b in tools::scan_blends_in_dir(path) {
                self.add_blend(b, true);
            }
        }
    }

    fn add_blend(&mut self, path: PathBuf, selected: bool) {
        let key = path.to_string_lossy().to_ascii_lowercase();
        if let Some(existing) = self
            .entries
            .iter_mut()
            .find(|e| e.path.to_string_lossy().to_ascii_lowercase() == key)
        {
            existing.selected = true;
            return;
        }
        self.entries.push(BlendEntry { path, selected });
    }

    fn load_result(&mut self, ctx: &egui::Context, res: RunResult) {
        if let Some(ref preview_path) = res.preview_file {
            if let Ok(bytes) = std::fs::read(preview_path) {
                if let Ok(img) = image::load_from_memory(&bytes) {
                    let rgba = img.to_rgba8();
                    let size = [rgba.width() as usize, rgba.height() as usize];
                    let color_img = egui::ColorImage::from_rgba_unmultiplied(size, rgba.as_raw());
                    let tex = ctx.load_texture(
                        format!("preview_v2_{}", preview_path.display()),
                        color_img,
                        egui::TextureOptions::LINEAR,
                    );
                    self.preview_size = [size[0] as f32, size[1] as f32];
                    self.preview_tex = Some(tex);
                }
            }
        }
        self.last_result = Some(res);
    }

    fn start_conversion(&mut self, ctx: &egui::Context) {
        if self.running {
            return;
        }
        let selected: Vec<PathBuf> = self
            .entries
            .iter()
            .filter(|e| e.selected)
            .map(|e| e.path.clone())
            .collect();
        if selected.is_empty() {
            self.status_text = "Выберите хотя бы один файл .blend.".into();
            return;
        }
        let Some(blender) = self.blender_exe.clone() else {
            self.status_text = "Blender не найден! Укажите путь к blender.exe.".into();
            return;
        };
        let Some(maxbatch) = self.maxbatch_exe.clone() else {
            self.status_text = "3dsmaxbatch.exe не найден! Проверьте установку 3ds Max.".into();
            return;
        };

        self.cfg.save();
        self.logs.clear();
        self.running = true;
        self.progress = 0.04;
        self.started_at = Some(Instant::now());
        self.status_text = format!("Запуск обработки v2 ({} файл.)...", selected.len());

        let (tx, rx) = mpsc::channel();
        let cancel = CancelHandle::new();
        self.rx = Some(rx);
        self.cancel_handle = Some(cancel.clone());

        let ctx_clone = ctx.clone();
        let repaint = Arc::new(move || ctx_clone.request_repaint());

        spawn_batch(
            selected,
            self.cfg.clone(),
            self.class_overrides.clone(),
            blender,
            maxbatch,
            tx,
            cancel,
            repaint,
        );
    }

    fn poll_runner(&mut self, ctx: &egui::Context) {
        let mut events = Vec::new();
        if let Some(rx) = &self.rx {
            while let Ok(ev) = rx.try_recv() {
                events.push(ev);
            }
        }
        for ev in events {
            match ev {
                RunnerEvent::Log(line) => {
                    self.logs.push(line);
                    if self.logs.len() > 2000 {
                        let excess = self.logs.len() - 2000;
                        self.logs.drain(0..excess);
                    }
                }
                RunnerEvent::Phase {
                    file_index,
                    file_total,
                    file_name,
                    step,
                    progress,
                } => {
                    self.progress = progress;
                    self.status_text = if file_total > 1 {
                        format!("[{file_index}/{file_total}] {file_name} — {step}")
                    } else {
                        format!("{file_name} — {step}")
                    };
                }
                RunnerEvent::FileDone(res) => {
                    self.load_result(ctx, res);
                    self.tab = RightTab::Preview;
                }
                RunnerEvent::FileError { file_name, error } => {
                    self.status_text = format!("Ошибка ({file_name}): {error}");
                    self.tab = RightTab::Log;
                }
                RunnerEvent::Finished {
                    ok,
                    failed,
                    cancelled,
                } => {
                    self.running = false;
                    self.cancel_handle = None;
                    self.rx = None;
                    let elapsed = self
                        .started_at
                        .map(|t| format_duration(t.elapsed()))
                        .unwrap_or_default();
                    if cancelled {
                        self.status_text = format!("Остановлено пользователем ({elapsed}).");
                    } else if failed == 0 {
                        self.progress = 1.0;
                        self.status_text = format!(
                            "Готово! Успешно обработано: {ok} ({elapsed}). Сцена .max и рендер сохранены."
                        );
                    } else {
                        self.status_text = format!(
                            "Завершено с ошибками: успешно {ok}, ошибок {failed} ({elapsed})."
                        );
                    }
                }
            }
        }
    }

    fn ui_top_bar(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            ui.label(
                egui::RichText::new("Blend → 3ds Max v2")
                    .strong()
                    .size(17.0)
                    .color(egui::Color32::from_rgb(245, 198, 110)),
            );
            ui.label(
                egui::RichText::new("CoronaLegacyMtl + Layered + Passport")
                    .size(12.5)
                    .color(egui::Color32::from_rgb(165, 175, 190)),
            );
            ui.separator();

            match &self.blender_exe {
                Some(p) => {
                    ui.colored_label(
                        egui::Color32::from_rgb(125, 215, 140),
                        format!("● {}", tools::short_tool_name(p)),
                    );
                }
                None => {
                    ui.colored_label(egui::Color32::from_rgb(240, 100, 100), "● Blender не найден");
                }
            }
            match &self.maxbatch_exe {
                Some(p) => {
                    ui.colored_label(
                        egui::Color32::from_rgb(125, 215, 140),
                        format!("● {}", tools::short_tool_name(p)),
                    );
                }
                None => {
                    ui.colored_label(egui::Color32::from_rgb(240, 100, 100), "● 3ds Max не найден");
                }
            }

            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                let (btn_text, btn_color, is_installed) = match &self.menu_status {
                    MenuStatus::InstalledCurrent => {
                        ("Меню ПКМ v2: Вкл ✓", egui::Color32::from_rgb(45, 95, 62), true)
                    }
                    MenuStatus::InstalledOtherPath(_) => (
                        "Обновить ПКМ v2",
                        egui::Color32::from_rgb(125, 90, 35),
                        false,
                    ),
                    MenuStatus::NotInstalled => (
                        "+ Меню ПКМ v2",
                        egui::Color32::from_rgb(55, 65, 82),
                        false,
                    ),
                };

                let resp = ui
                    .add(egui::Button::new(btn_text).fill(btn_color))
                    .on_hover_text(
                        "Добавляет отдельный пункт «Конвертировать в 3ds Max (Corona Legacy v2)» в меню ПКМ Windows (не затирает v1).",
                    );
                if resp.clicked() {
                    let res = if is_installed {
                        shell_menu::uninstall_menu()
                    } else {
                        shell_menu::install_menu()
                    };
                    match res {
                        Ok(()) => {
                            self.menu_status = shell_menu::check_status();
                            self.menu_feedback = Some(if is_installed {
                                "Пункт ПКМ v2 удалён.".into()
                            } else {
                                "Пункт ПКМ v2 добавлен!".into()
                            });
                        }
                        Err(e) => self.menu_feedback = Some(format!("Ошибка: {e}")),
                    }
                }

                let skills_btn = egui::Button::new(
                    egui::RichText::new("ИИ-скиллы")
                        .strong()
                        .color(egui::Color32::from_rgb(235, 245, 255)),
                )
                .fill(egui::Color32::from_rgb(46, 82, 118));
                if ui
                    .add(skills_btn)
                    .on_hover_text(
                        "Развернуть вшитые 3D-скиллы (SubD, PBR-паспорт, моделирование) в папку проекта или глобально на новом ПК.",
                    )
                    .clicked()
                {
                    if let Some(ref f) = self.active_folder {
                        self.skills_target_dir = f.clone();
                    }
                    self.skills_feedback = None;
                    self.show_skills_dialog = !self.show_skills_dialog;
                }

                if let Some(msg) = &self.menu_feedback {
                    ui.label(
                        egui::RichText::new(msg)
                            .small()
                            .color(egui::Color32::from_rgb(220, 195, 130)),
                    );
                }
            });
        });
    }

    fn ui_left_panel(&mut self, ui: &mut egui::Ui, ctx: &egui::Context) {
        egui::ScrollArea::vertical()
            .id_salt("left_scroll_v2")
            .show(ui, |ui| {
                // --- 1. Blend files & Passport badge ---
                egui::Frame::group(ui.style())
                    .inner_margin(10.0)
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.label(egui::RichText::new("Модели Blender (.blend)").strong());
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                if ui.add_enabled(!self.running, egui::Button::new("Очистить")).clicked() {
                                    self.entries.clear();
                                    self.active_folder = None;
                                    self.passport_info = None;
                                    self.class_overrides.clear();
                                }
                                if ui.add_enabled(!self.running, egui::Button::new("Папка...")).clicked() {
                                    if let Some(dir) = rfd::FileDialog::new().pick_folder() {
                                        self.ingest_path(&dir, true);
                                        if let Some(first) = self.entries.first().cloned() {
                                            self.inspect_blend_context(ctx, &first.path);
                                        }
                                    }
                                }
                                if ui.add_enabled(!self.running, egui::Button::new("+ Файл")).clicked() {
                                    if let Some(files) = rfd::FileDialog::new()
                                        .add_filter("Blender", &["blend"])
                                        .pick_files()
                                    {
                                        let first = files.first().cloned();
                                        for f in files {
                                            self.ingest_path(&f, false);
                                        }
                                        if let Some(f) = first {
                                            self.inspect_blend_context(ctx, &f);
                                        }
                                    }
                                }
                            });
                        });

                        // Passport badge
                        ui.add_space(4.0);
                        if let Some(ref pp) = self.passport_info {
                            let missing: usize = pp.materials.iter().map(|m| m.missing_maps).sum();
                            let (bg, fg, txt) = if missing == 0 {
                                (
                                    egui::Color32::from_rgb(32, 74, 48),
                                    egui::Color32::from_rgb(175, 245, 195),
                                    format!("✓ Паспорт asset_materials.json ({} мат.)", pp.materials.len()),
                                )
                            } else {
                                (
                                    egui::Color32::from_rgb(120, 62, 32),
                                    egui::Color32::from_rgb(255, 220, 175),
                                    format!("! Паспорт найден, но не хватает {missing} текстур(ы)"),
                                )
                            };
                            egui::Frame::NONE
                                .fill(bg)
                                .corner_radius(4.0)
                                .inner_margin(egui::Margin::symmetric(8, 4))
                                .show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        ui.label(egui::RichText::new(txt).small().strong().color(fg));
                                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                            if ui.small_button("Открыть JSON").clicked() {
                                                tools::open_with_default_app(&pp.path);
                                            }
                                        });
                                    });
                                });
                        } else if !self.entries.is_empty() {
                            ui.label(
                                egui::RichText::new("Режим: авто-разбор .blend (без asset_materials.json)")
                                    .small()
                                    .color(egui::Color32::from_rgb(155, 165, 180)),
                            );
                        }

                        if let Some(folder) = &self.active_folder {
                            ui.label(
                                egui::RichText::new(folder.display().to_string())
                                    .small()
                                    .color(egui::Color32::from_rgb(138, 145, 158)),
                            );
                        }

                        ui.add_space(4.0);
                        if self.entries.is_empty() {
                            ui.label(
                                egui::RichText::new(
                                    "Перетащите .blend файл (или папку с asset_materials.json)\nпрямо в окно, либо нажмите «+ Файл» / «Папка...».",
                                )
                                .small()
                                .color(egui::Color32::from_rgb(155, 162, 175)),
                            );
                        } else {
                            let mut clicked_path: Option<PathBuf> = None;
                            egui::ScrollArea::vertical()
                                .id_salt("blend_list_v2")
                                .max_height(115.0)
                                .show(ui, |ui| {
                                    for entry in &mut self.entries {
                                        ui.horizontal(|ui| {
                                            ui.add_enabled(
                                                !self.running,
                                                egui::Checkbox::new(&mut entry.selected, ""),
                                            );
                                            let name = entry
                                                .path
                                                .file_name()
                                                .map(|n| n.to_string_lossy().to_string())
                                                .unwrap_or_else(|| entry.path.display().to_string());
                                            if ui
                                                .selectable_label(false, name)
                                                .on_hover_text(entry.path.display().to_string())
                                                .clicked()
                                            {
                                                clicked_path = Some(entry.path.clone());
                                            }
                                        });
                                    }
                                });
                            if let Some(p) = clicked_path {
                                self.inspect_blend_context(ctx, &p);
                            }
                        }
                    });

                ui.add_space(8.0);

                // --- 2. HDRI & Lighting ---
                egui::Frame::group(ui.style())
                    .inner_margin(10.0)
                    .show(ui, |ui| {
                        ui.label(egui::RichText::new("Освещение (HDRI) и фон").strong());
                        ui.add_space(4.0);

                        let cur_name = Path::new(&self.cfg.hdri_file)
                            .file_name()
                            .map(|n| n.to_string_lossy().to_string())
                            .unwrap_or_else(|| "Не выбрана".into());

                        ui.horizontal(|ui| {
                            egui::ComboBox::from_id_salt("hdri_combo_v2")
                                .selected_text(&cur_name)
                                .width(250.0)
                                .show_ui(ui, |ui| {
                                    for h in &self.hdri_list {
                                        let h_str = h.display().to_string();
                                        let label = h
                                            .file_name()
                                            .map(|n| n.to_string_lossy().to_string())
                                            .unwrap_or_else(|| h_str.clone());
                                        if ui.selectable_label(self.cfg.hdri_file == h_str, label).clicked() {
                                            self.cfg.hdri_file = h_str;
                                            self.cfg.save();
                                        }
                                    }
                                });
                            if ui
                                .add_enabled(!self.running, egui::Button::new("..."))
                                .on_hover_text("Выбрать другой файл HDRI (.exr / .hdr)")
                                .clicked()
                            {
                                if let Some(f) = rfd::FileDialog::new()
                                    .set_directory(&self.cfg.hdri_dir)
                                    .add_filter("HDRI", &["exr", "hdr"])
                                    .pick_file()
                                {
                                    if let Some(dir) = f.parent() {
                                        self.cfg.hdri_dir = dir.display().to_string();
                                        self.hdri_list = tools::scan_hdris(&self.cfg.hdri_dir);
                                    }
                                    self.cfg.hdri_file = f.display().to_string();
                                    self.cfg.save();
                                }
                            }
                        });

                        ui.add_space(6.0);
                        ui.horizontal(|ui| {
                            ui.label("Фон:");
                            for mode in BgMode::ALL {
                                if ui
                                    .add_enabled(
                                        !self.running,
                                        egui::SelectableLabel::new(self.cfg.bg_mode == mode, mode.label()),
                                    )
                                    .clicked()
                                {
                                    self.cfg.bg_mode = mode;
                                    self.cfg.save();
                                }
                            }
                        });

                        ui.add_space(6.0);
                        egui::Grid::new("hdri_grid_v2")
                            .num_columns(2)
                            .spacing([10.0, 6.0])
                            .show(ui, |ui| {
                                ui.label("Яркость HDRI:");
                                if ui
                                    .add_enabled(
                                        !self.running,
                                        egui::Slider::new(&mut self.cfg.hdri_mult, 0.2..=4.0).fixed_decimals(2),
                                    )
                                    .changed()
                                {
                                    self.cfg.save();
                                }
                                ui.end_row();

                                ui.label("Экспозиция (EV):");
                                if ui
                                    .add_enabled(
                                        !self.running,
                                        egui::Slider::new(&mut self.cfg.exposure_ev, -2.0..=2.0).fixed_decimals(2),
                                    )
                                    .changed()
                                {
                                    self.cfg.save();
                                }
                                ui.end_row();

                                ui.label("Поворот HDRI (°):");
                                if ui
                                    .add_enabled(
                                        !self.running,
                                        egui::Slider::new(&mut self.cfg.hdri_rot, 0.0..=360.0).fixed_decimals(0),
                                    )
                                    .changed()
                                {
                                    self.cfg.save();
                                }
                                ui.end_row();
                            });
                    });

                ui.add_space(8.0);

                // --- 3. Render & Export settings ---
                egui::Frame::group(ui.style())
                    .inner_margin(10.0)
                    .show(ui, |ui| {
                        ui.label(egui::RichText::new("Параметры экспорта и рендера").strong());
                        ui.add_space(4.0);

                        if ui
                            .add_enabled(
                                !self.running,
                                egui::Checkbox::new(&mut self.cfg.do_render, "Делать контрольный рендер в Corona"),
                            )
                            .changed()
                        {
                            self.cfg.save();
                        }
                        if ui
                            .add_enabled(
                                !self.running,
                                egui::Checkbox::new(&mut self.cfg.keep_subd, "Сохранять квад-сетку + TurboSmooth (без триангуляции)"),
                            )
                            .changed()
                        {
                            self.cfg.save();
                        }
                        if ui
                            .add_enabled(
                                !self.running,
                                egui::Checkbox::new(&mut self.cfg.collapse_single, "Объединить всё в один Editable Poly (Multi/Sub-Object)"),
                            )
                            .on_hover_text(
                                "Переводит все детали модели в Editable Poly и склеивает их в один объект с переносом всех материалов в Multi/Sub-Object и пивотом снизу по центру (стандарт 3DDD).",
                            )
                            .changed()
                        {
                            self.cfg.save();
                        }

                        ui.add_space(4.0);
                        egui::Grid::new("render_grid_v2")
                            .num_columns(2)
                            .spacing([10.0, 6.0])
                            .show(ui, |ui| {
                                ui.label("Пассы Corona:");
                                if ui
                                    .add_enabled(
                                        !self.running && self.cfg.do_render,
                                        egui::Slider::new(&mut self.cfg.passes, 4..=64),
                                    )
                                    .changed()
                                {
                                    self.cfg.save();
                                }
                                ui.end_row();

                                ui.label("Размер (px):");
                                ui.horizontal(|ui| {
                                    let c1 = ui
                                        .add_enabled(
                                            !self.running && self.cfg.do_render,
                                            egui::DragValue::new(&mut self.cfg.width).range(320..=4096).speed(20),
                                        )
                                        .changed();
                                    ui.label("×");
                                    let c2 = ui
                                        .add_enabled(
                                            !self.running && self.cfg.do_render,
                                            egui::DragValue::new(&mut self.cfg.height).range(320..=4096).speed(20),
                                        )
                                        .changed();
                                    if c1 || c2 {
                                        self.cfg.save();
                                    }
                                });
                                ui.end_row();

                                ui.label("Пресеты:");
                                ui.horizontal(|ui| {
                                    for (w, h, lbl) in [
                                        (1000, 1000, "1000²"),
                                        (1200, 1200, "1200²"),
                                        (1200, 1500, "4:5"),
                                        (1600, 1200, "4:3"),
                                    ] {
                                        if ui
                                            .add_enabled(
                                                !self.running && self.cfg.do_render,
                                                egui::SelectableLabel::new(
                                                    self.cfg.width == w && self.cfg.height == h,
                                                    lbl,
                                                ),
                                            )
                                            .clicked()
                                        {
                                            self.cfg.width = w;
                                            self.cfg.height = h;
                                            self.cfg.save();
                                        }
                                    }
                                });
                                ui.end_row();

                                ui.label("Объекты .blend:");
                                egui::ComboBox::from_id_salt("scope_combo_v2")
                                    .selected_text(self.cfg.scope.label())
                                    .width(205.0)
                                    .show_ui(ui, |ui| {
                                        for sc in [ExportScope::Auto, ExportScope::Scene] {
                                            if ui.selectable_label(self.cfg.scope == sc, sc.label()).clicked() {
                                                self.cfg.scope = sc;
                                                self.cfg.save();
                                            }
                                        }
                                    });
                                ui.end_row();
                            });
                    });

                ui.add_space(10.0);

                // --- 4. Start / Stop ---
                let selected_count = self.entries.iter().filter(|e| e.selected).count();
                if self.running {
                    let stop_btn = egui::Button::new(
                        egui::RichText::new("■  Остановить")
                            .strong()
                            .size(16.0)
                            .color(egui::Color32::WHITE),
                    )
                    .fill(egui::Color32::from_rgb(175, 52, 52))
                    .min_size(egui::vec2(ui.available_width(), 42.0));
                    if ui.add(stop_btn).clicked() {
                        if let Some(ch) = &self.cancel_handle {
                            ch.cancel();
                        }
                    }
                } else {
                    let label = if selected_count <= 1 {
                        "▶  Старт — конвертировать в Max + Corona".to_string()
                    } else {
                        format!("▶  Старт — обработать {selected_count} файла(ов)")
                    };
                    let can_run =
                        selected_count > 0 && self.blender_exe.is_some() && self.maxbatch_exe.is_some();
                    let start_btn = egui::Button::new(
                        egui::RichText::new(label)
                            .strong()
                            .size(15.0)
                            .color(egui::Color32::from_rgb(20, 16, 10)),
                    )
                    .fill(egui::Color32::from_rgb(225, 168, 72))
                    .min_size(egui::vec2(ui.available_width(), 44.0));
                    if ui.add_enabled(can_run, start_btn).clicked() {
                        self.start_conversion(ctx);
                    }
                }
            });
    }

    fn ui_right_panel(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            ui.label(egui::RichText::new(&self.status_text).strong());
            if self.running {
                if let Some(t0) = self.started_at {
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        ui.spinner();
                        ui.label(
                            egui::RichText::new(format_duration(t0.elapsed()))
                                .monospace()
                                .color(egui::Color32::from_rgb(235, 190, 105)),
                        );
                    });
                }
            }
        });
        ui.add(
            egui::ProgressBar::new(self.progress)
                .desired_height(6.0)
                .animate(self.running),
        );
        ui.add_space(6.0);

        let mat_count = self
            .last_result
            .as_ref()
            .map(|r| r.materials.len())
            .or_else(|| self.passport_info.as_ref().map(|p| p.materials.len()))
            .unwrap_or(0);

        ui.horizontal(|ui| {
            ui.selectable_value(&mut self.tab, RightTab::Preview, "Превью и результат");
            ui.selectable_value(
                &mut self.tab,
                RightTab::Materials,
                format!("Материалы ({mat_count})"),
            );
            ui.selectable_value(
                &mut self.tab,
                RightTab::Log,
                format!("Лог ({})", self.logs.len()),
            );
            if !self.class_overrides.is_empty() {
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.small_button("Сбросить правки классов").clicked() {
                        self.class_overrides.clear();
                    }
                    ui.colored_label(
                        egui::Color32::from_rgb(245, 200, 100),
                        format!("Правок классов: {}", self.class_overrides.len()),
                    );
                });
            }
        });
        ui.separator();

        match self.tab {
            RightTab::Preview => self.ui_tab_preview(ui),
            RightTab::Materials => self.ui_tab_materials(ui),
            RightTab::Log => self.ui_tab_log(ui),
        }
    }

    fn ui_tab_preview(&mut self, ui: &mut egui::Ui) {
        if let Some(res) = self.last_result.clone() {
            ui.horizontal_wrapped(|ui| {
                if res.max_file.is_file() && ui.button("Открыть .max").clicked() {
                    tools::open_with_default_app(&res.max_file);
                }
                if let Some(ref png) = res.preview_file {
                    if png.is_file() && ui.button("Открыть PNG").clicked() {
                        tools::open_with_default_app(png);
                    }
                }
                if ui.button("Открыть папку").clicked() {
                    tools::open_folder_in_explorer(&res.out_dir);
                }
                if res.materials_csv.is_file() && ui.button("Таблица CSV").clicked() {
                    tools::open_with_default_app(&res.materials_csv);
                }
                if res.materials_md.is_file() && ui.button("Отчёт MD").clicked() {
                    tools::open_with_default_app(&res.materials_md);
                }
            });

            let render_str = res
                .render_seconds
                .map(|s| format!(" · Рендер: {s:.1} с"))
                .unwrap_or_default();
            let pp_str = res
                .passport
                .as_deref()
                .map(|p| format!(" · Паспорт: {p}"))
                .unwrap_or_else(|| " · Режим: AUTO".into());
            ui.label(
                egui::RichText::new(format!(
                    "{}  |  Объектов: {} · Треуг.: {} · Материалов: {} · Карт: {} · Точность: {:.4} мм{}{}",
                    res.asset,
                    res.objects_count,
                    res.triangles,
                    res.materials.len(),
                    res.files_count,
                    res.max_bounds_error_mm,
                    render_str,
                    pp_str,
                ))
                .small()
                .color(egui::Color32::from_rgb(175, 185, 200)),
            );
            ui.add_space(6.0);

            if let Some(tex) = &self.preview_tex {
                let avail = ui.available_size();
                let aspect = (self.preview_size[0] / self.preview_size[1].max(1.0)).max(0.1);
                let mut draw_w = avail.x;
                let mut draw_h = draw_w / aspect;
                if draw_h > avail.y {
                    draw_h = avail.y;
                    draw_w = draw_h * aspect;
                }
                ui.centered_and_justified(|ui| {
                    ui.add(
                        egui::Image::new((tex.id(), egui::vec2(draw_w.max(64.0), draw_h.max(64.0))))
                            .corner_radius(6.0),
                    );
                });
            } else {
                ui.centered_and_justified(|ui| {
                    ui.label("Сцена .max создана (контрольный рендер отключён или ещё не выполнен).");
                });
            }
        } else {
            ui.centered_and_justified(|ui| {
                ui.label(
                    egui::RichText::new(
                        "Здесь появится контрольный рендер из Corona\nи кнопки быстрого открытия .max и таблиц.",
                    )
                    .color(egui::Color32::from_rgb(140, 148, 160)),
                );
            });
        }
    }

    fn ui_tab_materials(&mut self, ui: &mut egui::Ui) {
        if let Some(res) = self.last_result.clone() {
            ui.label(
                egui::RichText::new(
                    "Итоговые материалы в 3ds Max (можно сменить класс любого материала и снова нажать «Старт»):",
                )
                .small()
                .color(egui::Color32::from_rgb(165, 175, 190)),
            );
            ui.add_space(4.0);
            egui::ScrollArea::both()
                .id_salt("materials_result_scroll")
                .show(ui, |ui| {
                    egui::Grid::new("materials_result_grid")
                        .striped(true)
                        .spacing([10.0, 6.0])
                        .show(ui, |ui| {
                            for h in [
                                "Материал",
                                "Класс (можно сменить)",
                                "Тип в Max",
                                "Источник",
                                "Diffuse",
                                "Reflect",
                                "Gloss",
                                "Fresnel",
                                "Refract",
                                "Transluc.",
                                "Bump / Normal",
                            ] {
                                ui.label(egui::RichText::new(h).strong());
                            }
                            ui.end_row();

                            for m in &res.materials {
                                ui.label(&m.name);
                                let effective = self
                                    .class_overrides
                                    .get(&m.name)
                                    .cloned()
                                    .unwrap_or_else(|| m.class.clone());
                                class_selector(ui, &m.name, &m.class, &effective, !self.running, &mut self.class_overrides);
                                ui.label(egui::RichText::new(&m.mtl_class).monospace().small());
                                ui.label(egui::RichText::new(&m.source).small().color(source_color(&m.source)));
                                ui.label(egui::RichText::new(&m.diffuse).monospace().small());
                                ui.label(egui::RichText::new(&m.reflect).monospace().small());
                                ui.label(egui::RichText::new(&m.glossiness).monospace().small());
                                ui.label(egui::RichText::new(&m.fresnel_ior).monospace().small());
                                ui.label(egui::RichText::new(&m.refract).monospace().small());
                                ui.label(egui::RichText::new(&m.translucency).monospace().small());
                                ui.label(egui::RichText::new(&m.bump).monospace().small());
                                ui.end_row();
                            }
                        });
                });
        } else if let Some(pp) = self.passport_info.clone() {
            ui.label(
                egui::RichText::new(format!(
                    "Предпросмотр паспорта {} (до запуска конвертации можно переопределить любой класс):",
                    pp.asset
                ))
                .small()
                .color(egui::Color32::from_rgb(165, 225, 185)),
            );
            ui.add_space(4.0);
            egui::ScrollArea::both()
                .id_salt("materials_passport_scroll")
                .show(ui, |ui| {
                    egui::Grid::new("materials_passport_grid")
                        .striped(true)
                        .spacing([12.0, 6.0])
                        .show(ui, |ui| {
                            for h in ["Материал", "Класс", "Режим", "Карты", "Описание"] {
                                ui.label(egui::RichText::new(h).strong());
                            }
                            ui.end_row();
                            for m in &pp.materials {
                                ui.label(&m.name);
                                let effective = self
                                    .class_overrides
                                    .get(&m.name)
                                    .cloned()
                                    .unwrap_or_else(|| m.class.clone());
                                class_selector(ui, &m.name, &m.class, &effective, !self.running, &mut self.class_overrides);
                                ui.label(egui::RichText::new(&m.mode).monospace().small());
                                let maps_txt = if m.missing_maps > 0 {
                                    format!("{} (не хватает {})", m.maps_count, m.missing_maps)
                                } else {
                                    format!("{}", m.maps_count)
                                };
                                ui.label(egui::RichText::new(maps_txt).small());
                                ui.label(egui::RichText::new(&m.description).small());
                                ui.end_row();
                            }
                        });
                });
        } else {
            ui.label("Материалы появятся после загрузки модели с паспортом asset_materials.json или после конвертации.");
        }
    }

    fn ui_tab_log(&self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            if ui.button("Копировать лог").clicked() {
                ui.ctx().copy_text(self.logs.join("\n"));
            }
        });
        ui.add_space(4.0);
        egui::ScrollArea::vertical()
            .id_salt("log_scroll_v2")
            .stick_to_bottom(true)
            .show(ui, |ui| {
                for line in &self.logs {
                    let color = if line.contains("[ОШИБКА]") || line.contains("!]") {
                        egui::Color32::from_rgb(245, 125, 125)
                    } else if line.starts_with("===") || line.contains("SUMMARY:") {
                        egui::Color32::from_rgb(245, 200, 110)
                    } else {
                        egui::Color32::from_rgb(195, 202, 212)
                    };
                    ui.label(egui::RichText::new(line).monospace().small().color(color));
                }
            });
    }

    fn ui_skills_dialog(&mut self, ctx: &egui::Context) {
        let mut open = self.show_skills_dialog;
        egui::Window::new("Портативные 3D-скиллы для ИИ")
            .open(&mut open)
            .collapsible(false)
            .resizable(false)
            .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
            .fixed_size([560.0, 400.0])
            .show(ctx, |ui| {
                ui.label(
                    "В этот .exe вшиты 3 ваших 3D-скилла (со всеми схемами, скриптом PBR-карт и валидатором UV). На любом новом ПК достаточно нажать кнопку — и ИИ-агент сразу подхватит их без перезапуска:",
                );
                ui.add_space(6.0);

                egui::Frame::group(ui.style())
                    .inner_margin(8.0)
                    .show(ui, |ui| {
                        for (id, desc) in [
                            ("blend-corona-asset-pack", "паспорт asset_materials.json, 12 классов Corona, генератор PBR-карт (работает даже без Pillow через Python самого Blender) и валидатор UV"),
                            ("professional-subd-topology", "чистая 100% квад-топология под SubD/TurboSmooth + все схемы и check_obj.py"),
                            ("procedural-product-modeling", "порядок параметрического моделирования по референсу и сверки пропорций"),
                        ] {
                            ui.horizontal_wrapped(|ui| {
                                ui.colored_label(egui::Color32::from_rgb(245, 200, 110), format!("• {id}"));
                                ui.label(egui::RichText::new(format!("— {desc}")).small().color(egui::Color32::from_rgb(185, 192, 204)));
                            });
                        }
                    });

                ui.add_space(8.0);
                ui.label(egui::RichText::new("Папка проекта для локального развёртывания:").strong());
                ui.horizontal(|ui| {
                    let mut dir_txt = self.skills_target_dir.display().to_string();
                    if ui
                        .add(egui::TextEdit::singleline(&mut dir_txt).desired_width(420.0))
                        .changed()
                    {
                        self.skills_target_dir = PathBuf::from(dir_txt);
                    }
                    if ui.button("Выбрать...").clicked() {
                        if let Some(d) = rfd::FileDialog::new()
                            .set_directory(&self.skills_target_dir)
                            .pick_folder()
                        {
                            self.skills_target_dir = d;
                        }
                    }
                });

                ui.add_space(4.0);
                ui.horizontal(|ui| {
                    ui.checkbox(&mut self.skills_write_agents_md, "Создать AGENTS.md");
                    ui.checkbox(&mut self.skills_write_spec_md, "Сохранить AI_ASSET_SPEC.md (для веб-чатов)");
                });

                let (p_oc, p_ag) = skills_bundle::project_installed_count(&self.skills_target_dir);
                let (g_oc, g_ag) = skills_bundle::global_installed_count();
                ui.add_space(4.0);
                ui.label(
                    egui::RichText::new(format!(
                        "Статус в папке: .opencode/skills ({p_oc}/3) · .agents/skills ({p_ag}/3)   |   Глобально на ПК: ~/.config/opencode ({g_oc}/3) · ~/.agents ({g_ag}/3)"
                    ))
                    .small()
                    .color(egui::Color32::from_rgb(160, 185, 205)),
                );

                ui.add_space(10.0);
                let deploy_btn = egui::Button::new(
                    egui::RichText::new("Сгенерировать скиллы в папку проекта (.opencode + .agents)")
                        .strong()
                        .size(14.0)
                        .color(egui::Color32::from_rgb(20, 16, 10)),
                )
                .fill(egui::Color32::from_rgb(225, 168, 72))
                .min_size(egui::vec2(ui.available_width(), 38.0));
                if ui.add(deploy_btn).clicked() {
                    match skills_bundle::deploy_to_project(
                        &self.skills_target_dir,
                        self.skills_write_agents_md,
                        self.skills_write_spec_md,
                    ) {
                        Ok(msg) => self.skills_feedback = Some(format!("✓ {msg}")),
                        Err(e) => self.skills_feedback = Some(format!("Ошибка: {e}")),
                    }
                }

                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    if ui
                        .add(
                            egui::Button::new("Установить глобально на этот ПК")
                                .fill(egui::Color32::from_rgb(46, 86, 62)),
                        )
                        .on_hover_text("Запишет наши 3 скилла в ~/.config/opencode/skills и ~/.agents/skills, не трогая другие скиллы.")
                        .clicked()
                    {
                        match skills_bundle::deploy_global() {
                            Ok(msg) => self.skills_feedback = Some(format!("✓ {msg}")),
                            Err(e) => self.skills_feedback = Some(format!("Ошибка: {e}")),
                        }
                    }
                    if ui.button("Только AI_ASSET_SPEC.md").clicked() {
                        match skills_bundle::save_spec_only(&self.skills_target_dir) {
                            Ok(p) => self.skills_feedback = Some(format!("✓ Сохранено: {}", p.display())),
                            Err(e) => self.skills_feedback = Some(format!("Ошибка: {e}")),
                        }
                    }
                    if ui.button("Убрать из папки").clicked() {
                        match skills_bundle::remove_from_project(&self.skills_target_dir) {
                            Ok(msg) => self.skills_feedback = Some(format!("✓ {msg}")),
                            Err(e) => self.skills_feedback = Some(format!("Ошибка: {e}")),
                        }
                    }
                });

                if let Some(ref fb) = self.skills_feedback {
                    ui.add_space(8.0);
                    let col = if fb.starts_with('✓') {
                        egui::Color32::from_rgb(135, 225, 160)
                    } else {
                        egui::Color32::from_rgb(245, 125, 125)
                    };
                    ui.colored_label(col, fb);
                }
            });
        self.show_skills_dialog = open;
    }
}

impl eframe::App for App {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.poll_runner(ctx);

        if self.auto_start_pending {
            self.auto_start_pending = false;
            self.start_conversion(ctx);
        }

        if self.running {
            ctx.request_repaint_after(Duration::from_millis(250));
        }

        let dropped = ctx.input(|i| i.raw.dropped_files.clone());
        if !dropped.is_empty() && !self.running {
            let mut first_blend = None;
            for f in dropped {
                if let Some(p) = f.path {
                    self.ingest_path(&p, false);
                    if first_blend.is_none() && p.is_file() {
                        first_blend = Some(p);
                    }
                }
            }
            if let Some(b) = first_blend.or_else(|| self.entries.first().map(|e| e.path.clone())) {
                self.inspect_blend_context(ctx, &b);
            }
        }

        egui::TopBottomPanel::top("top_bar_v2")
            .frame(
                egui::Frame::NONE
                    .fill(egui::Color32::from_rgb(22, 24, 29))
                    .inner_margin(egui::Margin::symmetric(12, 8)),
            )
            .show(ctx, |ui| self.ui_top_bar(ui));

        egui::SidePanel::left("left_panel_v2")
            .resizable(true)
            .default_width(375.0)
            .min_width(335.0)
            .max_width(470.0)
            .frame(
                egui::Frame::NONE
                    .fill(egui::Color32::from_rgb(28, 30, 36))
                    .inner_margin(10.0),
            )
            .show(ctx, |ui| self.ui_left_panel(ui, ctx));

        egui::CentralPanel::default()
            .frame(
                egui::Frame::NONE
                    .fill(egui::Color32::from_rgb(20, 22, 26))
                    .inner_margin(12.0),
            )
            .show(ctx, |ui| self.ui_right_panel(ui));

        if self.show_skills_dialog {
            self.ui_skills_dialog(ctx);
        }
    }

    fn on_exit(&mut self, _gl: Option<&eframe::glow::Context>) {
        if let Some(ch) = &self.cancel_handle {
            ch.cancel();
        }
    }
}

fn class_colors(cls: &str) -> (egui::Color32, egui::Color32) {
    match cls {
        "METAL" => (egui::Color32::from_rgb(132, 92, 30), egui::Color32::from_rgb(255, 232, 180)),
        "SEMI_METAL" => (egui::Color32::from_rgb(95, 72, 42), egui::Color32::from_rgb(235, 212, 175)),
        "GLASS" => (egui::Color32::from_rgb(36, 94, 130), egui::Color32::from_rgb(195, 238, 255)),
        "CARPAINT_COAT" => (egui::Color32::from_rgb(142, 34, 52), egui::Color32::from_rgb(255, 208, 216)),
        "FABRIC" | "FABRIC_TRANSLUCENT" => (egui::Color32::from_rgb(96, 62, 118), egui::Color32::from_rgb(238, 212, 255)),
        "WOOD" => (egui::Color32::from_rgb(112, 68, 34), egui::Color32::from_rgb(248, 218, 185)),
        "FOLIAGE" => (egui::Color32::from_rgb(38, 102, 54), egui::Color32::from_rgb(198, 250, 208)),
        "LEATHER" => (egui::Color32::from_rgb(104, 52, 28), egui::Color32::from_rgb(245, 206, 182)),
        "RUBBER_MATTE" => (egui::Color32::from_rgb(52, 56, 64), egui::Color32::from_rgb(212, 218, 228)),
        "CERAMIC_STONE" => (egui::Color32::from_rgb(126, 74, 52), egui::Color32::from_rgb(250, 222, 206)),
        "EMISSIVE" => (egui::Color32::from_rgb(152, 78, 22), egui::Color32::from_rgb(255, 225, 160)),
        _ => (egui::Color32::from_rgb(62, 66, 76), egui::Color32::from_rgb(215, 220, 230)),
    }
}

fn source_color(src: &str) -> egui::Color32 {
    match src {
        "PASSPORT" => egui::Color32::from_rgb(130, 225, 155),
        "OVERRIDE" => egui::Color32::from_rgb(245, 200, 105),
        _ => egui::Color32::from_rgb(160, 170, 185),
    }
}

fn class_selector(
    ui: &mut egui::Ui,
    mat_name: &str,
    default_cls: &str,
    effective_cls: &str,
    enabled: bool,
    overrides: &mut HashMap<String, String>,
) {
    let (bg, fg) = class_colors(effective_cls);
    ui.horizontal(|ui| {
        egui::Frame::NONE
            .fill(bg)
            .corner_radius(4.0)
            .inner_margin(egui::Margin::symmetric(5, 1))
            .show(ui, |ui| {
                ui.add_enabled_ui(enabled, |ui| {
                    egui::ComboBox::from_id_salt(format!("cls_{mat_name}"))
                        .selected_text(egui::RichText::new(effective_cls).strong().small().color(fg))
                        .width(128.0)
                        .show_ui(ui, |ui| {
                            for &c in &ALL_MATERIAL_CLASSES {
                                if ui.selectable_label(effective_cls == c, c).clicked() {
                                    if c == default_cls {
                                        overrides.remove(mat_name);
                                    } else {
                                        overrides.insert(mat_name.to_string(), c.to_string());
                                    }
                                }
                            }
                        });
                });
            });
    });
}

fn format_duration(d: Duration) -> String {
    let s = d.as_secs();
    format!("{:02}:{:02}", s / 60, s % 60)
}

fn install_windows_fonts(ctx: &egui::Context) {
    let mut fonts = egui::FontDefinitions::default();
    if let Ok(segoe) = std::fs::read(r"C:\Windows\Fonts\segoeui.ttf") {
        fonts
            .font_data
            .insert("segoe_ui".into(), Arc::new(egui::FontData::from_owned(segoe)));
        if let Some(fam) = fonts.families.get_mut(&egui::FontFamily::Proportional) {
            fam.insert(0, "segoe_ui".into());
        }
    }
    if let Ok(consola) = std::fs::read(r"C:\Windows\Fonts\consola.ttf") {
        fonts
            .font_data
            .insert("consolas".into(), Arc::new(egui::FontData::from_owned(consola)));
        if let Some(fam) = fonts.families.get_mut(&egui::FontFamily::Monospace) {
            fam.insert(0, "consolas".into());
        }
    }
    ctx.set_fonts(fonts);
}

fn apply_studio_theme(ctx: &egui::Context) {
    let mut visuals = egui::Visuals::dark();
    visuals.window_fill = egui::Color32::from_rgb(24, 26, 31);
    visuals.panel_fill = egui::Color32::from_rgb(24, 26, 31);
    visuals.extreme_bg_color = egui::Color32::from_rgb(18, 20, 25);
    visuals.faint_bg_color = egui::Color32::from_rgb(30, 33, 40);
    visuals.override_text_color = Some(egui::Color32::from_rgb(234, 239, 247));

    visuals.selection.bg_fill = egui::Color32::from_rgb(176, 126, 48);
    visuals.selection.stroke = egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(255, 224, 150));

    visuals.widgets.noninteractive.bg_fill = egui::Color32::from_rgb(32, 35, 43);
    visuals.widgets.noninteractive.weak_bg_fill = egui::Color32::from_rgb(32, 35, 43);
    visuals.widgets.noninteractive.fg_stroke =
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(225, 231, 242));
    visuals.widgets.noninteractive.bg_stroke =
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(64, 70, 84));

    visuals.widgets.inactive.bg_fill = egui::Color32::from_rgb(44, 48, 58);
    visuals.widgets.inactive.weak_bg_fill = egui::Color32::from_rgb(44, 48, 58);
    visuals.widgets.inactive.fg_stroke =
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(232, 237, 246));
    visuals.widgets.inactive.bg_stroke =
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(78, 86, 102));

    visuals.widgets.hovered.bg_fill = egui::Color32::from_rgb(60, 65, 78);
    visuals.widgets.hovered.weak_bg_fill = egui::Color32::from_rgb(60, 65, 78);
    visuals.widgets.hovered.fg_stroke =
        egui::Stroke::new(1.5_f32, egui::Color32::from_rgb(255, 255, 255));
    visuals.widgets.hovered.bg_stroke =
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(225, 175, 85));

    visuals.widgets.active.bg_fill = egui::Color32::from_rgb(76, 82, 98);
    visuals.widgets.active.weak_bg_fill = egui::Color32::from_rgb(76, 82, 98);
    visuals.widgets.active.fg_stroke =
        egui::Stroke::new(1.5_f32, egui::Color32::from_rgb(255, 255, 255));

    visuals.widgets.open.bg_fill = egui::Color32::from_rgb(52, 56, 68);
    visuals.widgets.open.weak_bg_fill = egui::Color32::from_rgb(52, 56, 68);
    visuals.widgets.open.fg_stroke =
        egui::Stroke::new(1.0_f32, egui::Color32::from_rgb(245, 248, 252));

    // Lock our high-contrast dark studio palette for BOTH Dark & Light OS themes so Windows Light Mode
    // can never switch labels to black text on our dark panels!
    ctx.options_mut(|opt| {
        opt.theme_preference = egui::ThemePreference::Dark;
    });
    ctx.set_visuals_of(egui::Theme::Dark, visuals.clone());
    ctx.set_visuals_of(egui::Theme::Light, visuals);
}

fn load_window_icon() -> Option<egui::IconData> {
    let img = image::load_from_memory(APP_ICON_PNG).ok()?.to_rgba8();
    let (width, height) = img.dimensions();
    Some(egui::IconData {
        rgba: img.into_raw(),
        width,
        height,
    })
}

fn main() -> eframe::Result<()> {
    let raw_args: Vec<String> = std::env::args().skip(1).collect();

    if raw_args.iter().any(|a| a == "--install-menu") {
        if let Err(e) = shell_menu::install_menu() {
            eprintln!("Install menu v2 error: {e}");
            std::process::exit(1);
        }
        return Ok(());
    }
    if raw_args.iter().any(|a| a == "--uninstall-menu") {
        if let Err(e) = shell_menu::uninstall_menu() {
            eprintln!("Uninstall menu v2 error: {e}");
            std::process::exit(1);
        }
        return Ok(());
    }
    if raw_args.iter().any(|a| a == "--install-skills-global") {
        if let Err(e) = skills_bundle::deploy_global() {
            eprintln!("Install global skills error: {e}");
            std::process::exit(1);
        }
        return Ok(());
    }
    if let Some(pos) = raw_args.iter().position(|a| a == "--deploy-skills") {
        let dir = raw_args
            .get(pos + 1)
            .filter(|s| !s.starts_with("--"))
            .map(PathBuf::from)
            .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));
        if let Err(e) = skills_bundle::deploy_to_project(&dir, true, true) {
            eprintln!("Deploy skills error: {e}");
            std::process::exit(1);
        }
        return Ok(());
    }

    let auto_start = raw_args.iter().any(|a| a == "--auto");
    let paths: Vec<String> = raw_args.into_iter().filter(|a| !a.starts_with("--")).collect();

    let mut viewport = egui::ViewportBuilder::default()
        .with_inner_size([1120.0, 700.0])
        .with_min_inner_size([900.0, 580.0])
        .with_title("Blend → 3ds Max v2 (CoronaLegacyMtl + Passport)");
    if let Some(icon) = load_window_icon() {
        viewport = viewport.with_icon(Arc::new(icon));
    }

    let native_options = eframe::NativeOptions {
        viewport,
        ..Default::default()
    };

    eframe::run_native(
        "Blend -> 3ds Max v2 (CoronaLegacyMtl)",
        native_options,
        Box::new(move |cc| Ok(Box::new(App::new(cc, paths, auto_start)))),
    )
}
