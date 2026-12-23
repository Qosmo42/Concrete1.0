"""Unit tests for M6 desktop UI: suggestion panel, overlay, settings, history, monitor, and hotkeys."""

from __future__ import annotations

import os
import time
from pathlib import Path

import numpy as np

from occi.audio.recorder import SessionAudioRecorder
from occi.config import load_config, save_user_config
from occi.events import AudioFrame, Suggestion, Utterance
from occi.intelligence.output_schema import UNVERIFIED_NUMBER_WARNING
from occi.intelligence.recommender import StageTimings
from occi.storage.db import OcciDatabase
from occi.system.model_manifest import ManifestCheckResult
from occi.system.monitor import ProcessMonitor


def _ensure_qt():
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from PySide6.QtWidgets import QApplication

    return QApplication.instance() or QApplication([])


def test_process_monitor_reports_cpu_and_ram() -> None:
    """ProcessMonitor returns bounded CPU % and parent/worker RSS & private memory MB."""
    mon = ProcessMonitor()
    stats = mon.sample()
    assert 0.0 <= stats.cpu_percent <= 100.0
    assert stats.ram_mb > 5.0
    assert stats.parent_rss_mb > 5.0
    assert stats.worker_rss_mb >= 0.0
    assert stats.total_private_mb >= stats.parent_private_mb >= 0.0


def test_suggestion_panel_copy_pin_dismiss_and_unverified_warning() -> None:
    """SuggestionPanel displays suggestions, locks when pinned, copies, and dismisses."""
    app = _ensure_qt()
    from PySide6.QtWidgets import QApplication

    from occi.ui.suggestion_panel import SuggestionPanel

    panel = SuggestionPanel()
    copied_ids: list[str] = []
    dismissed: list[Suggestion] = []
    panel.copy_clicked.connect(copied_ids.append)
    panel.dismiss_clicked.connect(dismissed.append)

    sug1 = Suggestion(
        id="sug-1",
        utterance_id="utt-1",
        should_suggest=True,
        intent="pricing_concern",
        suggested_reply="Our fee is 999 rupees after checking eligibility.",
        reason="Addresses pricing concern.",
        strategy="handle_objection",
        confidence="medium",
        card_ids_used=["sales-price-001"],
        needs_info="Verify fee schedule",
        topic="Pricing",
        has_unverified_numbers=True,
        unverified_numbers=["999"],
    )
    assert (
        panel.show_suggestion(sug1, StageTimings(utterance_id="utt-1", total_ms=42.0))
        is True
    )
    assert UNVERIFIED_NUMBER_WARNING in panel._warning_badge.text()
    assert not panel._warning_badge.isHidden()
    assert "sales-price-001" in panel._cards_badge.toolTip()

    # Copy puts text on clipboard and emits copy_clicked.
    panel._copy_btn.click()
    assert copied_ids == ["sug-1"]
    assert QApplication.clipboard().text() == sug1.suggested_reply

    # Pin blocks incoming replacement suggestion.
    panel._pin_btn.setChecked(True)
    assert panel.is_pinned is True
    sug2 = Suggestion(
        id="sug-2",
        utterance_id="utt-2",
        should_suggest=True,
        intent="product_inquiry",
        suggested_reply="Another reply",
        reason="Other reason",
        strategy="explain_value",
        confidence="high",
        card_ids_used=["sales-inq-001"],
    )
    assert panel.show_suggestion(sug2) is False
    assert (
        panel.current_suggestion is not None and panel.current_suggestion.id == "sug-1"
    )

    # Dismiss clears pinned suggestion and emits signal.
    panel._dismiss_btn.click()
    assert len(dismissed) == 1 and dismissed[0].id == "sug-1"
    assert panel.current_suggestion is None
    panel.close()
    app.processEvents()


def test_compact_overlay_and_settings_dialog_and_history_view(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """Overlay, SettingsDialog, and HistoryViewDialog operate cleanly offscreen."""
    app = _ensure_qt()
    monkeypatch.setattr("occi.ui.settings_dialog.list_input_devices", lambda: [])
    monkeypatch.setattr("occi.ui.settings_dialog.list_loopback_devices", lambda: [])

    from occi.ui.history_view import HistoryViewDialog, format_session_export_text
    from occi.ui.overlay import CompactOverlay
    from occi.ui.settings_dialog import SettingsDialog

    overlay = CompactOverlay()
    overlay.set_listening_state(True)
    assert "LISTENING" in overlay._badge.text()
    overlay.set_suggestion(
        Suggestion(
            id="s-ov",
            utterance_id="u-ov",
            should_suggest=True,
            intent="other",
            suggested_reply="Say this concisely.",
            reason="Test",
            strategy="acknowledge_and_clarify",
            confidence="high",
        )
    )
    assert overlay._reply_label.text() == "Say this concisely."
    overlay.close()

    # Settings dialog: toggle recording ON -> persistent warning visible; save & reload config.
    cfg = load_config()
    dlg = SettingsDialog(cfg)
    assert dlg._recording_warn.isHidden()
    dlg._recording_chk.setChecked(True)
    assert not dlg._recording_warn.isHidden()
    dlg._theme_combo.setCurrentIndex(1)  # Light
    dlg._retention_spin.setValue(14)
    updated = dlg.build_updated_config()
    assert updated.audio.recording_enabled is True
    assert updated.ui.theme == "light"
    assert updated.storage.retention_days == 14

    saved_path = save_user_config(updated, user_path=tmp_path / "user_config.yaml")
    reloaded = load_config(user_path=saved_path)
    assert reloaded.ui.theme == "light"
    assert reloaded.storage.retention_days == 14
    dlg.close()

    # History view: create session, view decrypted text, export text, delete session.
    db = OcciDatabase(tmp_path / "occi.db")
    try:
        db.create_session(
            "h1",
            started_at=time.time() - 60,
            pack_id="sales",
            session_language="english",
        )
        db.add_utterance(
            Utterance(
                id="hu1",
                session_id="h1",
                speaker="other",
                start_time=1.0,
                end_time=2.5,
                text="Annual fee seems high",
                normalized_text="Annual fee seems high",
                language="english",
                is_final=True,
            )
        )
        db.add_suggestion(
            suggestion_id="hs1",
            session_id="h1",
            utterance_id="hu1",
            payload={
                "intent": "pricing_concern",
                "suggested_reply": "First year is free.",
                "reason": "Waiver",
            },
            shown_at=time.time(),
            action="copied",
        )
        db.end_session("h1", ended_at=time.time())

        export_txt = format_session_export_text(db.list_sessions()[0], db)
        assert "Annual fee seems high" in export_txt
        assert "First year is free." in export_txt

        hist = HistoryViewDialog(db)
        assert hist._session_list.count() == 1
        assert "Annual fee seems high" in hist._detail_view.toPlainText()
        db.delete_session("h1")
        hist.reload_sessions()
        assert hist._session_list.count() == 0
        hist.close()
    finally:
        db.close()
    app.processEvents()


def test_main_window_m6_hotkeys_overlay_and_optional_recorder(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """MainWindow binds hotkeys, toggles overlay, refreshes CPU/RAM, and writes WAV only when enabled."""
    app = _ensure_qt()
    monkeypatch.setattr("occi.ui.audio_panel.list_input_devices", lambda: [])
    monkeypatch.setattr("occi.ui.audio_panel.list_loopback_devices", lambda: [])

    from occi.ui.main_window import MainWindow

    cfg = load_config()
    manifest = ManifestCheckResult(
        ok=False,
        listening_allowed=False,
        manifest_path=tmp_path / "MANIFEST.json",
        errors=["Test"],
    )
    window = MainWindow(
        config=cfg,
        manifest_result=manifest,
        show_startup_dialogs=False,
        data_dir=tmp_path,
    )
    window.show()
    # 4 hotkeys bound on MainWindow + 4 on CompactOverlay = 8 shortcuts
    assert len(window._shortcuts) == 8
    window._refresh_status_row()
    assert "RAM:" in window._status_row_label.text()

    assert not window._overlay.isVisible()
    window.toggle_overlay()
    assert window._overlay.isVisible()
    window.toggle_overlay()
    assert not window._overlay.isVisible()
    window.close()
    app.processEvents()

    # Optional SessionAudioRecorder writes clean WAV files when explicitly enabled.
    rec_dir = tmp_path / "rec"
    rec = SessionAudioRecorder(rec_dir, sample_rate=16000)
    rec.start()
    rec.write_frame(
        AudioFrame(speaker="you", pcm16=np.zeros(512, dtype=np.int16), timestamp_s=0.0)
    )
    rec.close()
    assert (rec_dir / "you.wav").exists()
    assert (rec_dir / "other.wav").exists()


def test_p1_readable_streaming_and_timeout_keeps_existing_card(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """UI never shows raw JSON while streaming and preserves the on-screen card on timeout."""
    app = _ensure_qt()
    monkeypatch.setattr("occi.ui.audio_panel.list_input_devices", lambda: [])
    monkeypatch.setattr("occi.ui.audio_panel.list_loopback_devices", lambda: [])

    from occi.system.timing import TimingRecorder
    from occi.ui.main_window import MainWindow
    from occi.ui.suggestion_panel import CHECKING_REPLY_PLACEHOLDER, SuggestionPanel

    panel = SuggestionPanel()
    panel.append_stream_token('{"should_suggest": true, ')
    assert panel._reply_box.toPlainText() == CHECKING_REPLY_PLACEHOLDER
    panel.append_stream_token(
        '"intent": "pricing_concern", "suggested_reply": "I under'
    )
    assert panel._reply_box.toPlainText() == CHECKING_REPLY_PLACEHOLDER
    assert "I under" not in panel._reply_box.toPlainText()
    assert "{" not in panel._reply_box.toPlainText()
    assert "Streaming:" not in panel._reply_box.toPlainText()
    panel.append_stream_token('stand.", "reason": "Keep hidden"}')
    assert panel._reply_box.toPlainText() == CHECKING_REPLY_PLACEHOLDER
    panel.close()

    # MainWindow keeps existing card on screen and records timeout_count in timings.csv.
    cfg = load_config()
    manifest = ManifestCheckResult(
        ok=True,
        listening_allowed=True,
        manifest_path=tmp_path / "MANIFEST.json",
        errors=[],
    )
    window = MainWindow(
        config=cfg,
        manifest_result=manifest,
        show_startup_dialogs=False,
        data_dir=tmp_path,
    )
    first_card = Suggestion(
        id="s-keep",
        utterance_id="u-1",
        should_suggest=True,
        intent="existing_product_objection",
        suggested_reply="Keep this existing card reply on screen.",
        reason="Original card reason",
        strategy="discover_needs",
        confidence="high",
        card_ids_used=["sales-obj-001"],
    )
    window._on_suggestion_received(
        first_card,
        StageTimings(utterance_id="u-1", retrieval_done_s=1.0, llm_complete_s=1.1),
    )
    assert (
        window._suggestion_panel._reply_box.toPlainText() == first_card.suggested_reply
    )

    # Simulate timeout during next utterance stream after checking placeholder overwrote box.
    window._on_stream_token("")
    assert (
        window._suggestion_panel._reply_box.toPlainText() == CHECKING_REPLY_PLACEHOLDER
    )
    timeout_fallback = Suggestion(
        id="s-fb",
        utterance_id="u-2",
        should_suggest=True,
        intent="other",
        suggested_reply="Do not replace existing card.",
        reason="Timed out",
        strategy="acknowledge_and_clarify",
        confidence="low",
        card_ids_used=["sales-inq-001"],
    )
    window._on_suggestion_received(
        timeout_fallback,
        StageTimings(
            utterance_id="u-2",
            retrieval_done_s=1.0,
            llm_complete_s=31.0,
            used_cards_only=True,
            timed_out=True,
            timeout_count=1,
        ),
    )
    assert (
        window._suggestion_panel._reply_box.toPlainText() == first_card.suggested_reply
    )
    loaded_rows = TimingRecorder.load_csv(tmp_path / "logs" / "timings.csv")
    assert len(loaded_rows) == 2
    assert loaded_rows[1].timeout_count == 1
    window.close()
    app.processEvents()


def test_fix1_ui_replaces_card_stage_with_ai_stage_in_place(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """Fix 1 UI: renders stage='card' instantly, replaces in place with stage='ai', keeps card on error/pin."""
    app = _ensure_qt()
    monkeypatch.setattr("occi.ui.audio_panel.list_input_devices", lambda: [])
    monkeypatch.setattr("occi.ui.audio_panel.list_loopback_devices", lambda: [])

    from occi.system.timing import TimingRecorder
    from occi.ui.main_window import MainWindow

    cfg = load_config()
    manifest = ManifestCheckResult(
        ok=True,
        listening_allowed=True,
        manifest_path=tmp_path / "MANIFEST.json",
        errors=[],
    )
    window = MainWindow(
        config=cfg,
        manifest_result=manifest,
        show_startup_dialogs=False,
        data_dir=tmp_path,
    )
    panel = window._suggestion_panel
    overlay = window._overlay

    t0 = time.perf_counter()
    card_sug = Suggestion(
        id="fix1-c1",
        utterance_id="utt-f1",
        should_suggest=True,
        intent="pricing_concern",
        suggested_reply="Instant card reply about no joining fee.",
        reason="Instant card: Customer objects to annual fee",
        strategy="handle_objection",
        confidence="low",
        card_ids_used=["sales-price-001"],
        stage="card",
    )
    window._on_suggestion_received(
        card_sug,
        StageTimings(
            utterance_id="utt-f1",
            eot_detected_s=t0 - 0.005,
            retrieval_done_s=t0,
            card_shown_s=t0,
            card_shown_ms=5.0,
        ),
    )
    assert panel._reply_box.toPlainText() == card_sug.suggested_reply
    assert overlay._reply_label.text() == card_sug.suggested_reply

    ai_sug = Suggestion(
        id="fix1-a1",
        utterance_id="utt-f1",
        should_suggest=True,
        intent="pricing_concern",
        suggested_reply="AI refined reply tailored to customer budget.",
        reason="Handles fee objection",
        strategy="handle_objection",
        confidence="high",
        card_ids_used=["sales-price-001"],
        stage="ai",
    )
    window._on_suggestion_received(
        ai_sug,
        StageTimings(
            utterance_id="utt-f1",
            eot_detected_s=t0 - 0.005,
            retrieval_done_s=t0,
            llm_first_token_s=t0 + 0.02,
            llm_complete_s=t0 + 0.05,
        ),
    )
    assert panel._reply_box.toPlainText() == ai_sug.suggested_reply
    assert overlay._reply_label.text() == ai_sug.suggested_reply
    assert "✨ refined" in panel._refined_badge.text()

    # Failure after Stage-1 keeps card visible cleanly.
    panel.dismiss_current()
    card2 = Suggestion(
        id="fix1-c2",
        utterance_id="utt-f2",
        should_suggest=True,
        intent="product_inquiry",
        suggested_reply="Keep this card if AI fails.",
        reason="Instant card",
        strategy="explain_value",
        confidence="low",
        card_ids_used=["sales-inq-001"],
        stage="card",
    )
    window._on_suggestion_received(
        card2,
        StageTimings(utterance_id="utt-f2", retrieval_done_s=time.perf_counter()),
    )
    window._on_suggestion_received(
        card2,
        StageTimings(
            utterance_id="utt-f2",
            retrieval_done_s=time.perf_counter(),
            used_cards_only=True,
        ),
    )
    assert panel._reply_box.toPlainText() == card2.suggested_reply

    rows = TimingRecorder.load_csv(tmp_path / "logs" / "timings.csv")
    assert len(rows) == 2
    assert rows[0].card_shown_ms < rows[0].refined_shown_ms
    window.close()
    app.processEvents()


def test_r11_main_window_survives_portaudio_oserror(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """Item 11: MainWindow opens offscreen and keeps cards working if PyAudio raises OSError."""
    app = _ensure_qt()

    def _raise_portaudio() -> None:
        raise OSError("PortAudio host error -9996")

    monkeypatch.setattr("occi.audio.devices.pyaudio.PyAudio", _raise_portaudio)

    from occi.ui.main_window import MainWindow

    cfg = load_config()
    manifest = ManifestCheckResult(
        ok=True,
        listening_allowed=True,
        manifest_path=tmp_path / "MANIFEST.json",
        errors=[],
    )
    window = MainWindow(
        config=cfg,
        manifest_result=manifest,
        show_startup_dialogs=False,
        data_dir=tmp_path,
    )
    try:
        window.show()
        assert window._audio_panel._listen_button.isEnabled() is False
        assert (
            "No audio devices available. Cards and Suggest now still work."
            in window._audio_panel._you_status_label.text()
        )
        assert not window._audio_panel._retry_btn.isHidden()
        assert window._audio_panel._mic_combo.count() >= 2

        # Retry button re-scans audio and recovers once a mic/output appears.
        from occi.audio.devices import AudioDeviceInfo

        recovered_mic = AudioDeviceInfo(
            index=0,
            name="USB Headset Mic",
            max_input_channels=1,
            max_output_channels=0,
            default_sample_rate=16000.0,
            host_api_name="Windows WASAPI",
            is_loopback=False,
            is_default=True,
        )
        monkeypatch.setattr(
            "occi.ui.audio_panel.list_input_devices", lambda: [recovered_mic]
        )
        monkeypatch.setattr("occi.ui.audio_panel.list_loopback_devices", lambda: [])
        window._audio_panel._retry_btn.click()
        assert window._audio_panel._listen_button.isEnabled() is True
        assert window._audio_panel._retry_btn.isHidden()
        assert "Microphone: Idle" in window._audio_panel._you_status_label.text()

        # Suggest now + cards still render cleanly without audio hardware.
        utt = Utterance(
            id="r11-u1",
            session_id="s-r11",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="What is the annual fee on this card?",
            normalized_text="What is the annual fee on this card?",
            language="english",
            is_final=True,
        )
        window._recommender.suggest_now([utt])
        window._suggestion_panel.show_suggestion(
            Suggestion(
                id="r11-s1",
                utterance_id="r11-u1",
                should_suggest=True,
                intent="pricing_concern",
                suggested_reply="Let me share our fee waiver rules.",
                reason="Card reply",
                strategy="handle_objection",
                confidence="high",
                card_ids_used=["sales-price-001"],
                stage="card",
            )
        )
        assert "fee waiver" in window._suggestion_panel._reply_box.toPlainText()
    finally:
        window.close()
        app.processEvents()


def test_r12_worker_process_crash_card_survives_and_restarts_once(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """Item 12: Killing the spawned LLM worker mid-generation preserves the instant card, keeps MainWindow alive, shows 'AI stopped, cards only', and restarts once."""
    import os
    import signal

    from occi.intelligence.process_llm import ProcessLlmEngine
    from occi.ui.main_window import MainWindow

    app = _ensure_qt()
    monkeypatch.setattr("occi.ui.audio_panel.list_input_devices", lambda: [])
    monkeypatch.setattr("occi.ui.audio_panel.list_loopback_devices", lambda: [])

    cfg = load_config()
    manifest = ManifestCheckResult(
        ok=False,
        listening_allowed=False,
        manifest_path=tmp_path / "MANIFEST.json",
        errors=["Test"],
    )

    def _test_worker_engine(
        _self,
        cfg_arg,
    ) -> ProcessLlmEngine:
        return ProcessLlmEngine(
            cfg_arg.llm,
            app_dir=Path(".").resolve(),
            allow_loopback=cfg_arg.system.allow_loopback,
            on_worker_status=lambda msg: _self._llm_ready_signal.emit(False, msg),
            on_worker_restarted=lambda ok, detail: _self._llm_ready_signal.emit(
                ok, detail
            ),
            worker_factory_path="tests.fixtures.fake_llm_worker:make_fake_worker_backend",
        )

    monkeypatch.setattr(MainWindow, "_build_llm_engine", _test_worker_engine)

    window = MainWindow(
        config=cfg,
        manifest_result=manifest,
        show_startup_dialogs=False,
        data_dir=tmp_path,
    )
    try:
        window.show()
        deadline = time.monotonic() + 10.0
        while not window._llm_engine.is_loaded and time.monotonic() < deadline:
            app.processEvents()
            time.sleep(0.02)
        assert window._llm_engine.is_loaded is True
        first_pid = window._llm_engine.worker_pid
        assert first_pid is not None and first_pid != os.getpid()

        # Verify MainWindow did NOT load any in-process Llama model twice.
        assert isinstance(window._llm_engine, ProcessLlmEngine)

        # Trigger a turn whose prompt instructs the fake worker to crash mid-generation.
        utt = Utterance(
            id="r12-u1",
            session_id="s-r12",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="What is the annual fee? KILL_ME_MID_GEN",
            normalized_text="What is the annual fee? KILL_ME_MID_GEN",
            language="english",
            is_final=True,
        )
        window._recommender.suggest_now([utt])

        # Wait until instant card appears AND worker dies + sets status 'AI stopped, cards only'.
        crash_deadline = time.monotonic() + 10.0
        saw_stopped_status = False
        while time.monotonic() < crash_deadline:
            app.processEvents()
            if "AI stopped, cards only" in window.statusBar().currentMessage():
                saw_stopped_status = True
            if (
                saw_stopped_status
                and window._suggestion_panel.current_suggestion is not None
                and window._llm_engine.is_loaded
                and window._llm_engine.worker_pid != first_pid
            ):
                break
            time.sleep(0.02)

        assert saw_stopped_status is True
        assert window._suggestion_panel.current_suggestion is not None
        assert window._suggestion_panel._reply_box.toPlainText().strip() != ""
        restarted_pid = window._llm_engine.worker_pid
        assert restarted_pid is not None and restarted_pid != first_pid

        # A second crash must NOT spawn yet another worker ('restart it once').
        os.kill(restarted_pid, getattr(signal, "SIGKILL", signal.SIGTERM))
        second_deadline = time.monotonic() + 4.0
        while time.monotonic() < second_deadline:
            app.processEvents()
            window._llm_engine.poll_health()
            if (
                "AI stopped, cards only"
                in window._suggestion_panel._ai_status_label.text()
            ):
                break
            time.sleep(0.02)
        time.sleep(0.4)
        app.processEvents()
        assert window._llm_engine.worker_pid is None
        assert window._llm_engine.is_loaded is False
        assert (
            "AI stopped, cards only" in window._suggestion_panel._ai_status_label.text()
        )

        # P1.3: About and licences dialog opens offscreen and lists repo + third-party licences.
        about_dlg = window.build_about_and_licences_dialog()
        assert "About and licences" in about_dlg.windowTitle()
        help_actions = [
            a.text()
            for a in window.menuBar().actions()[-1].menu().actions()  # type: ignore[union-attr]
        ]
        assert "About and licences" in help_actions
        about_dlg.close()

        # P3.6: Tools menu includes 'Verify models now'.
        tools_actions = [
            a.text()
            for a in window.menuBar().actions()[1].menu().actions()  # type: ignore[union-attr]
        ]
        assert "Verify models now" in tools_actions
    finally:
        window.close()
        app.processEvents()


def test_p36_deferred_background_manifest_verification_enables_listening(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """P3.6: deferred/unverified start keeps listening disabled until background verify passes."""
    from occi.audio.devices import AudioDeviceInfo
    from occi.ui.main_window import MainWindow
    from tools.build_manifest import build_manifest

    app = _ensure_qt()
    fake_mic = AudioDeviceInfo(
        index=0,
        name="Mock Mic",
        max_input_channels=1,
        max_output_channels=0,
        default_sample_rate=16000.0,
        host_api_name="Windows WASAPI",
        is_loopback=False,
        is_default=True,
    )
    fake_out = AudioDeviceInfo(
        index=1,
        name="Mock Out",
        max_input_channels=0,
        max_output_channels=2,
        default_sample_rate=48000.0,
        host_api_name="Windows WASAPI",
        is_loopback=True,
        is_default=True,
    )
    monkeypatch.setattr("occi.ui.audio_panel.list_input_devices", lambda: [fake_mic])
    monkeypatch.setattr("occi.ui.audio_panel.list_loopback_devices", lambda: [fake_out])
    monkeypatch.setattr(MainWindow, "_start_llm_load_async", lambda _self: None)

    app_root = tmp_path / "app"
    model_file = app_root / "models" / "silero_vad.onnx"
    model_file.parent.mkdir(parents=True)
    model_file.write_bytes(b"vad-test-bytes")
    build_manifest(app_dir=app_root)

    cfg = load_config()
    cfg.llm.profiles["normal"].model_path = "models/silero_vad.onnx"
    cfg.asr.models.english = "models/silero_vad.onnx"

    import occi.system.model_manifest as mm

    initial = mm.verify_manifest(
        app_dir=app_root,
        cache_path=tmp_path / mm.MANIFEST_CACHE_FILENAME,
        required_prefixes=("models/silero_vad.onnx",),
        defer_changed_hash=True,
    )
    assert initial.listening_allowed is False
    assert initial.pending_hash_files == ["models/silero_vad.onnx"]

    initial_hold = ManifestCheckResult(
        ok=True,
        listening_allowed=False,
        manifest_path=initial.manifest_path,
        pending_hash_files=[],
    )
    window = MainWindow(
        config=cfg,
        manifest_result=initial_hold,
        show_startup_dialogs=False,
        data_dir=tmp_path,
    )
    try:
        window._app_dir = app_root
        assert window._audio_panel._listen_button.isEnabled() is False
        window.verify_models_now()
        deadline = time.monotonic() + 5.0
        while (
            not window._audio_panel._listen_button.isEnabled()
            and time.monotonic() < deadline
        ):
            app.processEvents()
            time.sleep(0.02)
        assert window._manifest_result.ok is True
        assert window._manifest_result.listening_allowed is True
        assert window._audio_panel._listen_button.isEnabled() is True
        assert "Models: OK" in window._guard_label.text()
        assert (tmp_path / mm.MANIFEST_CACHE_FILENAME).is_file()
    finally:
        window.close()
        app.processEvents()


def test_p37_unwritable_database_opens_main_window_without_crash(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """P3.7: Database OSError at startup degrades gracefully to history-off mode without crashing."""
    from occi.ui.main_window import MainWindow

    app = _ensure_qt()
    monkeypatch.setattr("occi.ui.audio_panel.list_input_devices", lambda: [])
    monkeypatch.setattr("occi.ui.audio_panel.list_loopback_devices", lambda: [])
    monkeypatch.setattr(MainWindow, "_start_llm_load_async", lambda _self: None)
    monkeypatch.setattr(
        "occi.ui.main_window.OcciDatabase",
        lambda _path: (_ for _ in ()).throw(PermissionError("Read-only filesystem")),
    )

    cfg = load_config()
    manifest = ManifestCheckResult(
        ok=True,
        listening_allowed=True,
        manifest_path=tmp_path / "MANIFEST.json",
    )
    window = MainWindow(
        config=cfg,
        manifest_result=manifest,
        show_startup_dialogs=False,
        data_dir=tmp_path,
    )
    try:
        window.show()
        assert window._db is None
        assert not window._audio_panel._retry_btn.isHidden()
    finally:
        window.close()
        app.processEvents()


def test_p54_suggestion_presentation_controller_pure_python() -> None:
    """P5.4: SuggestionPresentationController tracks card latency and fallback notes without Qt."""
    from occi.events import FallbackReason
    from occi.ui.suggestion_controller import SuggestionPresentationController

    ctrl = SuggestionPresentationController(max_cached_cards=4)
    tim = StageTimings(
        utterance_id="ctrl-1",
        eot_detected_s=100.0,
        asr_final_s=100.01,
        retrieval_done_s=100.02,
        llm_first_token_s=100.2,
        llm_complete_s=100.5,
        used_cards_only=False,
        fallback_reason=FallbackReason.UNVERIFIED_NUMBER,
    )
    ms = ctrl.record_instant_card_shown("ctrl-1", tim, now_s=100.05)
    assert abs(ms - 50.0) < 0.2
    popped = ctrl.pop_card_shown_timestamp("ctrl-1")
    assert popped == 100.05
    sug = Suggestion(
        id="s-ctrl",
        utterance_id="ctrl-1",
        should_suggest=True,
        intent="pricing_concern",
        suggested_reply="Card reply",
        reason="AI reply hidden: it contained a figure not in the cards.",
        strategy="handle_objection",
        confidence="low",
    )
    assert "AI reply hidden" in ctrl.card_fallback_note(sug, tim)
    rec = ctrl.build_timing_record(sug, tim, ui_shown_s=100.51, prior_card_s=popped)
    assert abs(rec.card_shown_ms - 50.0) < 0.2
    assert rec.fallback_reason == "unverified_number"
