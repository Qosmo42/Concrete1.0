"""Tests for conservative multisignal Windows meeting detection and lifecycle states."""

from __future__ import annotations

from audioflow.config import MeetingDetectionConfig
from audioflow.core_audio import AUDIO_SESSION_STATE_ACTIVE, AudioSessionInfo, CoreAudioSnapshot
from audioflow.meeting_detector import (
    MeetingCandidate,
    MeetingDetector,
    MeetingState,
    VisibleWindowInfo,
    evaluate_signals,
    evaluate_windows,
)


def test_detects_teams_zoom_and_google_meet_calls() -> None:
    teams = evaluate_windows(
        [VisibleWindowInfo(pid=101, process_name="ms-teams.exe", title="Weekly Sync | Microsoft Teams")],
        active_mic_ids={"ms-teams.exe"},
    )
    assert teams is not None
    assert teams.app_name == "Microsoft Teams"
    assert teams.mic_active is True

    zoom = evaluate_windows(
        [VisibleWindowInfo(pid=102, process_name="zoom.exe", title="Zoom Meeting")],
        active_mic_ids=set(),
    )
    assert zoom is not None
    assert zoom.app_name == "Zoom"

    meet = evaluate_windows(
        [VisibleWindowInfo(pid=103, process_name="chrome.exe", title="Meet - abc-defg-hij - Google Chrome")],
        active_mic_ids=set(),
    )
    assert meet is not None
    assert meet.app_name == "Google Meet (Browser)"


def test_italian_titles_and_app_open_idle_distinction() -> None:
    idle_teams = [VisibleWindowInfo(pid=10, process_name="ms-teams.exe", title="Chat | Microsoft Teams")]
    state, cand = evaluate_signals(idle_teams, active_mic_ids=set(), audio_snapshot=None)
    assert state == MeetingState.APP_OPEN_IDLE
    assert cand is None

    # Teams render-only chime while on Chat tab must NOT false-trigger a call
    chime_snap = CoreAudioSnapshot(
        render_sessions=[AudioSessionInfo(10, "ms-teams.exe", "render", AUDIO_SESSION_STATE_ACTIVE, 0.2)],
        capture_sessions=[],
        available=True,
    )
    state_chime, cand_chime = evaluate_signals(idle_teams, active_mic_ids=set(), audio_snapshot=chime_snap)
    assert state_chime == MeetingState.APP_OPEN_IDLE
    assert cand_chime is None

    # Italian Teams call window + Core Audio capture -> high confidence
    it_teams = [VisibleWindowInfo(pid=10, process_name="ms-teams.exe", title="Riunione settimanale | Microsoft Teams")]
    call_snap = CoreAudioSnapshot(
        render_sessions=[AudioSessionInfo(10, "ms-teams.exe", "render", AUDIO_SESSION_STATE_ACTIVE, 0.15)],
        capture_sessions=[AudioSessionInfo(10, "ms-teams.exe", "capture", AUDIO_SESSION_STATE_ACTIVE, 0.25)],
        available=True,
    )
    state_it, cand_it = evaluate_signals(it_teams, active_mic_ids=set(), audio_snapshot=call_snap)
    assert state_it == MeetingState.POTENTIAL_MEETING
    assert cand_it is not None
    assert cand_it.app_name == "Microsoft Teams"
    assert cand_it.confidence == "high"
    assert cand_it.capture_active is True


def test_ignores_non_meeting_windows_and_idle_tabs() -> None:
    noise_windows = [
        VisibleWindowInfo(pid=201, process_name="chrome.exe", title="YouTube - Lofi Beats - Google Chrome"),
        VisibleWindowInfo(pid=202, process_name="spotify.exe", title="Spotify Premium"),
        VisibleWindowInfo(pid=203, process_name="msedge.exe", title="Google Meet Documentation - Microsoft Edge"),
        VisibleWindowInfo(pid=204, process_name="zoom.exe", title="Zoom Workplace"),
        VisibleWindowInfo(pid=205, process_name="notepad.exe", title="notes.txt - Notepad"),
    ]
    assert evaluate_windows(noise_windows, active_mic_ids=set()) is None


def test_persistence_confirmation_and_lifecycle_states() -> None:
    detected: list[MeetingCandidate] = []
    ended: list[tuple[str, str]] = []
    states: list[MeetingState] = []
    busy = False

    scenario: list[tuple[list[VisibleWindowInfo], set[str], CoreAudioSnapshot | None]] = [
        ([VisibleWindowInfo(1, "ms-teams.exe", "Riunione | Microsoft Teams")], {"ms-teams.exe"}, None),
    ]

    detector = MeetingDetector(
        config=MeetingDetectionConfig(min_confirm_scans=2, meeting_end_grace_sec=10.0),
        on_meeting_detected=detected.append,
        is_busy_fn=lambda: busy,
        on_meeting_state_changed=lambda s, _d: states.append(s),
        on_meeting_ended=lambda k, r: ended.append((k, r)),
        scan_fn=lambda: scenario[0],
    )

    # First sighting -> POTENTIAL_MEETING, not prompted yet
    assert detector.process_poll_cycle(now_mono=100.0) == MeetingState.POTENTIAL_MEETING
    assert len(detected) == 0

    # Second sighting -> confirmed & prompted
    assert detector.process_poll_cycle(now_mono=101.0) == MeetingState.POTENTIAL_MEETING
    assert len(detected) == 1

    # User authorizes recording
    busy = True
    detector.set_active_meeting(detected[0])
    assert detector.process_poll_cycle(now_mono=105.0) == MeetingState.AUTHORIZED_RECORDING

    # Call muted / listen-only (render active, mic inactive) -> must NOT end
    scenario[0] = (
        [VisibleWindowInfo(1, "ms-teams.exe", "Riunione | Microsoft Teams")],
        set(),
        CoreAudioSnapshot(
            render_sessions=[AudioSessionInfo(1, "ms-teams.exe", "render", AUDIO_SESSION_STATE_ACTIVE, 0.08)],
            capture_sessions=[],
            available=True,
        ),
    )
    assert detector.process_poll_cycle(now_mono=110.0) == MeetingState.CALL_MUTED_OR_HOLD
    assert ended == []

    # Temporary silence (call window open, audio quiet) -> must NOT end
    scenario[0] = ([VisibleWindowInfo(1, "ms-teams.exe", "Riunione | Microsoft Teams")], set(), None)
    assert detector.process_poll_cycle(now_mono=115.0) == MeetingState.TEMPORARY_SILENCE
    assert ended == []

    # Call window closed -> grace period starts, does NOT stop immediately
    scenario[0] = ([], set(), None)
    detector.process_poll_cycle(now_mono=120.0)
    assert ended == []

    # After meeting_end_grace_sec (10.0s) -> MEETING_ENDED & callback fires once
    assert detector.process_poll_cycle(now_mono=131.0) == MeetingState.MEETING_ENDED
    assert len(ended) == 1

    # Manual recording with no tracked meeting -> UNKNOWN (never auto-stops)
    detector.set_active_meeting(None)
    assert detector.process_poll_cycle(now_mono=140.0) == MeetingState.UNKNOWN


def test_detector_dismiss_cooldown_and_live_scan() -> None:
    detector = MeetingDetector()
    detector.dismiss("ms-teams.exe:weekly sync | microsoft teams")
    assert "ms-teams.exe:weekly sync | microsoft teams" in detector._dismissed_until

    # Live scan on desktop must not crash
    candidate = detector.scan_once()
    assert candidate is None or candidate.app_name != ""
