"""Tests for Windows Core Audio COM session monitor and graceful fallback."""

from __future__ import annotations

from audioflow.core_audio import (
    AUDIO_SESSION_STATE_ACTIVE,
    AUDIO_SESSION_STATE_EXPIRED,
    AUDIO_SESSION_STATE_INACTIVE,
    AudioSessionInfo,
    CoreAudioSnapshot,
    enumerate_core_audio_sessions,
)


def test_core_audio_snapshot_helpers() -> None:
    snap = CoreAudioSnapshot(
        render_sessions=[
            AudioSessionInfo(100, "ms-teams.exe", "render", AUDIO_SESSION_STATE_ACTIVE, 0.12),
            AudioSessionInfo(101, "spotify.exe", "render", AUDIO_SESSION_STATE_INACTIVE, 0.0),
            AudioSessionInfo(102, "chrome.exe", "render", AUDIO_SESSION_STATE_EXPIRED, 0.0),
        ],
        capture_sessions=[
            AudioSessionInfo(100, "ms-teams.exe", "capture", AUDIO_SESSION_STATE_ACTIVE, 0.31),
        ],
        available=True,
    )

    assert snap.active_render_processes() == {"ms-teams.exe"}
    assert snap.active_capture_processes() == {"ms-teams.exe"}
    assert snap.max_render_peak("ms-teams.exe") == 0.12
    assert snap.max_capture_peak("ms-teams.exe") == 0.31
    assert snap.has_any_session("spotify.exe") is True
    assert snap.has_any_session("chrome.exe") is False


def test_enumerate_core_audio_sessions_never_raises() -> None:
    snap = enumerate_core_audio_sessions()
    assert isinstance(snap, CoreAudioSnapshot)
    assert isinstance(snap.render_sessions, list)
    assert isinstance(snap.capture_sessions, list)
