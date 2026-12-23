"""Conservative, event-assisted multisignal Windows meeting detection (no admin, no hidden recording)."""

from __future__ import annotations

import ctypes
import re
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from enum import StrEnum

import psutil

try:
    from ctypes import wintypes
except ImportError:  # pragma: no cover - non-Windows fallback
    wintypes = None  # type: ignore[assignment]

try:
    import winreg
except ImportError:  # pragma: no cover - non-Windows fallback
    winreg = None  # type: ignore[assignment]

from audioflow.config import MeetingDetectionConfig
from audioflow.core_audio import CoreAudioSnapshot, enumerate_core_audio_sessions

_BROWSER_PROCESSES = frozenset({"chrome.exe", "msedge.exe", "firefox.exe", "brave.exe"})
_TEAMS_PROCESSES = frozenset({"ms-teams.exe", "teams.exe"})
_WEBEX_PROCESSES = frozenset({"ciscocollabhost.exe", "webex.exe"})
_MEET_CODE_RE = re.compile(r"\b[a-z]{3}-[a-z]{4}-[a-z]{3}\b")
_EXCLUDED_BROWSER_NOISE = (
    "youtube",
    "spotify",
    "netflix",
    "twitch",
    "prime video",
    "soundcloud",
    "vimeo",
)
_TEAMS_IDLE_PREFIXES = (
    "chat | microsoft teams",
    "activity | microsoft teams",
    "attività | microsoft teams",
    "calendar | microsoft teams",
    "calendario | microsoft teams",
    "teams | microsoft teams",
    "files | microsoft teams",
    "file | microsoft teams",
    "calls | microsoft teams",
    "chiamate | microsoft teams",
)
_CALL_KEYWORDS = ("meeting", "call", "huddle", "riunione", "chiamata", "in chiamata")

_EVENT_SYSTEM_FOREGROUND = 0x0003
_EVENT_OBJECT_NAMECHANGE = 0x800C
_WINEVENT_OUTOFCONTEXT = 0x0000
_WINEVENT_SKIPOWNPROCESS = 0x0002
_WM_QUIT = 0x0012


class MeetingState(StrEnum):
    """Explicit lifecycle states for conservative meeting detection."""

    IDLE = "idle"
    APP_OPEN_IDLE = "app_open_idle"
    POTENTIAL_MEETING = "potential_meeting"
    AUTHORIZED_RECORDING = "authorized_recording"
    TEMPORARY_SILENCE = "temporary_silence"
    CALL_MUTED_OR_HOLD = "call_muted_or_hold"
    MEETING_ENDED = "meeting_ended"
    UNKNOWN = "unknown"


@dataclass(frozen=True, slots=True)
class VisibleWindowInfo:
    """Snapshot of a visible top-level Windows application window."""

    pid: int
    process_name: str
    title: str


@dataclass(frozen=True, slots=True)
class MeetingCandidate:
    """Detected likely call/meeting requiring explicit user authorization."""

    app_name: str
    process_name: str
    window_title: str
    mic_active: bool
    confidence: str
    key: str
    render_active: bool = False
    capture_active: bool = False
    render_peak: float = 0.0
    signals: tuple[str, ...] = ()


def get_active_mic_identifiers() -> set[str]:
    """Read HKCU Windows microphone consent store for currently active mic consumers."""
    if winreg is None:
        return set()

    active: set[str] = set()
    base_paths = (
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone",
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone\NonPackaged",
    )

    for reg_path in base_paths:
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, reg_path) as key:
                subkey_count, _, _ = winreg.QueryInfoKey(key)
                for idx in range(subkey_count):
                    try:
                        sub_name = winreg.EnumKey(key, idx)
                        if sub_name == "NonPackaged":
                            continue
                        with winreg.OpenKey(key, sub_name) as sub_key:
                            stop_val, _ = winreg.QueryValueEx(sub_key, "LastUsedTimeStop")
                            if int(stop_val) == 0:
                                active.add(sub_name.lower())
                    except OSError:
                        continue
        except OSError:
            continue
    return active


def _is_process_using_mic(process_name: str, active_mic_ids: set[str]) -> bool:
    if not active_mic_ids:
        return False
    stem = process_name.lower().removesuffix(".exe")
    for entry in active_mic_ids:
        if process_name.lower() in entry or stem in entry:
            return True
    return False


def enumerate_visible_windows() -> list[VisibleWindowInfo]:
    """Enumerate visible top-level windows with titles and process names."""
    if not hasattr(ctypes, "windll") or wintypes is None:
        return []

    user32 = ctypes.windll.user32
    windows: list[VisibleWindowInfo] = []
    pid_cache: dict[int, str] = {}

    enum_proc_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def _callback(hwnd: int, _lparam: int) -> bool:
        if not user32.IsWindowVisible(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value.strip()
        if not title:
            return True

        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        pid_int = int(pid.value)
        if pid_int <= 0:
            return True

        proc_name = pid_cache.get(pid_int)
        if proc_name is None:
            try:
                proc_name = psutil.Process(pid_int).name().lower()
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                proc_name = ""
            pid_cache[pid_int] = proc_name

        if proc_name:
            windows.append(VisibleWindowInfo(pid=pid_int, process_name=proc_name, title=title))
        return True

    user32.EnumWindows(enum_proc_type(_callback), 0)
    return windows


def _process_audio_signals(
    proc: str,
    active_mic_ids: set[str],
    audio_snapshot: CoreAudioSnapshot | None,
) -> tuple[bool, bool, bool, float]:
    consent_mic = _is_process_using_mic(proc, active_mic_ids)
    if audio_snapshot is None or not audio_snapshot.available:
        return (consent_mic, False, False, 0.0)

    capture_active = proc in audio_snapshot.active_capture_processes()
    render_active = proc in audio_snapshot.active_render_processes()
    render_peak = audio_snapshot.max_render_peak(proc)
    return (consent_mic or capture_active, render_active, capture_active, render_peak)


def _confidence_from_signals(signals: list[str]) -> str:
    strong_audio = any(s in {"mic_consent", "core_audio_capture", "core_audio_render"} for s in signals)
    if strong_audio and len(signals) >= 2:
        return "high"
    return "medium"


def evaluate_signals(
    windows: list[VisibleWindowInfo],
    active_mic_ids: set[str],
    audio_snapshot: CoreAudioSnapshot | None = None,
) -> tuple[MeetingState, MeetingCandidate | None]:
    """Evaluate visible windows, microphone consent store, and Core Audio sessions."""
    saw_idle_meeting_app = False

    for win in windows:
        proc = win.process_name.lower()
        title_lower = win.title.lower()
        mic_active, render_active, capture_active, render_peak = _process_audio_signals(
            proc, active_mic_ids, audio_snapshot
        )

        if proc == "zoom.exe":
            saw_idle_meeting_app = True
            has_call_title = "zoom meeting" in title_lower or "riunione zoom" in title_lower
            has_audio = mic_active or capture_active or render_active
            if has_call_title or (has_audio and "zoom" in title_lower):
                signals = ["window_title"]
                if _is_process_using_mic(proc, active_mic_ids):
                    signals.append("mic_consent")
                if capture_active:
                    signals.append("core_audio_capture")
                if render_active:
                    signals.append("core_audio_render")
                return (
                    MeetingState.POTENTIAL_MEETING,
                    MeetingCandidate(
                        app_name="Zoom",
                        process_name=proc,
                        window_title=win.title,
                        mic_active=mic_active,
                        confidence=_confidence_from_signals(signals),
                        key=f"{proc}:{title_lower}",
                        render_active=render_active,
                        capture_active=capture_active,
                        render_peak=render_peak,
                        signals=tuple(signals),
                    ),
                )

        elif proc in _TEAMS_PROCESSES:
            saw_idle_meeting_app = True
            is_idle_tab = title_lower == "microsoft teams" or any(
                title_lower.startswith(prefix) for prefix in _TEAMS_IDLE_PREFIXES
            )
            has_call_title = any(k in title_lower for k in _CALL_KEYWORDS)
            non_idle_teams_window = (
                "microsoft teams" in title_lower and not is_idle_tab and (render_active or has_call_title)
            )
            if mic_active or capture_active or (has_call_title and "microsoft teams" in title_lower) or non_idle_teams_window:
                signals = []
                if has_call_title or non_idle_teams_window:
                    signals.append("window_title")
                if _is_process_using_mic(proc, active_mic_ids):
                    signals.append("mic_consent")
                if capture_active:
                    signals.append("core_audio_capture")
                if render_active:
                    signals.append("core_audio_render")
                return (
                    MeetingState.POTENTIAL_MEETING,
                    MeetingCandidate(
                        app_name="Microsoft Teams",
                        process_name=proc,
                        window_title=win.title,
                        mic_active=mic_active,
                        confidence=_confidence_from_signals(signals),
                        key=f"{proc}:{title_lower}",
                        render_active=render_active,
                        capture_active=capture_active,
                        render_peak=render_peak,
                        signals=tuple(signals),
                    ),
                )

        elif proc in _WEBEX_PROCESSES:
            saw_idle_meeting_app = True
            has_call_title = "meeting" in title_lower or "riunione" in title_lower
            if mic_active or capture_active or has_call_title:
                signals = []
                if has_call_title:
                    signals.append("window_title")
                if _is_process_using_mic(proc, active_mic_ids):
                    signals.append("mic_consent")
                if capture_active:
                    signals.append("core_audio_capture")
                if render_active:
                    signals.append("core_audio_render")
                return (
                    MeetingState.POTENTIAL_MEETING,
                    MeetingCandidate(
                        app_name="Webex",
                        process_name=proc,
                        window_title=win.title,
                        mic_active=mic_active,
                        confidence=_confidence_from_signals(signals),
                        key=f"{proc}:{title_lower}",
                        render_active=render_active,
                        capture_active=capture_active,
                        render_peak=render_peak,
                        signals=tuple(signals),
                    ),
                )

        elif proc in _BROWSER_PROCESSES:
            if any(noise in title_lower for noise in _EXCLUDED_BROWSER_NOISE):
                continue

            if "meet - " in title_lower or "google meet" in title_lower:
                saw_idle_meeting_app = True
                has_meet_code = bool(_MEET_CODE_RE.search(title_lower))
                if mic_active or capture_active or has_meet_code or ("meet - " in title_lower and render_active):
                    signals = ["window_title"]
                    if _is_process_using_mic(proc, active_mic_ids):
                        signals.append("mic_consent")
                    if capture_active:
                        signals.append("core_audio_capture")
                    if render_active:
                        signals.append("core_audio_render")
                    return (
                        MeetingState.POTENTIAL_MEETING,
                        MeetingCandidate(
                            app_name="Google Meet (Browser)",
                            process_name=proc,
                            window_title=win.title,
                            mic_active=mic_active,
                            confidence=_confidence_from_signals(signals),
                            key=f"browser-meet:{title_lower}",
                            render_active=render_active,
                            capture_active=capture_active,
                            render_peak=render_peak,
                            signals=tuple(signals),
                        ),
                    )

            elif "microsoft teams" in title_lower:
                saw_idle_meeting_app = True
                has_call_title = any(k in title_lower for k in _CALL_KEYWORDS)
                if mic_active or capture_active or (has_call_title and render_active):
                    signals = ["window_title"]
                    if _is_process_using_mic(proc, active_mic_ids):
                        signals.append("mic_consent")
                    if capture_active:
                        signals.append("core_audio_capture")
                    if render_active:
                        signals.append("core_audio_render")
                    return (
                        MeetingState.POTENTIAL_MEETING,
                        MeetingCandidate(
                            app_name="Microsoft Teams (Browser)",
                            process_name=proc,
                            window_title=win.title,
                            mic_active=mic_active,
                            confidence=_confidence_from_signals(signals),
                            key=f"browser-teams:{title_lower}",
                            render_active=render_active,
                            capture_active=capture_active,
                            render_peak=render_peak,
                            signals=tuple(signals),
                        ),
                    )

            elif "zoom meeting" in title_lower:
                saw_idle_meeting_app = True
                if mic_active or capture_active or "launch" not in title_lower:
                    signals = ["window_title"]
                    if _is_process_using_mic(proc, active_mic_ids):
                        signals.append("mic_consent")
                    if capture_active:
                        signals.append("core_audio_capture")
                    if render_active:
                        signals.append("core_audio_render")
                    return (
                        MeetingState.POTENTIAL_MEETING,
                        MeetingCandidate(
                            app_name="Zoom (Browser)",
                            process_name=proc,
                            window_title=win.title,
                            mic_active=mic_active,
                            confidence=_confidence_from_signals(signals),
                            key=f"browser-zoom:{title_lower}",
                            render_active=render_active,
                            capture_active=capture_active,
                            render_peak=render_peak,
                            signals=tuple(signals),
                        ),
                    )

    if saw_idle_meeting_app:
        return (MeetingState.APP_OPEN_IDLE, None)
    return (MeetingState.IDLE, None)


def evaluate_windows(
    windows: list[VisibleWindowInfo],
    active_mic_ids: set[str],
) -> MeetingCandidate | None:
    """Apply conservative heuristics to identify an active meeting without false positives."""
    _, candidate = evaluate_signals(windows, active_mic_ids, audio_snapshot=None)
    return candidate


class _WinEventWatcher:
    """Lightweight user-space SetWinEventHook watcher that wakes the detector on title/focus changes."""

    def __init__(self, on_wake: Callable[[], None], min_debounce_sec: float = 0.5) -> None:
        self._on_wake = on_wake
        self._min_debounce_sec = min_debounce_sec
        self._thread: threading.Thread | None = None
        self._thread_id: int | None = None
        self._stop_event = threading.Event()
        self._last_wake_mono = 0.0
        self._proc_ref: object | None = None

    def start(self) -> bool:
        """Start background WinEvent message pump; returns False if unavailable."""
        if not hasattr(ctypes, "windll") or wintypes is None:
            return False
        if self._thread is not None and self._thread.is_alive():
            return True
        self._stop_event.clear()
        ready = threading.Event()
        self._thread = threading.Thread(
            target=self._run_loop,
            args=(ready,),
            name="AudioFlowWinEventHook",
            daemon=True,
        )
        self._thread.start()
        ready.wait(timeout=1.0)
        return self._thread_id is not None

    def stop(self) -> None:
        """Stop WinEvent message pump cleanly."""
        self._stop_event.set()
        if hasattr(ctypes, "windll") and self._thread_id is not None:
            try:
                ctypes.windll.user32.PostThreadMessageW(self._thread_id, _WM_QUIT, 0, 0)
            except Exception:
                pass
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=1.5)
        self._thread = None
        self._thread_id = None
        self._proc_ref = None

    def _run_loop(self, ready: threading.Event) -> None:
        assert wintypes is not None
        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32
        self._thread_id = int(kernel32.GetCurrentThreadId())

        hook_type = ctypes.WINFUNCTYPE(
            None,
            wintypes.HANDLE,
            wintypes.DWORD,
            wintypes.HWND,
            wintypes.LONG,
            wintypes.LONG,
            wintypes.DWORD,
            wintypes.DWORD,
        )

        def _callback(
            _hook: int,
            _event: int,
            _hwnd: int,
            id_object: int,
            _id_child: int,
            _event_thread: int,
            _event_time: int,
        ) -> None:
            if id_object != 0:  # OBJID_WINDOW only
                return
            now = time.monotonic()
            if now - self._last_wake_mono >= self._min_debounce_sec:
                self._last_wake_mono = now
                self._on_wake()

        self._proc_ref = hook_type(_callback)
        flags = _WINEVENT_OUTOFCONTEXT | _WINEVENT_SKIPOWNPROCESS
        h_fg = user32.SetWinEventHook(
            _EVENT_SYSTEM_FOREGROUND,
            _EVENT_SYSTEM_FOREGROUND,
            0,
            self._proc_ref,
            0,
            0,
            flags,
        )
        h_name = user32.SetWinEventHook(
            _EVENT_OBJECT_NAMECHANGE,
            _EVENT_OBJECT_NAMECHANGE,
            0,
            self._proc_ref,
            0,
            0,
            flags,
        )
        ready.set()

        if not h_fg and not h_name:
            return

        msg = wintypes.MSG()
        try:
            while not self._stop_event.is_set():
                ret = int(user32.GetMessageW(ctypes.byref(msg), 0, 0, 0))
                if ret <= 0:
                    break
                user32.TranslateMessage(ctypes.byref(msg))
                user32.DispatchMessageW(ctypes.byref(msg))
        finally:
            if h_fg:
                user32.UnhookWinEvent(h_fg)
            if h_name:
                user32.UnhookWinEvent(h_name)


class MeetingDetector:
    """Event-assisted multisignal detector with persistence confirmation and end-of-call tracking."""

    def __init__(
        self,
        config: MeetingDetectionConfig | None = None,
        on_meeting_detected: Callable[[MeetingCandidate], None] | None = None,
        is_busy_fn: Callable[[], bool] | None = None,
        on_meeting_state_changed: Callable[[MeetingState, str], None] | None = None,
        on_meeting_ended: Callable[[str, str], None] | None = None,
        scan_fn: Callable[[], tuple[list[VisibleWindowInfo], set[str], CoreAudioSnapshot | None]] | None = None,
    ) -> None:
        self._config = config or MeetingDetectionConfig()
        self._on_meeting_detected = on_meeting_detected
        self._is_busy_fn = is_busy_fn
        self._on_meeting_state_changed = on_meeting_state_changed
        self._on_meeting_ended = on_meeting_ended
        self._scan_fn = scan_fn

        self._enabled = self._config.enabled
        self._stop_event = threading.Event()
        self._wake_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._win_event_watcher: _WinEventWatcher | None = None

        self._dismissed_until: dict[str, float] = {}
        self._last_prompted_key: str | None = None
        self._pending_key: str | None = None
        self._pending_count: int = 0

        self._active_meeting: MeetingCandidate | None = None
        self._active_missing_since: float | None = None
        self._end_notified: bool = False
        self._current_state: MeetingState = MeetingState.IDLE
        self._current_detail: str = ""

    @property
    def enabled(self) -> bool:
        """Return whether periodic/event-assisted meeting detection is enabled."""
        return self._enabled

    @property
    def current_state(self) -> MeetingState:
        """Return the latest evaluated meeting detector state."""
        return self._current_state

    def set_enabled(self, enabled: bool) -> None:
        """Enable or disable meeting detection."""
        self._enabled = bool(enabled)
        if self._enabled:
            self._wake_event.set()

    def set_active_meeting(self, candidate: MeetingCandidate | None) -> None:
        """Bind or clear the currently authorized active meeting for end-of-call tracking."""
        self._active_meeting = candidate
        self._active_missing_since = None
        self._end_notified = False
        if candidate is not None:
            self._emit_state(MeetingState.AUTHORIZED_RECORDING, f"Tracking {candidate.app_name}")

    def dismiss(self, candidate_key: str) -> None:
        """Suppress repeated notifications for a dismissed meeting candidate during cooldown."""
        self._dismissed_until[candidate_key] = time.monotonic() + self._config.dismiss_cooldown_sec
        if self._last_prompted_key == candidate_key:
            self._last_prompted_key = None
        if self._pending_key == candidate_key:
            self._pending_key = None
            self._pending_count = 0

    def _collect_signals(self) -> tuple[list[VisibleWindowInfo], set[str], CoreAudioSnapshot | None]:
        if self._scan_fn is not None:
            return self._scan_fn()
        windows = enumerate_visible_windows()
        active_mic = get_active_mic_identifiers()
        audio_snap = enumerate_core_audio_sessions() if self._config.use_core_audio else None
        return (windows, active_mic, audio_snap)

    def scan_once(self) -> MeetingCandidate | None:
        """Run one conservative multisignal scan and return detected MeetingCandidate if any."""
        windows, active_mic, audio_snap = self._collect_signals()
        _, candidate = evaluate_signals(windows, active_mic, audio_snap)
        return candidate

    def scan_state_once(self) -> tuple[MeetingState, MeetingCandidate | None]:
        """Run one multisignal scan and return both MeetingState and MeetingCandidate."""
        windows, active_mic, audio_snap = self._collect_signals()
        return evaluate_signals(windows, active_mic, audio_snap)

    def start(self) -> None:
        """Start background detector thread and optional SetWinEventHook watcher."""
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._wake_event.clear()
        if self._config.use_win_event_hook:
            self._win_event_watcher = _WinEventWatcher(on_wake=self._wake_event.set)
            self._win_event_watcher.start()
        self._thread = threading.Thread(
            target=self._poll_loop,
            name="AudioFlowMeetingDetector",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        """Stop background detector thread and WinEventHook cleanly."""
        self._stop_event.set()
        self._wake_event.set()
        if self._win_event_watcher is not None:
            self._win_event_watcher.stop()
            self._win_event_watcher = None
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        self._thread = None

    def _emit_state(self, state: MeetingState, detail: str) -> None:
        if state == self._current_state and detail == self._current_detail:
            return
        self._current_state = state
        self._current_detail = detail
        if self._on_meeting_state_changed is not None:
            try:
                self._on_meeting_state_changed(state, detail)
            except Exception:
                pass

    def _assess_active_meeting(
        self,
        active: MeetingCandidate,
        windows: list[VisibleWindowInfo],
        active_mic: set[str],
        audio_snap: CoreAudioSnapshot | None,
    ) -> tuple[bool, MeetingState, str]:
        proc = active.process_name.lower()
        state, candidate = evaluate_signals(windows, active_mic, audio_snap)

        # Match either exact candidate key or same process still holding an active call window/session
        same_proc_candidate = candidate is not None and candidate.process_name.lower() == proc
        same_proc_window = any(w.process_name.lower() == proc for w in windows)
        mic_active, render_active, capture_active, render_peak = _process_audio_signals(
            proc, active_mic, audio_snap
        )
        has_core_session = (
            audio_snap is not None
            and audio_snap.available
            and (capture_active or render_active)
        )

        if same_proc_candidate or (same_proc_window and (mic_active or has_core_session)):
            if mic_active or capture_active:
                return (True, MeetingState.AUTHORIZED_RECORDING, f"{active.app_name} active")
            if render_active or render_peak > 0.001:
                return (True, MeetingState.CALL_MUTED_OR_HOLD, f"{active.app_name} muted or listen-only")
            return (True, MeetingState.TEMPORARY_SILENCE, f"{active.app_name} temporary silence")

        # For browser meetings, an idle browser window without the meet tab must NOT keep the meeting alive
        if proc in _BROWSER_PROCESSES:
            meet_tab_still_open = any(
                w.process_name.lower() == proc
                and (
                    w.title.lower() == active.window_title.lower()
                    or "meet - " in w.title.lower()
                    or "zoom meeting" in w.title.lower()
                    or ("microsoft teams" in w.title.lower() and any(k in w.title.lower() for k in _CALL_KEYWORDS))
                )
                for w in windows
            )
            if meet_tab_still_open:
                return (True, MeetingState.TEMPORARY_SILENCE, f"{active.app_name} tab open")
            return (False, MeetingState.MEETING_ENDED, f"{active.app_name} tab closed")

        # Desktop app still has an open non-idle call window even if audio is temporarily quiet
        if same_proc_window and state == MeetingState.POTENTIAL_MEETING:
            return (True, MeetingState.TEMPORARY_SILENCE, f"{active.app_name} temporary silence")

        return (False, MeetingState.MEETING_ENDED, f"{active.app_name} call ended")

    def process_poll_cycle(self, now_mono: float | None = None) -> MeetingState:
        """Execute one deterministic detection/state-transition cycle."""
        now = time.monotonic() if now_mono is None else now_mono
        is_busy = self._is_busy_fn() if self._is_busy_fn is not None else False

        try:
            windows, active_mic, audio_snap = self._collect_signals()
        except Exception:
            if is_busy:
                self._emit_state(MeetingState.UNKNOWN, "Detector scan unavailable")
            return self._current_state

        if is_busy:
            self._pending_key = None
            self._pending_count = 0
            if self._active_meeting is None:
                self._emit_state(MeetingState.UNKNOWN, "Manual or untracked recording active")
                return self._current_state

            still_active, active_state, detail = self._assess_active_meeting(
                self._active_meeting, windows, active_mic, audio_snap
            )
            if still_active:
                self._active_missing_since = None
                self._emit_state(active_state, detail)
                return self._current_state

            if self._active_missing_since is None:
                self._active_missing_since = now
            missing_elapsed = now - self._active_missing_since
            if missing_elapsed >= self._config.meeting_end_grace_sec:
                self._emit_state(MeetingState.MEETING_ENDED, detail)
                if not self._end_notified and self._on_meeting_ended is not None:
                    self._end_notified = True
                    try:
                        self._on_meeting_ended(self._active_meeting.key, detail)
                    except Exception:
                        pass
            else:
                self._emit_state(
                    MeetingState.TEMPORARY_SILENCE,
                    f"Checking if {self._active_meeting.app_name} ended ({missing_elapsed:.0f}s)...",
                )
            return self._current_state

        # Not recording/transcribing
        self._active_missing_since = None
        self._end_notified = False
        if not self._enabled:
            self._emit_state(MeetingState.IDLE, "Auto-detect disabled")
            return self._current_state

        state, candidate = evaluate_signals(windows, active_mic, audio_snap)
        if candidate is None:
            self._pending_key = None
            self._pending_count = 0
            self._last_prompted_key = None
            detail = "Meeting app open (idle)" if state == MeetingState.APP_OPEN_IDLE else "Idle"
            self._emit_state(state, detail)
            return self._current_state

        cooldown_until = self._dismissed_until.get(candidate.key, 0.0)
        if now < cooldown_until:
            self._pending_key = None
            self._pending_count = 0
            self._emit_state(MeetingState.APP_OPEN_IDLE, f"{candidate.app_name} dismissed (cooldown)")
            return self._current_state

        if self._pending_key == candidate.key:
            self._pending_count += 1
        else:
            self._pending_key = candidate.key
            self._pending_count = 1

        self._emit_state(MeetingState.POTENTIAL_MEETING, f"{candidate.app_name} ({candidate.confidence})")
        needed_scans = max(1, int(self._config.min_confirm_scans))
        if self._pending_count >= needed_scans and candidate.key != self._last_prompted_key:
            self._last_prompted_key = candidate.key
            if self._on_meeting_detected is not None:
                try:
                    self._on_meeting_detected(candidate)
                except Exception:
                    pass
        return self._current_state

    def _poll_loop(self) -> None:
        while not self._stop_event.is_set():
            self.process_poll_cycle()
            # Re-verify a first-seen candidate quickly (<1s) while keeping idle wait long
            if 0 < self._pending_count < max(1, int(self._config.min_confirm_scans)):
                wait_sec = min(0.8, self._config.poll_interval_sec)
            else:
                wait_sec = self._config.poll_interval_sec
            self._wake_event.wait(timeout=wait_sec)
            self._wake_event.clear()
