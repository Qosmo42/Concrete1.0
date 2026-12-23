"""Hermetic tests for AudioFlow v0.7 Wispr-First experience, strict local mode, and persistence."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest
import soundfile as sf

from audioflow.config import AppConfig, load_config, save_user_settings
from audioflow.devices import AudioDeviceInfo
from audioflow.gui import AudioFlowApp
from audioflow.meeting_detector import MeetingCandidate
from audioflow.providers import ASRProviderMode, ASRProviderRouter
from audioflow.recorder import RecordingResult
from audioflow.session_manager import SessionManager, SessionState
from audioflow.transcriber import OfflineTranscriber
from audioflow.wispr_control import (
    WisprCapabilities,
    detect_wispr_desktop_app,
    open_wispr_flow,
)
from audioflow.wispr_mcp import (
    WisprAuthRequiredError,
    _preserve_refresh_token_if_omitted,
    _unwrap_auth_error,
)


class _StubRecorder:
    def __init__(self, mic_samples: np.ndarray, sys_samples: np.ndarray) -> None:
        self._mic_samples = mic_samples
        self._sys_samples = sys_samples
        self._recording = False
        self._session_dir: Path | None = None

    @property
    def is_recording(self) -> bool:
        return self._recording

    def get_levels(self) -> tuple[float, float]:
        return (0.1, 0.1) if self._recording else (0.0, 0.0)

    def get_elapsed_seconds(self) -> float:
        return 1.0 if self._recording else 0.0

    def start(self, session_dir: Path, **kwargs: object) -> tuple[AudioDeviceInfo, AudioDeviceInfo]:
        self._session_dir = session_dir
        self._recording = True
        sf.write(str(session_dir / "microphone.wav"), self._mic_samples, 16000, subtype="PCM_16")
        sf.write(str(session_dir / "system_audio.wav"), self._sys_samples, 16000, subtype="PCM_16")
        return (
            AudioDeviceInfo(0, "Stub Mic", 1, 16000, False, True),
            AudioDeviceInfo(1, "Stub Loopback", 1, 16000, True, True),
        )

    def stop(self) -> RecordingResult:
        assert self._session_dir is not None
        self._recording = False
        now = datetime.now(UTC)
        return RecordingResult(
            session_dir=self._session_dir,
            mic_wav_path=self._session_dir / "microphone.wav",
            system_wav_path=self._session_dir / "system_audio.wav",
            started_at=now - timedelta(seconds=1),
            ended_at=now,
            duration_seconds=1.0,
            mic_device_name="Stub Mic",
            loopback_device_name="Stub Loopback",
            mic_sample_rate=16000,
            loopback_sample_rate=16000,
            mic_channels=1,
            loopback_channels=1,
            mic_frames_written=len(self._mic_samples),
            loopback_frames_written=len(self._sys_samples),
            mic_dropped_chunks=0,
            loopback_dropped_chunks=0,
        )


def test_wispr_desktop_control_detection_and_launcher(tmp_path: Path) -> None:
    app_dir = tmp_path / "WisprFlow" / "app-1.6.1898"
    app_dir.mkdir(parents=True)
    exe_file = app_dir / "Wispr Flow.exe"
    exe_file.write_bytes(b"")

    caps = detect_wispr_desktop_app(
        local_app_data=tmp_path,
        url_scheme_check=lambda s: s == "wispr-flow",
    )
    assert caps.desktop_app_installed is True
    assert caps.desktop_exe_path == exe_file
    assert caps.url_scheme_registered is True
    assert caps.direct_recording_control_supported is False
    assert caps.direct_notetaker_open_supported is False
    assert caps.live_recording_status_supported is False
    assert caps.primary_action_label == "Open Wispr Flow"

    launched: list[str] = []
    ok, msg = open_wispr_flow(caps, launcher=launched.append)
    assert ok is True
    assert launched == [str(exe_file)]
    assert "Opened Wispr Flow" in msg

    # Protocol fallback when exe is missing
    proto_caps = WisprCapabilities(
        desktop_app_installed=True,
        desktop_exe_path=None,
        url_scheme_registered=True,
    )
    launched_proto: list[str] = []
    ok_proto, _ = open_wispr_flow(proto_caps, launcher=launched_proto.append)
    assert ok_proto is True
    assert launched_proto == ["wispr-flow://"]

    # Clean failure when neither exe nor protocol exists
    missing_caps = detect_wispr_desktop_app(
        local_app_data=tmp_path / "empty",
        url_scheme_check=lambda _s: False,
    )
    assert missing_caps.desktop_app_installed is False
    ok_missing, msg_missing = open_wispr_flow(missing_caps, launcher=launched.append)
    assert ok_missing is False
    assert "not found" in msg_missing.lower()


def test_local_mode_never_transmits_to_cloud(tmp_path: Path) -> None:
    cfg = AppConfig(storage_dir=str(tmp_path / "sessions"))
    cfg.meeting_detection.enabled = False
    cfg.transcription.provider = "fast_cloud"
    cfg.transcription.progressive_enabled = True
    cfg.cloud_transcription.enabled = True
    cfg.cloud_transcription.organization_authorized = True
    cfg.cloud_transcription.provider = "groq_whisper_v3_turbo"

    cloud_calls = 0

    class _AuthorizedCloudStub:
        def is_available(self) -> bool:
            return True

        def verify_authorized(self) -> None:
            return None

        def get_provider_status(self, _pid: str) -> dict[str, Any]:
            return {"ready": True, "display_name": "Stub Cloud", "reason": "Ready"}

        def get_all_provider_statuses(self) -> dict[str, Any]:
            return {}

        @property
        def quota_tracker(self) -> Any:
            return SimpleNamespace(get_quota_summary=lambda: {})

        def transcribe_session(self, *args: Any, **kwargs: Any) -> Any:
            nonlocal cloud_calls
            cloud_calls += 1
            raise AssertionError("Cloud provider must NEVER be called in local_only mode!")

        def transcribe_array(self, *args: Any, **kwargs: Any) -> Any:
            nonlocal cloud_calls
            cloud_calls += 1
            raise AssertionError("Cloud provider must NEVER be called in local_only mode!")

    class _LocalModelStub:
        def transcribe(self, audio: np.ndarray, **kwargs: object) -> tuple[list[object], object]:
            return (
                [SimpleNamespace(start=0.0, end=0.5, text="Offline local result")],
                SimpleNamespace(language="it", language_probability=0.99),
            )

    class _UnavailableUpstream:
        def is_available(self) -> bool:
            return False

    class _UnavailableParakeet:
        def is_available(self) -> bool:
            return False

        def _schedule_idle_unload(self) -> None:
            return None

        def unload_model(self) -> None:
            return None

    sr = 16000
    speech = np.full(sr, 0.05, dtype=np.float32)
    whisper = OfflineTranscriber(cfg, model_factory=lambda *a, **kw: _LocalModelStub())
    router = ASRProviderRouter(
        cfg,
        whisper_backend=whisper,
        parakeet_backend=_UnavailableParakeet(),  # type: ignore[arg-type]
        cloud_backend=_AuthorizedCloudStub(),  # type: ignore[arg-type]
        upstream_backend=_UnavailableUpstream(),  # type: ignore[arg-type]
    )
    router.set_provider_mode(ASRProviderMode.FAST_CLOUD)

    recorder = _StubRecorder(speech, np.zeros(sr, dtype=np.float32))
    mgr = SessionManager(cfg, recorder=recorder, transcriber=whisper, router=router)  # type: ignore[arg-type]
    mgr.startup()
    try:
        mgr.authorize_and_start(trigger_mode="local_manual", local_only=True)
        res = mgr.stop_and_transcribe().result(timeout=10.0)
        assert cloud_calls == 0
        assert res.is_cloud is False
        assert res.provider == "whisper_local"
        assert any("Offline local result" in s.text for s in res.segments)
    finally:
        mgr.shutdown(wait_for_transcription=True)


def test_meeting_detection_wispr_mode_no_duplicate_recording(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg = AppConfig(storage_dir=str(tmp_path / "sessions"))
    cfg.meeting_detection.enabled = True
    cfg.wispr_mcp.enabled = True
    cfg.wispr_mcp.auto_sync_enabled = False
    cfg.wispr_mcp.token_storage_path = str(tmp_path / "oauth.json")

    opened: list[bool] = []
    monkeypatch.setattr(
        "audioflow.gui.open_wispr_flow",
        lambda _caps=None: (opened.append(True) or (True, "Opened Wispr Flow")),
    )

    recorder = _StubRecorder(np.zeros(1600, dtype=np.float32), np.zeros(1600, dtype=np.float32))
    mgr = SessionManager(
        cfg,
        recorder=recorder,  # type: ignore[arg-type]
        transcriber=OfflineTranscriber(cfg, model_factory=lambda *a, **kw: None),
    )
    app = AudioFlowApp(config=cfg, session_manager=mgr, enable_tray=False)
    app.withdraw()
    try:
        cand = MeetingCandidate(
            app_name="Microsoft Teams",
            process_name="ms-teams.exe",
            window_title="Weekly Sync | Microsoft Teams",
            mic_active=True,
            confidence="high",
            key="ms-teams.exe:weekly sync",
        )
        app._show_meeting_banner(cand)
        assert app._authorize_btn.cget("text") == "Open Wispr Flow"
        app._on_meeting_banner_primary()
        assert opened == [True]
        assert mgr.state == SessionState.IDLE
        assert recorder.is_recording is False
    finally:
        app._on_close()


def test_v07_navigation_and_config_persistence_across_restart(tmp_path: Path) -> None:
    settings_file = tmp_path / "user_settings.yaml"
    storage_dir = tmp_path / "sessions"
    cfg = AppConfig(storage_dir=str(storage_dir))
    cfg.meeting_detection.enabled = True
    cfg.wispr_mcp.enabled = True
    cfg.wispr_mcp.auto_sync_enabled = True
    cfg.wispr_mcp.token_storage_path = str(tmp_path / "oauth.json")
    save_user_settings(cfg, settings_file)

    recorder = _StubRecorder(np.zeros(1600, dtype=np.float32), np.zeros(1600, dtype=np.float32))
    mgr = SessionManager(
        cfg,
        recorder=recorder,  # type: ignore[arg-type]
        transcriber=OfflineTranscriber(cfg, model_factory=lambda *a, **kw: None),
    )
    app = AudioFlowApp(
        config=cfg,
        session_manager=mgr,
        enable_tray=False,
        persist_config_path=settings_file,
    )
    app.withdraw()
    try:
        assert app._primary_action_btn.cget("text") == "Open Wispr Flow"
        for view in ("cloud", "archive", "local", "settings", "home"):
            app._show_view(view)
            assert app._current_view == view

        # Ensure Local mode stays minimal (no engine dropdown inside Local view)
        assert app._engine_menu.master is not app._views["local"]

        # Toggle & persist settings
        app._autodetect_var.set(False)
        app._on_toggle_autodetect()
        app._wispr_autosync_var.set(False)
        app._on_toggle_wispr_autosync()
        assert settings_file.is_file()
    finally:
        app._on_close()

    # Reload config as launch_gui() would after restart
    reloaded = load_config(include_user_overrides=True, user_settings_path=settings_file)
    assert reloaded.meeting_detection.enabled is False
    assert reloaded.wispr_mcp.auto_sync_enabled is False

    mgr2 = SessionManager(
        reloaded,
        recorder=recorder,  # type: ignore[arg-type]
        transcriber=OfflineTranscriber(reloaded, model_factory=lambda *a, **kw: None),
    )
    app2 = AudioFlowApp(
        config=reloaded,
        session_manager=mgr2,
        enable_tray=False,
        persist_config_path=settings_file,
    )
    app2.withdraw()
    try:
        assert app2._autodetect_var.get() is False
        assert app2._autodetect_state_lbl.cget("text") == "OFF"
        assert app2._wispr_autosync_var.get() is False
    finally:
        app2._on_close()


def test_oauth_auth_error_unwrap_and_refresh_token_preservation() -> None:
    auth_err = WisprAuthRequiredError("OAuth expired")
    nested = ExceptionGroup("outer", [ExceptionGroup("inner", [auth_err])])
    assert _unwrap_auth_error(nested) is auth_err
    assert _unwrap_auth_error(RuntimeError("network down")) is None

    # RFC 6749 §6: preserve prior refresh_token when omitted in refresh response
    tok_without_refresh = SimpleNamespace(access_token="new-access", refresh_token=None)
    assert _preserve_refresh_token_if_omitted(tok_without_refresh, "prior-refresh") is True
    assert tok_without_refresh.refresh_token == "prior-refresh"

    # Do not overwrite when server rotated refresh_token
    tok_rotated = SimpleNamespace(access_token="new-access", refresh_token="rotated-refresh")
    assert _preserve_refresh_token_if_omitted(tok_rotated, "prior-refresh") is False
    assert tok_rotated.refresh_token == "rotated-refresh"
