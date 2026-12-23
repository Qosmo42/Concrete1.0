"""Main desktop window for OCCI.

Brings together audio capture, live transcription, encrypted DPAPI history,
knowledge pack selection, local LLM / cards-only suggestions, compact always-on-top
overlay, configurable hotkeys, settings dialog, session history, and CPU/RAM display.
"""

from __future__ import annotations

import logging
import queue
import shutil
import sqlite3
import threading
import time
import uuid
from pathlib import Path

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtGui import QAction, QCloseEvent, QKeySequence, QShortcut
from PySide6.QtWidgets import (
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QHBoxLayout,
    QLabel,
    QListWidget,
    QMainWindow,
    QMessageBox,
    QSplitter,
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from occi import __version__
from occi.asr.worker import AsrPipelineManager
from occi.audio.capture import DualAudioCaptureManager
from occi.audio.recorder import SessionAudioRecorder
from occi.config import (
    AppConfig,
    get_app_dir,
    get_data_dir,
    resolve_app_path,
    save_user_config,
)
from occi.conversation.context import ContextEngine
from occi.conversation.transcript import TranscriptManager
from occi.events import (
    AudioFrame,
    AudioLevelUpdate,
    StreamHealthEvent,
    Suggestion,
    Utterance,
)
from occi.intelligence.process_llm import ProcessLlmEngine
from occi.intelligence.recommender import RecommenderService, StageTimings
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.packs.loader import KnowledgePack, load_all_packs
from occi.storage.db import (
    DatabaseCorruptError,
    OcciDatabase,
    backup_corrupt_database,
)
from occi.storage.retention import RetentionScheduler
from occi.system.cpu_budget import CpuBudgetScheduler
from occi.system.model_manifest import (
    MANIFEST_CACHE_FILENAME,
    ManifestCheckResult,
    verify_manifest,
)
from occi.system.monitor import ProcessMonitor
from occi.system.offline_guard import is_offline_guard_installed
from occi.system.timing import TimingRecorder
from occi.ui.audio_panel import AudioMonitorPanel
from occi.ui.history_view import HistoryViewDialog
from occi.ui.overlay import CompactOverlay
from occi.ui.settings_dialog import RECORDING_CONSENT_WARNING, SettingsDialog
from occi.ui.suggestion_controller import SuggestionPresentationController
from occi.ui.suggestion_panel import SuggestionPanel
from occi.ui.theme import apply_theme
from occi.ui.transcript_panel import TranscriptPanel
from occi.ui.voice_setup_dialog import VoiceSetupDialog

_LOGGER = logging.getLogger("occi.ui.main_window")
_PRIVACY_REMINDER_TEXT = (
    "Inform the other party that notes are being taken, as required by law."
)


class MainWindow(QMainWindow):
    """Main desktop window for OCCI."""

    _asr_ready_signal = Signal(bool, str, int)
    _llm_ready_signal = Signal(bool, str)
    _manifest_verify_signal = Signal(object)
    _suggestion_signal = Signal(object, object)
    _stream_token_signal = Signal(str)
    _runtime_error_signal = Signal(str)

    def __init__(
        self,
        config: AppConfig,
        manifest_result: ManifestCheckResult,
        show_startup_dialogs: bool = True,
        data_dir: Path | None = None,
        startup_status_message: str | None = None,
    ) -> None:
        super().__init__()
        self._config = config
        self._manifest_result = manifest_result
        self._app_dir = get_app_dir()
        self._data_dir = data_dir if data_dir is not None else get_data_dir()
        self._show_startup_dialogs = show_startup_dialogs
        self._session_active = False
        self._closing = False
        self._current_session_id: str | None = None
        self._asr_session_gen = 0
        self._session_lifecycle_lock = threading.Lock()
        self._recorder: SessionAudioRecorder | None = None
        self._shortcuts: list[QShortcut] = []

        self._stream_states: dict[str, str] = {
            "you": "Idle",
            "other": "Idle",
        }
        self._ai_status_short = "Loading..."
        self._session_error_count = 0

        self.setWindowTitle(f"OCCI v{__version__} — Offline Conversation Copilot")
        self.resize(960, 740)

        self._db: OcciDatabase | None = None
        self._retention_scheduler: RetentionScheduler | None = None
        self._init_storage()

        self._process_monitor = ProcessMonitor()
        self._timing_recorder = TimingRecorder(self._data_dir / "logs" / "timings.csv")
        self._presentation = SuggestionPresentationController()
        self._context_engine = ContextEngine(
            low_memory_mode=config.low_memory_mode,
            llm_summary_enabled=config.context.llm_summary_enabled,
        )
        self._packs_dir = resolve_app_path(
            config.packs.directory, app_dir=self._app_dir
        )
        self._pack_load_result = load_all_packs(self._packs_dir)
        self._packs: dict[str, KnowledgePack] = self._pack_load_result.packs

        self._retriever = KnowledgeRetriever()
        self._retriever.index_packs(self._packs)
        self._llm_engine = self._build_llm_engine(config)
        self._recommender = RecommenderService(
            config=config,
            system_prompt_path=self._app_dir / "prompts" / "copilot_system.txt",
            retriever=self._retriever,
            context_engine=self._context_engine,
            llm_engine=self._llm_engine,
            on_suggestion=lambda s, t: self._suggestion_signal.emit(s, t),
            on_stream_token=lambda tok: self._stream_token_signal.emit(tok),
            on_status=lambda msg: self._runtime_error_signal.emit(msg),
        )
        self._recommender.set_recent_finals_provider(
            lambda: self._transcript_manager.snapshot()[1]
        )

        self._you_frame_queue: queue.Queue[AudioFrame] = queue.Queue(maxsize=512)
        self._other_frame_queue: queue.Queue[AudioFrame] = queue.Queue(maxsize=512)
        self._cpu_budget = CpuBudgetScheduler()
        self._transcript_manager = TranscriptManager(
            on_final_utterance=self._handle_final_utterance,
            on_utterance_updated=self._handle_utterance_updated,
            redact_phone_numbers=config.privacy.redact_phone_numbers,
        )

        self._overlay = CompactOverlay()
        self._overlay.copy_requested.connect(self._on_overlay_copy)
        self._overlay.dismiss_requested.connect(self._on_overlay_dismiss)
        self._overlay.suggest_requested.connect(self._on_suggest_now)
        self._overlay.hide_requested.connect(self._overlay.hide)

        self._build_menus()
        self._build_central_ui()

        self._capture_manager = DualAudioCaptureManager(
            audio_config=config.audio,
            you_frame_queue=self._you_frame_queue,
            other_frame_queue=self._other_frame_queue,
            on_frame=self._on_captured_frame,
            on_level=self._on_audio_level,
            on_health=self._on_audio_health,
            on_echo=self._audio_panel.handle_echo_event,
            frontend_config=config.asr.frontend,
        )
        self._asr_manager = AsrPipelineManager(
            config=config,
            app_dir=self._app_dir,
            you_frame_queue=self._you_frame_queue,
            other_frame_queue=self._other_frame_queue,
            on_utterance=self._on_asr_utterance,
            on_error=self._runtime_error_signal.emit,
            cpu_budget=self._cpu_budget,
        )

        self._audio_panel.start_requested.connect(self._start_listening)
        self._audio_panel.stop_requested.connect(self._stop_listening)
        self._audio_panel.devices_changed.connect(self._on_devices_changed)
        self._asr_ready_signal.connect(self._on_asr_started)
        self._llm_ready_signal.connect(self._on_llm_loaded)
        self._manifest_verify_signal.connect(self._on_manifest_verify_finished)
        self._suggestion_signal.connect(self._on_suggestion_received)
        self._stream_token_signal.connect(self._on_stream_token)
        self._runtime_error_signal.connect(self._on_runtime_error)

        self._listen_button = self._audio_panel._listen_button

        self._apply_theme_to_windows()
        self._bind_hotkeys()
        self._apply_pack_entities()
        self._update_recording_banner()

        self._metrics_timer = QTimer(self)
        self._metrics_timer.setInterval(1500)
        self._metrics_timer.timeout.connect(self._refresh_status_row)
        self._metrics_timer.start()
        self._refresh_status_row()

        self._recommender.start()
        self._start_llm_load_async()

        if startup_status_message:
            self.statusBar().showMessage(startup_status_message)
        else:
            prof_name = config.llm.resolved_profile_name(config.low_memory_mode)
            reason = "low-memory" if config.low_memory_mode else "normal hardware"
            self.statusBar().showMessage(f"Profile: {prof_name} ({reason})")

        if show_startup_dialogs and self._pack_load_result.warnings:
            QTimer.singleShot(0, self._show_pack_warnings_dialog)

        if manifest_result.pending_hash_files:
            self._guard_label.setText(self._format_guard_manifest_label())
            self.statusBar().showMessage(
                f"Verifying {len(manifest_result.pending_hash_files)} modified/uncached model file(s)..."
            )
            self._start_manifest_verify_async(full_verify=False)
        elif show_startup_dialogs and not manifest_result.ok:
            QTimer.singleShot(0, self._show_manifest_error_dialog)

    def _build_menus(self) -> None:
        menu_bar = self.menuBar()

        session_menu = menu_bar.addMenu("Session")
        act_toggle_listen = QAction("Start / Stop Listening", self)
        act_toggle_listen.triggered.connect(self._toggle_listening)
        act_suggest = QAction("Suggest Now", self)
        act_suggest.triggered.connect(self._on_suggest_now)
        act_overlay = QAction("Toggle Compact Overlay", self)
        act_overlay.triggered.connect(self.toggle_overlay)
        act_exit = QAction("Exit", self)
        act_exit.triggered.connect(self.close)
        session_menu.addActions([act_toggle_listen, act_suggest, act_overlay])
        session_menu.addSeparator()
        session_menu.addAction(act_exit)

        tools_menu = menu_bar.addMenu("Tools")
        act_history = QAction("Session History...", self)
        act_history.triggered.connect(self.open_history_dialog)
        act_settings = QAction("Settings...", self)
        act_settings.triggered.connect(self.open_settings_dialog)
        act_voice_setup = QAction("Voice setup...", self)
        act_voice_setup.triggered.connect(self.open_voice_setup_dialog)
        self._act_debug_timings = QAction("Show Timings Debug Panel", self)
        self._act_debug_timings.setCheckable(True)
        self._act_debug_timings.setChecked(True)
        self._act_debug_timings.toggled.connect(self._toggle_debug_panel)
        act_delete_all = QAction("Delete All Data...", self)
        act_delete_all.triggered.connect(self.delete_all_data_prompt)
        act_verify_models = QAction("Verify models now", self)
        act_verify_models.triggered.connect(self.verify_models_now)
        tools_menu.addActions(
            [
                act_history,
                act_settings,
                act_voice_setup,
                act_verify_models,
                self._act_debug_timings,
            ]
        )
        tools_menu.addSeparator()
        tools_menu.addAction(act_delete_all)

        help_menu = menu_bar.addMenu("Help")
        act_about = QAction("About and licences", self)
        act_about.triggered.connect(self.show_about_dialog)
        help_menu.addAction(act_about)

    def _build_central_ui(self) -> None:
        central = QWidget(self)
        layout = QVBoxLayout(central)
        layout.setSpacing(8)

        # Top title + resource & stream status row.
        top_row = QHBoxLayout()
        header = QLabel("OCCI — Offline Conversation Copilot", central)
        font = header.font()
        font.setPointSize(14)
        font.setBold(True)
        header.setFont(font)
        top_row.addWidget(header)
        top_row.addStretch(1)

        self._guard_label = QLabel(self._format_guard_manifest_label(), central)
        top_row.addWidget(self._guard_label)
        layout.addLayout(top_row)

        self._status_row_label = QLabel("", central)
        layout.addWidget(self._status_row_label)

        # Persistent consent/privacy banners.
        self._privacy_reminder = QLabel(_PRIVACY_REMINDER_TEXT, central)
        self._privacy_reminder.setStyleSheet(
            "background-color: #1e3a5f; color: #e3f2fd; padding: 6px 10px; border-radius: 4px;"
        )
        self._privacy_reminder.setVisible(False)
        layout.addWidget(self._privacy_reminder)

        self._recording_banner = QLabel(RECORDING_CONSENT_WARNING, central)
        self._recording_banner.setStyleSheet(
            "background-color: #7f1d1d; color: #fecaca; padding: 6px 10px; "
            "border-radius: 4px; font-weight: bold;"
        )
        self._recording_banner.setVisible(False)
        layout.addWidget(self._recording_banner)

        self._hinglish_hint_banner = QLabel(
            "This call may be in Hindi/Hinglish. Switch Session Language manually?",
            central,
        )
        self._hinglish_hint_banner.setStyleSheet(
            "background-color: #78350f; color: #fef3c7; padding: 5px 10px; "
            "border-radius: 4px;"
        )
        self._hinglish_hint_banner.setVisible(False)
        layout.addWidget(self._hinglish_hint_banner)

        # Industry Pack, Session Language, Reply Language selectors.
        selectors_row = QHBoxLayout()
        selectors_row.addWidget(QLabel("Pack:", central))
        self._pack_combo = QComboBox(central)
        for pack_id, pack in sorted(self._packs.items()):
            self._pack_combo.addItem(pack.manifest.name, userData=pack_id)
        active_pack_idx = self._pack_combo.findData(self._config.packs.active_pack)
        if active_pack_idx >= 0:
            self._pack_combo.setCurrentIndex(active_pack_idx)
        self._pack_combo.currentIndexChanged.connect(self._on_pack_changed)
        selectors_row.addWidget(self._pack_combo)

        selectors_row.addSpacing(10)
        selectors_row.addWidget(QLabel("Session Language:", central))
        self._language_combo = QComboBox(central)
        self._language_combo.addItem("English (India)", userData="english")
        self._language_combo.addItem("Hindi / Hinglish", userData="hindi_hinglish")
        idx = 1 if self._config.asr.session_language == "hindi_hinglish" else 0
        self._language_combo.setCurrentIndex(idx)
        self._language_combo.currentIndexChanged.connect(self._on_language_changed)
        selectors_row.addWidget(self._language_combo)

        selectors_row.addSpacing(10)
        selectors_row.addWidget(QLabel("Reply Language:", central))
        self._reply_lang_combo = QComboBox(central)
        self._reply_lang_combo.addItem("Match Other", userData="match_other")
        self._reply_lang_combo.addItem("English", userData="english")
        self._reply_lang_combo.addItem("Hinglish (Roman)", userData="hinglish_roman")
        self._reply_lang_combo.addItem(
            "Hindi (Devanagari)", userData="hindi_devanagari"
        )
        rl_idx = self._reply_lang_combo.findData(self._config.language.reply_language)
        if rl_idx >= 0:
            self._reply_lang_combo.setCurrentIndex(rl_idx)
        self._reply_lang_combo.currentIndexChanged.connect(self._on_reply_lang_changed)
        selectors_row.addWidget(self._reply_lang_combo)
        selectors_row.addStretch(1)
        layout.addLayout(selectors_row)

        self._audio_panel = AudioMonitorPanel(
            listening_allowed=self._manifest_result.listening_allowed,
            parent=central,
        )
        self._audio_panel.refresh_devices(
            preferred_input=self._config.audio.input_device,
            preferred_output=self._config.audio.output_device,
        )
        layout.addWidget(self._audio_panel)

        splitter = QSplitter(Qt.Orientation.Vertical, central)
        self._transcript_panel = TranscriptPanel(
            self._transcript_manager, parent=splitter
        )
        self._suggestion_panel = SuggestionPanel(parent=splitter)
        self._suggestion_panel.copy_clicked.connect(self._on_suggestion_copied)
        self._suggestion_panel.dismiss_clicked.connect(self._on_suggestion_dismissed)
        self._suggestion_panel.pin_toggled.connect(self._on_suggestion_pinned)
        self._suggestion_panel.suggest_now_clicked.connect(self._on_suggest_now)

        splitter.addWidget(self._transcript_panel)
        splitter.addWidget(self._suggestion_panel)
        splitter.setStretchFactor(0, 3)
        splitter.setStretchFactor(1, 2)
        layout.addWidget(splitter, stretch=1)

        self._debug_timings_label = QLabel(
            "Timings: waiting for first suggestion...",
            central,
        )
        self._debug_timings_label.setStyleSheet("color: #94a3b8; font-size: 11px;")
        layout.addWidget(self._debug_timings_label)

        self.setCentralWidget(central)

    def _apply_theme_to_windows(self) -> None:
        apply_theme(self, self._config.ui.theme)
        apply_theme(self._overlay, self._config.ui.theme)

    def _bind_hotkeys(self) -> None:
        for sc in self._shortcuts:
            sc.setEnabled(False)
            sc.deleteLater()
        self._shortcuts.clear()

        hk = self._config.ui.hotkeys
        bindings = [
            (hk.toggle_listening, self._toggle_listening),
            (hk.suggest_now, self._on_suggest_now),
            (hk.dismiss, self._on_hotkey_dismiss),
            (hk.toggle_overlay, self.toggle_overlay),
        ]
        for host in (self, self._overlay):
            for seq, slot in bindings:
                shortcut = QShortcut(QKeySequence(seq), host)
                shortcut.setContext(Qt.ShortcutContext.WindowShortcut)
                shortcut.activated.connect(slot)
                self._shortcuts.append(shortcut)

    def _on_asr_utterance(self, utterance: Utterance) -> None:
        if utterance.is_final and self._asr_manager.should_show_hinglish_hint(
            utterance
        ):
            self._hinglish_hint_banner.setVisible(True)
        self._transcript_manager.add_utterance(utterance)

    def _build_llm_engine(self, cfg: AppConfig) -> ProcessLlmEngine:
        return ProcessLlmEngine(
            cfg.llm,
            app_dir=self._app_dir,
            allow_loopback=cfg.system.allow_loopback,
            on_worker_status=lambda msg: self._llm_ready_signal.emit(False, msg),
            on_worker_restarted=lambda ok, detail: self._llm_ready_signal.emit(
                ok, detail
            ),
            low_memory_mode=cfg.low_memory_mode,
        )

    def _toggle_debug_panel(self, visible: bool) -> None:
        self._debug_timings_label.setVisible(visible)

    def _refresh_status_row(self) -> None:
        self._llm_engine.poll_health()
        if self._session_active:
            self._asr_manager.check_health()
        stats = self._process_monitor.sample()
        dropped = self._capture_manager.dropped_audio_count()
        self._audio_panel.set_dropped_audio_count(dropped)
        self._audio_panel.set_asr_health_stats(
            self._asr_manager.runtime_health_stats(dropped_audio_count=dropped)
        )
        self._cpu_budget.update_asr_backlog("you", self._you_frame_queue.qsize())
        self._cpu_budget.update_asr_backlog("other", self._other_frame_queue.qsize())
        mem_mode = " [LOW-MEM]" if self._config.low_memory_mode else ""
        err_part = (
            f"  |  Errors: {self._session_error_count}"
            if self._session_error_count > 0
            else ""
        )
        drop_part = (
            f"  |  Transcription fell behind (dropped={dropped})" if dropped > 0 else ""
        )
        self._status_row_label.setText(
            f"Mic: {self._stream_states['you']}  |  "
            f"System Audio: {self._stream_states['other']}  |  "
            f"AI: {self._ai_status_short}{mem_mode}  |  "
            f"CPU: {stats.cpu_percent:.1f}%  |  "
            f"RAM: {stats.ram_mb:.0f} MB{err_part}{drop_part}"
        )

    def _on_captured_frame(self, frame: AudioFrame) -> None:
        recorder = self._recorder
        if recorder is not None and not frame.is_synthetic_silence:
            recorder.write_frame(frame)

    def _on_audio_level(self, event: AudioLevelUpdate) -> None:
        self._audio_panel.handle_level_update(event)

    def _on_audio_health(self, event: StreamHealthEvent) -> None:
        self._stream_states[event.speaker] = event.state.capitalize()
        self._audio_panel.handle_health_event(event)

    def _update_recording_banner(self) -> None:
        self._recording_banner.setVisible(self._config.audio.recording_enabled)

    def _init_storage(self) -> None:
        db_path = self._data_dir / "occi.db"
        try:
            self._db = OcciDatabase(db_path)
        except (DatabaseCorruptError, OSError) as exc:
            _LOGGER.error("Database initialization failed: %s", exc)
            start_fresh = True
            if self._show_startup_dialogs:
                choice = QMessageBox.critical(
                    self,
                    "OCCI — Database Error",
                    f"The local history database could not be opened:\n{exc}\n\n"
                    "Start a fresh database? (The old file will be kept renamed.)",
                    QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
                    QMessageBox.StandardButton.Yes,
                )
                start_fresh = choice == QMessageBox.StandardButton.Yes
            if start_fresh:
                try:
                    backup_corrupt_database(db_path)
                    self._db = OcciDatabase(db_path)
                except (DatabaseCorruptError, OSError) as fallback_exc:
                    _LOGGER.error(
                        "Database fallback recovery failed (%s); continuing without disk history.",
                        fallback_exc,
                    )
                    self._db = None
                    return
            else:
                self._db = None
                return

        if self._db is not None:
            self._retention_scheduler = RetentionScheduler(
                db=self._db,
                retention_days=self._config.storage.retention_days,
            )
            self._retention_scheduler.start()

    def _handle_final_utterance(self, utterance: Utterance) -> None:
        self._context_engine.process_utterance(utterance)
        self._recommender.on_final_utterance(utterance)
        if self._db is not None:
            try:
                self._db.add_utterance(
                    utterance,
                    redact_phone_numbers=self._config.privacy.redact_phone_numbers,
                )
            except (OSError, sqlite3.Error, RuntimeError, ValueError) as exc:
                _LOGGER.warning(
                    "Failed to save encrypted utterance (%s)", type(exc).__name__
                )
                self._runtime_error_signal.emit(f"Storage error ({type(exc).__name__})")

    def _handle_utterance_updated(self, utterance: Utterance) -> None:
        """Propagate retroactive cross-sentence redaction to ContextEngine and SQLite (D2)."""
        self._context_engine.replace_utterance_text(utterance)
        if self._db is not None:
            try:
                self._db.update_utterance_text(
                    utterance,
                    redact_phone_numbers=self._config.privacy.redact_phone_numbers,
                )
            except (OSError, sqlite3.Error, RuntimeError, ValueError) as exc:
                _LOGGER.warning(
                    "Failed to rewrite redacted utterance (%s)", type(exc).__name__
                )

    def _selected_pack_id(self) -> str:
        data = self._pack_combo.currentData()
        return str(data) if data else self._config.packs.active_pack

    def _apply_pack_entities(self) -> None:
        pack = self._packs.get(self._selected_pack_id())
        self._recommender.set_active_pack(pack)
        self._asr_manager.set_active_pack(pack)
        if pack is None:
            self._context_engine.set_pack_entities([], [])
            return
        entities = pack.manifest.entities
        self._context_engine.set_pack_entities(
            competitors=entities.get("competitors", []),
            products=entities.get("products", []),
        )

    def _on_pack_changed(self) -> None:
        pack_id = self._selected_pack_id()
        self._config.packs.active_pack = pack_id
        self._apply_pack_entities()
        self.statusBar().showMessage(f"Switched active pack to: {pack_id}")

    def _selected_language(self) -> str:
        data = self._language_combo.currentData()
        return str(data) if data else "english"

    def _on_language_changed(self) -> None:
        lang = self._selected_language()
        self._config.asr.session_language = lang  # type: ignore[assignment]
        if lang != "english":
            self._hinglish_hint_banner.setVisible(False)
        self.statusBar().showMessage(f"Session language: {lang}")
        with self._session_lifecycle_lock:
            if self._session_active:
                self._end_current_session()
                self._asr_manager.stop()
                self._begin_new_session(lang)

    def _on_reply_lang_changed(self) -> None:
        val = self._reply_lang_combo.currentData()
        if val:
            self._config.language.reply_language = str(val)  # type: ignore[assignment]

    def _start_llm_load_async(self) -> None:
        self._ai_status_short = "Loading..."
        self._suggestion_panel.set_ai_status("AI Model: Loading...")

        def _loader() -> None:
            if self._closing:
                return
            ok = self._llm_engine.load()
            if self._closing:
                self._llm_engine.unload()
                return
            if ok:
                name = self._llm_engine.resolve_model_path().name
                self._llm_ready_signal.emit(True, name)
            else:
                self._llm_ready_signal.emit(False, "Cards-only")

        threading.Thread(target=_loader, name="occi-llm-loader", daemon=True).start()

    def _on_llm_loaded(self, ok: bool, detail: str) -> None:
        if ok:
            self._ai_status_short = f"Ready ({detail})"
            self._suggestion_panel.set_ai_status(f"AI Model: Ready ({detail})")
        elif "AI stopped, cards only" in detail or "AI restarting" in detail:
            self._ai_status_short = detail
            self._suggestion_panel.set_ai_status(detail)
            self.statusBar().showMessage(detail)
        else:
            self._ai_status_short = "Cards-only"
            self._suggestion_panel.set_ai_status(
                "AI Model: Cards-only mode",
                tooltip=self._llm_engine.load_error or "",
            )
        self._refresh_status_row()

    def _on_suggest_now(self) -> None:
        self._recommender.suggest_now()

    def _on_stream_token(self, token: str) -> None:
        self._suggestion_panel.append_stream_token(token)

    def _apply_stage2_suggestion(
        self,
        suggestion: Suggestion,
        timings: StageTimings,
        prior_card_s: float | None,
    ) -> bool:
        if timings.timed_out and self._suggestion_panel.restore_after_timeout():
            return True

        current = self._suggestion_panel.current_suggestion
        if (
            prior_card_s is not None
            and timings.used_cards_only
            and current is not None
            and current.utterance_id == suggestion.utterance_id
        ):
            note = self._presentation.card_fallback_note(suggestion, timings)
            self._suggestion_panel.restore_after_timeout(note)
            return True

        shown = self._suggestion_panel.show_suggestion(suggestion, timings=timings)
        if shown:
            self._overlay.set_suggestion(
                suggestion if suggestion.should_suggest else None
            )
        elif suggestion.stage == "ai" and suggestion.should_suggest:
            self._overlay.set_suggestion(
                self._suggestion_panel.current_suggestion,
                alternative_reply=suggestion.suggested_reply,
            )
        return False

    def _on_suggestion_received(
        self,
        suggestion: Suggestion,
        timings: StageTimings,
    ) -> None:
        if suggestion.should_suggest and suggestion.intent != "other":
            self._asr_manager.boost_intent(suggestion.intent)
        # Stage 1: show the top card straight away while AI runs in the background.
        if suggestion.stage == "card" and not timings.used_cards_only:
            shown = self._suggestion_panel.show_suggestion(suggestion, timings=timings)
            card_ms = self._presentation.record_instant_card_shown(
                suggestion.utterance_id, timings
            )
            if shown:
                self._overlay.set_suggestion(
                    suggestion if suggestion.should_suggest else None
                )
            self._debug_timings_label.setText(
                f"Card: {card_ms:.1f}ms (refining with AI...)"
            )
            self._persist_suggestion_row(suggestion)
            return

        # Stage 2 (AI refined or cards-only fallback): update in place or keep card on error/timeout.
        prior_card_s = self._presentation.pop_card_shown_timestamp(
            suggestion.utterance_id
        )
        kept_existing = self._apply_stage2_suggestion(suggestion, timings, prior_card_s)
        record = self._presentation.build_timing_record(
            suggestion, timings, time.perf_counter(), prior_card_s
        )
        try:
            self._timing_recorder.record(record)
        except OSError as exc:
            _LOGGER.warning("Failed to write timing record: %s", exc, exc_info=True)
        self._debug_timings_label.setText(record.format_compact())

        if not kept_existing:
            self._persist_suggestion_row(suggestion, preserve_copied_reply=True)

    def _persist_suggestion_row(
        self, suggestion: Suggestion, preserve_copied_reply: bool = True
    ) -> None:
        if self._db is not None and self._current_session_id is not None:
            try:
                self._db.add_suggestion(
                    suggestion_id=suggestion.id,
                    session_id=self._current_session_id,
                    utterance_id=suggestion.utterance_id,
                    payload={
                        "intent": suggestion.intent,
                        "suggested_reply": suggestion.suggested_reply,
                        "reason": suggestion.reason,
                        "strategy": suggestion.strategy,
                        "confidence": suggestion.confidence,
                        "card_ids_used": suggestion.card_ids_used,
                    },
                    shown_at=time.time(),
                    action="shown",
                    preserve_copied_reply=preserve_copied_reply,
                )
            except (OSError, sqlite3.Error, RuntimeError, ValueError) as exc:
                _LOGGER.warning("Failed to persist suggestion (%s)", type(exc).__name__)

    def _on_suggestion_copied(self, suggestion_id: str) -> None:
        if self._db is not None:
            self._db.update_suggestion_action(suggestion_id, "copied")
        self.statusBar().showMessage("Copied suggested reply to clipboard.", 2500)

    def _on_suggestion_dismissed(self, suggestion: Suggestion) -> None:
        self._recommender.mark_card_dismissed(suggestion.card_ids_used)
        self._overlay.set_suggestion(None)
        if self._db is not None:
            self._db.update_suggestion_action(suggestion.id, "dismissed")

    def _on_suggestion_pinned(self, suggestion_id: str, pinned: bool) -> None:
        if self._db is not None:
            self._db.update_suggestion_action(
                suggestion_id,
                "pinned" if pinned else "shown",
            )

    def _on_overlay_copy(self) -> None:
        self._suggestion_panel.copy_current_to_clipboard()

    def _on_overlay_dismiss(self) -> None:
        sug = self._suggestion_panel.dismiss_current()
        if sug is not None:
            self._on_suggestion_dismissed(sug)

    def _on_hotkey_dismiss(self) -> None:
        self._on_overlay_dismiss()

    def toggle_overlay(self) -> None:
        """Show or hide the compact always-on-top suggestion overlay."""
        if self._overlay.isVisible():
            self._overlay.hide()
        else:
            self._overlay.set_listening_state(self._session_active)
            self._overlay.set_suggestion(self._suggestion_panel.current_suggestion)
            self._overlay.show()
            self._overlay.raise_()

    def _toggle_listening(self) -> None:
        if self._session_active:
            self._stop_listening()
        else:
            self._start_listening()

    def _begin_new_session(self, language: str) -> None:
        session_id = uuid.uuid4().hex
        self._current_session_id = session_id
        self._session_error_count = 0
        self._context_engine.reset()
        self._recommender.reset_session()
        if self._config.audio.recording_enabled:
            self._start_optional_recorder(session_id)
        if self._db is not None:
            try:
                self._db.create_session(
                    session_id=session_id,
                    started_at=time.time(),
                    pack_id=self._selected_pack_id(),
                    session_language=language,
                )
            except (OSError, sqlite3.Error, RuntimeError, ValueError) as exc:
                _LOGGER.warning("Failed to create DB session: %s", exc, exc_info=True)
                self._runtime_error_signal.emit(f"Storage error: {exc}")
        self._start_asr_async(session_id, language)

    def _start_optional_recorder(self, session_id: str) -> None:
        self._stop_optional_recorder()
        rec_dir = self._data_dir / "recordings" / session_id
        recorder = SessionAudioRecorder(
            output_dir=rec_dir,
            sample_rate=self._config.audio.sample_rate,
        )
        recorder.start()
        self._recorder = recorder

    def _stop_optional_recorder(self) -> None:
        if self._recorder is not None:
            self._recorder.close()
            self._recorder = None

    def _end_current_session(self) -> None:
        self._stop_optional_recorder()
        if self._db is not None and self._current_session_id is not None:
            try:
                self._db.end_session(self._current_session_id, ended_at=time.time())
            except (OSError, sqlite3.Error, RuntimeError, ValueError) as exc:
                _LOGGER.warning("Failed to mark session ended: %s", exc, exc_info=True)
        self._current_session_id = None

    def _start_listening(self) -> None:
        if not self._manifest_result.listening_allowed:
            self._show_manifest_error_dialog()
            return
        self._session_active = True
        self._transcript_manager.clear()
        self._clear_frame_queues()
        self._privacy_reminder.setVisible(True)
        self._capture_manager.set_devices(
            self._audio_panel.selected_input_device(),
            self._audio_panel.selected_output_device(),
        )
        self._capture_manager.start()
        self._audio_panel.set_listening_state(True)
        self._overlay.set_listening_state(True)
        self.statusBar().showMessage("Loading speech models (VAD + Vosk)...")
        self._begin_new_session(self._selected_language())

    def _start_asr_async(self, session_id: str, language: str) -> None:
        self._asr_session_gen += 1
        expected_gen = self._asr_session_gen

        def _loader() -> None:
            try:
                if expected_gen != self._asr_session_gen or not self._session_active:
                    return
                self._asr_manager.start(session_id=session_id, language=language)
                self._asr_ready_signal.emit(
                    True, f"Listening ({language})", expected_gen
                )
            except Exception as exc:
                self._asr_ready_signal.emit(
                    False, f"ASR unavailable ({type(exc).__name__})", expected_gen
                )

        threading.Thread(target=_loader, name="occi-asr-loader", daemon=True).start()

    def _on_asr_started(self, ok: bool, message: str, gen: int) -> None:
        if gen != self._asr_session_gen or not self._session_active:
            if ok and gen == self._asr_session_gen:
                self._asr_manager.stop()
            return
        self.statusBar().showMessage(message)
        if not ok:
            QMessageBox.warning(self, "OCCI — Speech Recognition Error", message)

    def _on_runtime_error(self, message: str) -> None:
        self._session_error_count += 1
        self.statusBar().showMessage(message)
        self._refresh_status_row()

    def _stop_listening(self) -> None:
        with self._session_lifecycle_lock:
            self._session_active = False
            self._asr_session_gen += 1
            self._capture_manager.stop()
            self._asr_manager.stop()
            self._end_current_session()
        self._privacy_reminder.setVisible(False)
        self._audio_panel.set_listening_state(False)
        self._overlay.set_listening_state(False)
        self.statusBar().showMessage("Stopped listening.")

    def _clear_frame_queues(self) -> None:
        for q in (self._you_frame_queue, self._other_frame_queue):
            while not q.empty():
                try:
                    q.get_nowait()
                except queue.Empty:
                    break

    def _on_devices_changed(
        self,
        input_device: str | None,
        output_device: str | None,
    ) -> None:
        self._capture_manager.set_devices(input_device, output_device)

    def open_settings_dialog(self) -> None:
        """Open the settings dialog and persist/apply changes on acceptance."""
        dialog = SettingsDialog(self._config, parent=self)
        if dialog.exec() != SettingsDialog.DialogCode.Accepted:
            return

        updated = dialog.build_updated_config()
        old_llm_sig = (
            self._config.llm.active_profile,
            self._config.llm.custom_model_path,
            self._config.llm.get_active_profile().n_ctx,
            self._config.llm.get_active_profile().n_threads,
            self._config.low_memory_mode,
        )
        new_llm_sig = (
            updated.llm.active_profile,
            updated.llm.custom_model_path,
            updated.llm.get_active_profile().n_ctx,
            updated.llm.get_active_profile().n_threads,
            updated.low_memory_mode,
        )

        self._config = updated
        save_user_config(updated, user_path=self._data_dir / "user_config.yaml")

        self._audio_panel.refresh_devices(
            preferred_input=updated.audio.input_device,
            preferred_output=updated.audio.output_device,
        )
        self._capture_manager.set_devices(
            updated.audio.input_device,
            updated.audio.output_device,
        )
        self._update_recording_banner()
        self._apply_theme_to_windows()
        self._bind_hotkeys()

        if old_llm_sig != new_llm_sig:
            self._llm_engine.unload()
            self._llm_engine = self._build_llm_engine(updated)
            self._recommender._llm = self._llm_engine
            self._start_llm_load_async()

        self.statusBar().showMessage("Settings saved.", 3000)

    def open_history_dialog(self) -> None:
        """Open the encrypted session history browser."""
        if self._db is None:
            QMessageBox.information(self, "History", "Local database is unavailable.")
            return
        dialog = HistoryViewDialog(self._db, parent=self)
        dialog.exec()

    def open_voice_setup_dialog(self) -> None:
        """Open the interactive microphone & echo check wizard."""

        def _apply_dev(dev_name: str | None) -> None:
            if not dev_name:
                return
            self._config.audio.input_device = dev_name
            save_user_config(
                self._config,
                user_path=self._data_dir / "user_config.yaml",
            )
            self._audio_panel.refresh_devices(
                preferred_input=dev_name,
                preferred_output=self._config.audio.output_device,
            )
            self._capture_manager.set_devices(
                dev_name,
                self._config.audio.output_device,
            )

        dialog = VoiceSetupDialog(
            self._config.audio,
            on_apply_device=_apply_dev,
            parent=self,
        )
        dialog.exec()

    def delete_all_data_prompt(self) -> None:
        """Delete all saved encrypted sessions, suggestions, and optional recordings."""
        confirm = QMessageBox.warning(
            self,
            "Delete All Data",
            "This will permanently erase all saved transcripts, suggestions, and "
            "any optional audio recordings. Continue?",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
            QMessageBox.StandardButton.No,
        )
        if confirm != QMessageBox.StandardButton.Yes:
            return
        if self._session_active:
            self._stop_listening()
        self._transcript_manager.clear()
        self._context_engine.reset()
        self._recommender.reset_session()
        self._suggestion_panel.dismiss_current()
        self._overlay.set_suggestion(None)
        if self._db is not None:
            self._db.delete_all_data()
        rec_root = self._data_dir / "recordings"
        if rec_root.is_dir():
            shutil.rmtree(rec_root, ignore_errors=True)
        self.statusBar().showMessage("All local session data deleted.", 4000)

    def build_about_and_licences_dialog(self) -> QDialog:
        """Build the 'About and licences' dialog listing bundled notices & full texts."""
        dialog = QDialog(self)
        dialog.setWindowTitle("About and licences — OCCI")
        dialog.resize(740, 520)

        root = QVBoxLayout(dialog)
        lic_file = self._app_dir / "LICENSE"
        owner_notice = (
            lic_file.read_text(encoding="utf-8", errors="replace").strip()
            if lic_file.is_file()
            else "Copyright (c) 2026 <owner>. All rights reserved."
        )
        intro = QLabel(
            f"<b>OCCI v{__version__} — Offline Conversation Copilot</b><br>"
            f"{owner_notice}<br>"
            "100% offline: zero internet connections, zero cloud APIs, "
            "DPAPI-encrypted local storage.",
            dialog,
        )
        intro.setWordWrap(True)
        root.addWidget(intro)

        split = QSplitter(Qt.Orientation.Horizontal, dialog)
        list_widget = QListWidget(split)
        viewer = QTextEdit(split)
        viewer.setReadOnly(True)

        entries: list[tuple[str, Path]] = []
        if lic_file.is_file():
            entries.append(("OCCI LICENSE", lic_file))
        tp_file = self._app_dir / "THIRD_PARTY.md"
        if tp_file.is_file():
            entries.append(("THIRD_PARTY.md Summary", tp_file))
        lic_dir = self._app_dir / "licenses"
        if lic_dir.is_dir():
            for p in sorted(lic_dir.iterdir()):
                if p.is_file():
                    entries.append((p.name, p))

        for label, _path in entries:
            list_widget.addItem(label)

        def _on_row_changed(row: int) -> None:
            if 0 <= row < len(entries):
                viewer.setPlainText(
                    entries[row][1].read_text(encoding="utf-8", errors="replace")
                )

        list_widget.currentRowChanged.connect(_on_row_changed)
        if entries:
            list_widget.setCurrentRow(0)

        split.setStretchFactor(0, 1)
        split.setStretchFactor(1, 3)
        root.addWidget(split, stretch=1)

        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Close, dialog)
        buttons.rejected.connect(dialog.close)
        buttons.accepted.connect(dialog.close)
        root.addWidget(buttons)
        return dialog

    def show_about_dialog(self) -> None:
        """Open the 'About and licences' dialog listing OCCI and third-party licences."""
        dialog = self.build_about_and_licences_dialog()
        dialog.exec()

    def _format_guard_manifest_label(self) -> str:
        guard_label = (
            "Offline Guard: Active"
            if is_offline_guard_installed()
            else "Offline Guard: Inactive"
        )
        if self._manifest_result.pending_hash_files:
            manifest_label = f"Models: Verifying ({len(self._manifest_result.pending_hash_files)})..."
        elif self._manifest_result.ok:
            manifest_label = f"Models: OK ({self._manifest_result.verified_count})"
        else:
            manifest_label = "Models: Unverified"
        return f"{guard_label} | {manifest_label}"

    def verify_models_now(self) -> None:
        """Manually trigger full SHA-256 verification of all models from the Tools menu."""
        self.statusBar().showMessage("Verifying all model SHA-256 hashes...")
        self._guard_label.setText(
            f"{'Offline Guard: Active' if is_offline_guard_installed() else 'Offline Guard: Inactive'} | Models: Verifying..."
        )
        self._audio_panel.set_listening_allowed(
            False, "Full model verification is running."
        )
        self._start_manifest_verify_async(full_verify=True)

    def _start_manifest_verify_async(self, *, full_verify: bool) -> None:
        active_asr_path = getattr(
            self._config.asr.models,
            self._config.asr.session_language,
            self._config.asr.models.english,
        )
        active_llm_path = (
            self._config.llm.custom_model_path
            or self._config.llm.get_active_profile().model_path
        )
        required_prefixes = (
            None
            if full_verify
            else tuple(
                p
                for p in (self._config.vad.model_path, active_asr_path, active_llm_path)
                if p
            )
        )
        cache_file = self._data_dir / MANIFEST_CACHE_FILENAME

        def _worker() -> None:
            result = verify_manifest(
                app_dir=self._app_dir,
                cache_path=cache_file,
                required_prefixes=required_prefixes,
                full_verify=full_verify,
                defer_changed_hash=False,
            )
            if not self._closing:
                self._manifest_verify_signal.emit(result)

        threading.Thread(
            target=_worker, name="occi-manifest-verify", daemon=True
        ).start()

    def _on_manifest_verify_finished(self, result_obj: object) -> None:
        if not isinstance(result_obj, ManifestCheckResult):
            return
        self._manifest_result = result_obj
        self._guard_label.setText(self._format_guard_manifest_label())
        if result_obj.ok:
            self._audio_panel.set_listening_allowed(result_obj.listening_allowed)
            self.statusBar().showMessage(
                f"Models verified ({result_obj.verified_count} files; "
                f"{result_obj.hashed_count} hashed, {result_obj.cached_count} cached).",
                4000,
            )
        else:
            self._audio_panel.set_listening_allowed(False, result_obj.format_summary())
            self.statusBar().showMessage(
                "Model verification failed; listening disabled."
            )
            if self._show_startup_dialogs:
                self._show_manifest_error_dialog()

    def _show_pack_warnings_dialog(self) -> None:
        QMessageBox.warning(
            self,
            "OCCI — Knowledge Pack Warnings",
            "Some knowledge pack files could not be loaded and were skipped:\n\n"
            + "\n".join(self._pack_load_result.warnings[:10]),
        )

    def _show_manifest_error_dialog(self) -> None:
        QMessageBox.critical(
            self,
            "OCCI — Model Verification Failed",
            self._manifest_result.format_summary(),
        )

    def closeEvent(self, event: QCloseEvent) -> None:
        """Ensure background threads, overlay, and SQLite database close cleanly."""
        self._closing = True
        self._session_active = False
        self._metrics_timer.stop()
        self._overlay.close()
        self._capture_manager.stop()
        self._asr_manager.stop()
        self._recommender.stop()
        self._llm_engine.unload()
        self._end_current_session()
        if self._retention_scheduler is not None:
            self._retention_scheduler.stop()
        if self._db is not None:
            self._db.close()
        self._retriever.close()
        super().closeEvent(event)
