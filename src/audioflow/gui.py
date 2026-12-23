"""Minimal Wispr-First CustomTkinter desktop companion interface for AudioFlow v0.7."""

from __future__ import annotations

import ctypes
import os
import queue
import sys
import threading
import time
from datetime import datetime
from pathlib import Path
from tkinter import filedialog
from typing import Literal

import customtkinter as ctk
import pystray
from PIL import Image, ImageDraw

from audioflow.config import (
    AppConfig,
    default_user_settings_path,
    get_project_root,
    load_config,
    save_user_settings,
)
from audioflow.devices import DeviceDiscoveryResult, device_signature, discover_wasapi_devices
from audioflow.meeting_detector import MeetingCandidate, MeetingState
from audioflow.providers import ASRProviderMode
from audioflow.session_manager import RecoverableSession, SessionManager, SessionState
from audioflow.transcriber import TranscriptionResult, TranscriptSegment
from audioflow.wispr_control import (
    WisprCapabilities,
    detect_wispr_desktop_app,
    open_wispr_flow,
)
from audioflow.wispr_mcp import (
    WisprMeetingSummary,
    WisprSyncReport,
    WisprSyncStatus,
    _unwrap_auth_error,
    export_session_transcript,
    find_imported_wispr_meetings,
)

# Design palette (AudioFlow dark + blue accents + green status indicator)
_BG = "#0F141B"
_SURFACE = "#171F2A"
_SURFACE_ALT = "#1E2836"
_SURFACE_HOVER = "#232F40"
_BORDER = "#243041"
_TEXT = "#F1F5F9"
_TEXT_MUTED = "#94A3B8"
_TEXT_DIM = "#64748B"
_BLUE = "#2563EB"
_BLUE_HOVER = "#1D4ED8"
_BLUE_SOFT = "#1E3A5F"
_GREEN = "#22C55E"
_GREEN_DARK = "#15803D"
_AMBER = "#F59E0B"
_AMBER_DARK = "#B45309"
_RED = "#EF4444"
_RED_DARK = "#991B1B"

_ENGINE_LABELS: dict[str, ASRProviderMode] = {
    "WhisperX + Sherpa (Diarized)": ASRProviderMode.WHISPERX_SHERPA,
    "Auto Local": ASRProviderMode.AUTOMATIC_LOCAL,
    "Parakeet ONNX": ASRProviderMode.PARAKEET_LOCAL,
    "Whisper Small": ASRProviderMode.WHISPER_LOCAL,
    "Fast Cloud Transcription": ASRProviderMode.FAST_CLOUD,
}
_MODE_TO_LABEL: dict[str, str] = {v.value: k for k, v in _ENGINE_LABELS.items()}
_MODE_TO_LABEL[ASRProviderMode.FREE_CLOUD.value] = "Fast Cloud Transcription"

_CLOUD_PROVIDER_LABELS: dict[str, str] = {
    "Groq Whisper Large v3 Turbo": "groq_whisper_v3_turbo",
    "Groq Whisper Large v3": "groq_whisper_v3",
    "Gemini Transcribe": "gemini_transcribe",
}
_CLOUD_ID_TO_LABEL: dict[str, str] = {
    "groq_whisper_v3_turbo": "Groq Whisper Large v3 Turbo",
    "groq_whisper_v3": "Groq Whisper Large v3",
    "gemini_transcribe": "Gemini Transcribe",
    "groq_free": "Groq Whisper Large v3 Turbo",
    "gemini_free": "Gemini Transcribe",
}

_SYNC_INTERVAL_LABELS: dict[str, float] = {
    "Every 1 min": 60.0,
    "Every 2 min": 120.0,
    "Every 5 min": 300.0,
}

_TRAY_RGB: dict[SessionState, tuple[int, int, int]] = {
    SessionState.IDLE: (34, 197, 94),
    SessionState.RECORDING: (220, 38, 38),
    SessionState.TRANSCRIBING: (245, 158, 11),
    SessionState.COMPLETED: (34, 197, 94),
    SessionState.ERROR: (239, 68, 68),
}


def _resolve_app_icon_path() -> Path | None:
    """Return the path to the bundled AudioFlow ICO icon when present."""
    candidate = get_project_root() / "assets" / "audioflow.ico"
    return candidate if candidate.is_file() else None


def _create_tray_image(color_rgb: tuple[int, int, int]) -> Image.Image:
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.ellipse((4, 4, 60, 60), fill=(15, 20, 27, 255))
    draw.ellipse((14, 14, 50, 50), fill=(*color_rgb, 255))
    return img


def _format_duration(seconds: float) -> str:
    total = max(0, int(seconds))
    hours, rem = divmod(total, 3600)
    minutes, secs = divmod(rem, 60)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}"


def _format_compact_duration(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    if total <= 0:
        return ""
    hours, rem = divmod(total, 3600)
    minutes, secs = divmod(rem, 60)
    if hours > 0:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"


def _format_short_date(iso_str: str) -> str:
    if not iso_str:
        return ""
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.astimezone().strftime("%d %b").lstrip("0")
    except ValueError:
        return iso_str[:10]


def _format_session_meta(item: dict[str, object]) -> str:
    parts: list[str] = []
    date_txt = _format_short_date(str(item.get("started_at") or ""))
    if date_txt:
        parts.append(date_txt)
    dur_val = float(item.get("duration_seconds") or 0.0)
    dur_txt = _format_compact_duration(dur_val)
    if dur_txt:
        parts.append(dur_txt)
    spk_count = int(item.get("speaker_count") or 0)
    if spk_count == 1:
        parts.append("1 speaker")
    elif spk_count > 1:
        parts.append(f"{spk_count} speakers")
    elif not item.get("wispr_meeting_id"):
        parts.append("Local")
    return " · ".join(parts) if parts else ("Wispr Flow" if item.get("wispr_meeting_id") else "Local")


def _nearest_interval_label(seconds: float) -> str:
    best_label = "Every 2 min"
    best_diff = float("inf")
    for label, val in _SYNC_INTERVAL_LABELS.items():
        diff = abs(val - float(seconds))
        if diff < best_diff:
            best_diff = diff
            best_label = label
    return best_label


class AudioFlowApp(ctk.CTk):
    """Minimal Wispr-First desktop companion with Cloud, Archive, Local, and Settings views."""

    def __init__(
        self,
        config: AppConfig,
        session_manager: SessionManager | None = None,
        enable_tray: bool = True,
        persist_config_path: Path | None = None,
        wispr_capabilities: WisprCapabilities | None = None,
    ) -> None:
        super().__init__()
        self._config = config
        self._closing = False
        self._enable_tray = enable_tray
        self._persist_config_path = persist_config_path
        self._wispr_caps = wispr_capabilities or detect_wispr_desktop_app()
        self._tray_icon: pystray.Icon | None = None
        self._tray_thread: threading.Thread | None = None
        self._pending_candidate: MeetingCandidate | None = None
        self._pending_recovery: RecoverableSession | None = None
        self._bars_active = False
        self._last_device_sig: tuple[tuple[str, ...], tuple[str, ...], str | None, str | None] | None = None
        self._last_hotplug_check = time.monotonic()
        self._hotplug_busy = False
        self._session_label_map: dict[str, dict[str, object]] = {}
        self._selected_session_dir: Path | None = None
        self._cloud_meetings: list[WisprMeetingSummary] = []
        self._cloud_loading = False
        self._cloud_loaded_once = False
        self._ui_queue: queue.SimpleQueue[object] = queue.SimpleQueue()
        self._current_view: str = "home"

        self.title("AudioFlow")
        icon_path = _resolve_app_icon_path()
        if icon_path is not None:
            try:
                self.iconbitmap(default=str(icon_path))
            except Exception:
                pass
        self.geometry("460x660")
        self.minsize(420, 600)
        ctk.set_appearance_mode("dark")
        ctk.set_default_color_theme("blue")
        self.configure(fg_color=_BG)

        self._manager = session_manager or SessionManager(
            config=config,
            on_state_change=self._on_manager_state_change,
            on_transcription_complete=self._on_transcription_complete,
            on_meeting_detected=self._on_meeting_detected,
            on_meeting_state_changed=self._on_meeting_state_changed,
            on_live_segment=self._on_live_segment,
            on_error=self._on_manager_error,
            on_wispr_status_change=self._on_wispr_status_change,
            on_wispr_imported=self._on_wispr_imported,
        )
        if session_manager is not None and getattr(session_manager, "_on_live_segment", None) is None:
            session_manager._on_live_segment = self._on_live_segment
        if session_manager is not None and getattr(session_manager, "_on_wispr_status_change", None) is None:
            session_manager._on_wispr_status_change = self._on_wispr_status_change
        if session_manager is not None and getattr(session_manager, "_on_wispr_imported", None) is None:
            session_manager._on_wispr_imported = self._on_wispr_imported

        self._build_ui()
        self.refresh_devices()
        self._refresh_asr_status_ui()
        self.protocol("WM_DELETE_WINDOW", self._on_close)

        self._manager.startup()
        self._refresh_wispr_ui()
        self._refresh_session_list()
        if self._manager.recoverable_sessions:
            self._show_recovery_banner(self._manager.recoverable_sessions[0])
        if self._enable_tray:
            self._start_tray_icon()

        self._show_view("home")
        self.after(100, self._poll_live_ui)

    # ------------------------------------------------------------------
    # Persistence helper
    # ------------------------------------------------------------------
    def _persist_settings(self) -> None:
        if self._persist_config_path is None:
            return
        try:
            save_user_settings(self._config, self._persist_config_path)
        except OSError:
            pass

    # ------------------------------------------------------------------
    # UI Construction
    # ------------------------------------------------------------------
    def _build_ui(self) -> None:
        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(1, weight=1)

        # Persistent top header
        self._header = ctk.CTkFrame(self, fg_color="transparent", height=54)
        self._header.grid(row=0, column=0, padx=22, pady=(16, 4), sticky="ew")
        self._header.grid_columnconfigure(1, weight=1)

        self._back_btn = ctk.CTkButton(
            self._header,
            text="←",
            width=36,
            height=34,
            corner_radius=10,
            fg_color=_SURFACE,
            hover_color=_SURFACE_HOVER,
            text_color=_TEXT,
            font=ctk.CTkFont(size=16, weight="bold"),
            command=lambda: self._show_view("home"),
        )
        self._header_title = ctk.CTkLabel(
            self._header,
            text="AudioFlow",
            font=ctk.CTkFont(size=22, weight="bold"),
            text_color=_TEXT,
            anchor="w",
        )
        self._header_title.grid(row=0, column=1, sticky="w")

        self._settings_btn = ctk.CTkButton(
            self._header,
            text="⚙",
            width=36,
            height=34,
            corner_radius=10,
            fg_color="transparent",
            hover_color=_SURFACE,
            text_color=_TEXT_MUTED,
            font=ctk.CTkFont(size=19),
            command=self._toggle_settings_view,
        )
        self._settings_btn.grid(row=0, column=2, sticky="e")

        # Main view container
        self._content = ctk.CTkFrame(self, fg_color="transparent")
        self._content.grid(row=1, column=0, padx=22, pady=(4, 8), sticky="nsew")
        self._content.grid_columnconfigure(0, weight=1)
        self._content.grid_rowconfigure(0, weight=1)

        self._views: dict[str, ctk.CTkFrame] = {}
        self._build_home_view()
        self._build_cloud_view()
        self._build_archive_view()
        self._build_local_view()
        self._build_settings_view()

        # Persistent bottom navigation bar: [ Cloud ] [ Archive ] [ Local ]
        self._nav_bar = ctk.CTkFrame(self, fg_color=_SURFACE, corner_radius=14, border_width=1, border_color=_BORDER)
        self._nav_bar.grid(row=2, column=0, padx=22, pady=(6, 18), sticky="ew")
        for col in range(3):
            self._nav_bar.grid_columnconfigure(col, weight=1, uniform="nav")

        self._nav_buttons: dict[str, ctk.CTkButton] = {}
        for idx, (view_id, label) in enumerate((("cloud", "Cloud"), ("archive", "Archive"), ("local", "Local"))):
            btn = ctk.CTkButton(
                self._nav_bar,
                text=label,
                height=38,
                corner_radius=10,
                fg_color="transparent",
                hover_color=_SURFACE_HOVER,
                text_color=_TEXT_MUTED,
                font=ctk.CTkFont(size=13, weight="bold"),
                command=lambda v=view_id: self._show_view(v),
            )
            btn.grid(row=0, column=idx, padx=5, pady=5, sticky="ew")
            self._nav_buttons[view_id] = btn

    def _build_home_view(self) -> None:
        frame = ctk.CTkFrame(self._content, fg_color="transparent")
        frame.grid_columnconfigure(0, weight=1)
        frame.grid_rowconfigure(6, weight=1)
        self._views["home"] = frame

        # Connection status row
        status_row = ctk.CTkFrame(frame, fg_color="transparent")
        status_row.grid(row=0, column=0, pady=(4, 18), sticky="ew")

        self._home_status_dot = ctk.CTkLabel(
            status_row,
            text="●",
            text_color=_TEXT_DIM,
            font=ctk.CTkFont(size=15),
        )
        self._home_status_dot.grid(row=0, column=0, padx=(0, 8), sticky="w")

        self._home_status_label = ctk.CTkLabel(
            status_row,
            text="Wispr Flow checking...",
            text_color=_TEXT_MUTED,
            font=ctk.CTkFont(size=14),
            anchor="w",
        )
        self._home_status_label.grid(row=0, column=1, sticky="w")

        # Conditional meeting detection banner (hidden until triggered)
        self._meeting_banner = ctk.CTkFrame(
            frame,
            fg_color=_BLUE_SOFT,
            corner_radius=12,
            border_width=1,
            border_color=_BLUE,
        )
        self._meeting_banner.grid_columnconfigure(0, weight=1)
        self._meeting_prompt_label = ctk.CTkLabel(
            self._meeting_banner,
            text="",
            font=ctk.CTkFont(size=12, weight="bold"),
            text_color=_TEXT,
            anchor="w",
            wraplength=360,
            justify="left",
        )
        self._meeting_prompt_label.grid(row=0, column=0, columnspan=2, padx=14, pady=(10, 6), sticky="w")

        self._authorize_btn = ctk.CTkButton(
            self._meeting_banner,
            text="Open Wispr Flow" if self._config.wispr_mcp.enabled else "Record Locally",
            height=32,
            corner_radius=8,
            fg_color=_BLUE,
            hover_color=_BLUE_HOVER,
            font=ctk.CTkFont(size=12, weight="bold"),
            command=self._on_meeting_banner_primary,
        )
        self._authorize_btn.grid(row=1, column=0, padx=(14, 6), pady=(0, 10), sticky="w")

        self._dismiss_btn = ctk.CTkButton(
            self._meeting_banner,
            text="Dismiss",
            height=32,
            width=82,
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            text_color=_TEXT_MUTED,
            font=ctk.CTkFont(size=12),
            command=self._dismiss_detected_meeting,
        )
        self._dismiss_btn.grid(row=1, column=1, padx=(0, 14), pady=(0, 10), sticky="e")

        # Conditional interrupted session recovery banner
        self._recovery_banner = ctk.CTkFrame(
            frame,
            fg_color="#3B2508",
            corner_radius=12,
            border_width=1,
            border_color=_AMBER_DARK,
        )
        self._recovery_banner.grid_columnconfigure(0, weight=1)
        self._recovery_label = ctk.CTkLabel(
            self._recovery_banner,
            text="",
            font=ctk.CTkFont(size=12, weight="bold"),
            text_color="#FEF3C7",
            anchor="w",
            wraplength=360,
            justify="left",
        )
        self._recovery_label.grid(row=0, column=0, columnspan=2, padx=14, pady=(10, 6), sticky="w")

        self._recover_btn = ctk.CTkButton(
            self._recovery_banner,
            text="Recover & Transcribe",
            height=32,
            corner_radius=8,
            fg_color=_AMBER_DARK,
            hover_color="#92400E",
            font=ctk.CTkFont(size=12, weight="bold"),
            command=self._recover_interrupted_session,
        )
        self._recover_btn.grid(row=1, column=0, padx=(14, 6), pady=(0, 10), sticky="w")

        self._dismiss_recovery_btn = ctk.CTkButton(
            self._recovery_banner,
            text="Dismiss",
            height=32,
            width=82,
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            text_color=_TEXT_MUTED,
            font=ctk.CTkFont(size=12),
            command=self._dismiss_recovery_session,
        )
        self._dismiss_recovery_btn.grid(row=1, column=1, padx=(0, 14), pady=(0, 10), sticky="e")

        # Centered Primary Action Button (reflects verified capability)
        cta_box = ctk.CTkFrame(frame, fg_color="transparent")
        cta_box.grid(row=3, column=0, pady=(16, 18), sticky="ew")
        cta_box.grid_columnconfigure(0, weight=1)

        primary_label = (
            self._wispr_caps.primary_action_label
            if self._config.wispr_mcp.enabled
            else "Start local recording"
        )
        self._primary_action_btn = ctk.CTkButton(
            cta_box,
            text=primary_label,
            height=48,
            width=220,
            corner_radius=12,
            fg_color=_BLUE,
            hover_color=_BLUE_HOVER,
            text_color="#FFFFFF",
            font=ctk.CTkFont(size=15, weight="bold"),
            command=self._on_primary_action_clicked,
        )
        self._primary_action_btn.grid(row=0, column=0, pady=(0, 4))

        self._home_feedback_label = ctk.CTkLabel(
            cta_box,
            text="",
            text_color=_TEXT_DIM,
            font=ctk.CTkFont(size=11),
        )
        self._home_feedback_label.grid(row=1, column=0)

        # Meeting detection toggle row
        detect_row = ctk.CTkFrame(
            frame,
            fg_color=_SURFACE,
            corner_radius=12,
            border_width=1,
            border_color=_BORDER,
        )
        detect_row.grid(row=4, column=0, pady=(4, 22), sticky="ew")
        detect_row.grid_columnconfigure(0, weight=1)

        ctk.CTkLabel(
            detect_row,
            text="Meeting detection",
            font=ctk.CTkFont(size=14, weight="bold"),
            text_color=_TEXT,
            anchor="w",
        ).grid(row=0, column=0, padx=(16, 8), pady=14, sticky="w")

        self._autodetect_state_lbl = ctk.CTkLabel(
            detect_row,
            text="ON" if self._config.meeting_detection.enabled else "OFF",
            font=ctk.CTkFont(size=12, weight="bold"),
            text_color=_GREEN if self._config.meeting_detection.enabled else _TEXT_DIM,
        )
        self._autodetect_state_lbl.grid(row=0, column=1, padx=(0, 8), pady=14)

        self._autodetect_var = ctk.BooleanVar(value=self._config.meeting_detection.enabled)
        self._autodetect_switch = ctk.CTkSwitch(
            detect_row,
            text="",
            width=46,
            variable=self._autodetect_var,
            progress_color=_GREEN_DARK,
            button_color="#FFFFFF",
            command=self._on_toggle_autodetect,
        )
        self._autodetect_switch.grid(row=0, column=2, padx=(0, 14), pady=14, sticky="e")

        # Recent transcripts header + hairline divider
        recent_hdr = ctk.CTkFrame(frame, fg_color="transparent")
        recent_hdr.grid(row=5, column=0, sticky="ew")
        recent_hdr.grid_columnconfigure(0, weight=1)

        ctk.CTkLabel(
            recent_hdr,
            text="Recent transcripts",
            font=ctk.CTkFont(size=14, weight="bold"),
            text_color=_TEXT,
            anchor="w",
        ).grid(row=0, column=0, pady=(0, 8), sticky="w")

        ctk.CTkFrame(recent_hdr, fg_color=_BORDER, height=1).grid(row=1, column=0, sticky="ew")

        # Recent transcripts list
        self._recent_list_frame = ctk.CTkFrame(frame, fg_color="transparent")
        self._recent_list_frame.grid(row=6, column=0, pady=(8, 4), sticky="nsew")
        self._recent_list_frame.grid_columnconfigure(0, weight=1)

    def _build_cloud_view(self) -> None:
        frame = ctk.CTkFrame(self._content, fg_color="transparent")
        frame.grid_columnconfigure(0, weight=1)
        frame.grid_rowconfigure(2, weight=1)
        frame.grid_rowconfigure(3, weight=1)
        self._views["cloud"] = frame

        # Top Wispr Flow status card
        self._wispr_frame = ctk.CTkFrame(
            frame,
            fg_color=_SURFACE,
            corner_radius=12,
            border_width=1,
            border_color=_BORDER,
        )
        self._wispr_frame.grid(row=0, column=0, pady=(0, 10), sticky="ew")
        self._wispr_frame.grid_columnconfigure(0, weight=1)

        # Create widgets unconditionally so tests & callbacks always find them.
        self._wispr_badge = ctk.CTkLabel(
            self._wispr_frame,
            text="DISCONNECTED",
            fg_color=_SURFACE_ALT,
            text_color="#FFFFFF",
            corner_radius=6,
            width=102,
            height=24,
            font=ctk.CTkFont(size=11, weight="bold"),
        )
        self._wispr_autosync_var = ctk.BooleanVar(value=self._config.wispr_mcp.auto_sync_enabled)
        self._wispr_autosync_switch = ctk.CTkSwitch(
            self._wispr_frame,
            text="Auto-sync",
            variable=self._wispr_autosync_var,
            progress_color=_GREEN_DARK,
            font=ctk.CTkFont(size=12),
            command=self._on_toggle_wispr_autosync,
        )
        self._wispr_sync_btn = ctk.CTkButton(
            self._wispr_frame,
            text="Refresh",
            width=82,
            height=30,
            corner_radius=8,
            fg_color=_BLUE,
            hover_color=_BLUE_HOVER,
            font=ctk.CTkFont(size=12, weight="bold"),
            command=self._on_wispr_sync_now,
        )
        self._wispr_status_label = ctk.CTkLabel(
            self._wispr_frame,
            text="Wispr Flow: initializing...",
            font=ctk.CTkFont(size=11),
            text_color=_TEXT_MUTED,
            anchor="w",
            wraplength=380,
            justify="left",
        )

        if self._config.wispr_mcp.enabled:
            self._wispr_badge.grid(row=0, column=0, padx=(12, 6), pady=(12, 4), sticky="w")
            self._wispr_autosync_switch.grid(row=0, column=1, padx=6, pady=(12, 4), sticky="e")
            self._wispr_sync_btn.grid(row=0, column=2, padx=(4, 12), pady=(12, 4), sticky="e")
            self._wispr_status_label.grid(
                row=1, column=0, columnspan=3, padx=12, pady=(2, 12), sticky="ew"
            )
        else:
            ctk.CTkLabel(
                self._wispr_frame,
                text="Wispr Flow cloud sync is disabled in configuration.",
                font=ctk.CTkFont(size=12),
                text_color=_TEXT_MUTED,
                anchor="w",
            ).grid(row=0, column=0, padx=14, pady=14, sticky="w")

        hdr = ctk.CTkFrame(frame, fg_color="transparent")
        hdr.grid(row=1, column=0, pady=(2, 4), sticky="ew")
        hdr.grid_columnconfigure(0, weight=1)
        ctk.CTkLabel(
            hdr,
            text="Wispr Flow meetings",
            font=ctk.CTkFont(size=13, weight="bold"),
            text_color=_TEXT,
            anchor="w",
        ).grid(row=0, column=0, sticky="w")

        self._cloud_list_frame = ctk.CTkScrollableFrame(
            frame,
            fg_color=_SURFACE,
            corner_radius=12,
            border_width=1,
            border_color=_BORDER,
            height=165,
        )
        self._cloud_list_frame.grid(row=2, column=0, pady=(2, 10), sticky="nsew")
        self._cloud_list_frame.grid_columnconfigure(0, weight=1)

        self._cloud_preview_box = ctk.CTkTextbox(
            frame,
            fg_color=_SURFACE,
            border_width=1,
            border_color=_BORDER,
            corner_radius=12,
            font=ctk.CTkFont(size=12),
            wrap="word",
            height=160,
        )
        self._cloud_preview_box.grid(row=3, column=0, pady=(0, 4), sticky="nsew")
        self._cloud_preview_box.insert("1.0", "Select a cloud meeting to read or import offline.\n")
        self._cloud_preview_box.configure(state="disabled")

    def _build_archive_view(self) -> None:
        frame = ctk.CTkFrame(self._content, fg_color="transparent")
        frame.grid_columnconfigure(0, weight=1)
        frame.grid_rowconfigure(2, weight=1)
        frame.grid_rowconfigure(3, weight=2)
        self._views["archive"] = frame

        # Compact selector + export toolbar
        bar = ctk.CTkFrame(
            frame,
            fg_color=_SURFACE,
            corner_radius=12,
            border_width=1,
            border_color=_BORDER,
        )
        bar.grid(row=0, column=0, pady=(0, 8), sticky="ew")
        bar.grid_columnconfigure(0, weight=1)

        self._session_var = ctk.StringVar(value="No saved sessions")
        self._session_menu = ctk.CTkOptionMenu(
            bar,
            variable=self._session_var,
            values=["No saved sessions"],
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            button_color=_BLUE,
            button_hover_color=_BLUE_HOVER,
            command=self._on_session_selected,
        )
        self._session_menu.grid(row=0, column=0, columnspan=3, padx=10, pady=(10, 6), sticky="ew")

        self._export_btn = ctk.CTkButton(
            bar,
            text="Export...",
            height=30,
            corner_radius=8,
            fg_color=_BLUE,
            hover_color=_BLUE_HOVER,
            state="disabled",
            font=ctk.CTkFont(size=12, weight="bold"),
            command=self._on_export_session,
        )
        self._export_btn.grid(row=1, column=0, padx=(10, 4), pady=(0, 10), sticky="ew")

        self._open_tx_btn = ctk.CTkButton(
            bar,
            text="Open",
            width=72,
            height=30,
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            state="disabled",
            font=ctk.CTkFont(size=12),
            command=self._open_transcript,
        )
        self._open_tx_btn.grid(row=1, column=1, padx=4, pady=(0, 10))

        self._open_folder_btn = ctk.CTkButton(
            bar,
            text="Folder",
            width=72,
            height=30,
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            state="disabled",
            font=ctk.CTkFont(size=12),
            command=self._open_session_folder,
        )
        self._open_folder_btn.grid(row=1, column=2, padx=(4, 10), pady=(0, 10))

        ctk.CTkLabel(
            frame,
            text="Saved offline",
            font=ctk.CTkFont(size=12, weight="bold"),
            text_color=_TEXT_MUTED,
            anchor="w",
        ).grid(row=1, column=0, pady=(0, 4), sticky="w")

        self._archive_list_frame = ctk.CTkScrollableFrame(
            frame,
            fg_color=_SURFACE,
            corner_radius=12,
            border_width=1,
            border_color=_BORDER,
            height=130,
        )
        self._archive_list_frame.grid(row=2, column=0, pady=(0, 8), sticky="nsew")
        self._archive_list_frame.grid_columnconfigure(0, weight=1)

        self._preview_box = ctk.CTkTextbox(
            frame,
            fg_color=_SURFACE,
            border_width=1,
            border_color=_BORDER,
            corner_radius=12,
            font=ctk.CTkFont(size=12),
            wrap="word",
        )
        self._preview_box.grid(row=3, column=0, pady=(0, 4), sticky="nsew")
        self._preview_box.insert("1.0", "No transcript selected.\n")
        self._preview_box.configure(state="disabled")

    def _build_local_view(self) -> None:
        frame = ctk.CTkFrame(self._content, fg_color="transparent")
        frame.grid_columnconfigure(0, weight=1)
        frame.grid_rowconfigure(4, weight=1)
        self._views["local"] = frame

        # Offline-only indicator card
        status_card = ctk.CTkFrame(
            frame,
            fg_color=_SURFACE,
            corner_radius=14,
            border_width=1,
            border_color=_BORDER,
        )
        status_card.grid(row=0, column=0, pady=(0, 10), sticky="ew")
        status_card.grid_columnconfigure(0, weight=1)

        badge_row = ctk.CTkFrame(status_card, fg_color="transparent")
        badge_row.grid(row=0, column=0, padx=14, pady=(12, 2), sticky="ew")
        self._local_status_dot = ctk.CTkLabel(badge_row, text="●", text_color=_GREEN, font=ctk.CTkFont(size=14))
        self._local_status_dot.grid(row=0, column=0, padx=(0, 6))
        self._local_status_label = ctk.CTkLabel(
            badge_row,
            text="Offline only · Ready",
            text_color=_TEXT,
            font=ctk.CTkFont(size=13, weight="bold"),
        )
        self._local_status_label.grid(row=0, column=1, sticky="w")

        self._duration_label = ctk.CTkLabel(
            status_card,
            text="00:00:00",
            font=ctk.CTkFont(family="Consolas", size=34, weight="bold"),
            text_color=_TEXT,
        )
        self._duration_label.grid(row=1, column=0, pady=(4, 10))

        btn_row = ctk.CTkFrame(status_card, fg_color="transparent")
        btn_row.grid(row=2, column=0, padx=14, pady=(0, 14), sticky="ew")
        btn_row.grid_columnconfigure((0, 1), weight=1, uniform="locbtn")

        self._start_btn = ctk.CTkButton(
            btn_row,
            text="Start recording",
            height=42,
            corner_radius=10,
            fg_color=_BLUE,
            hover_color=_BLUE_HOVER,
            font=ctk.CTkFont(size=13, weight="bold"),
            command=self._on_start_clicked,
        )
        self._start_btn.grid(row=0, column=0, padx=(0, 6), sticky="ew")

        self._stop_btn = ctk.CTkButton(
            btn_row,
            text="Stop and transcribe",
            height=42,
            corner_radius=10,
            fg_color=_RED_DARK,
            hover_color="#7F1D1D",
            state="disabled",
            font=ctk.CTkFont(size=13, weight="bold"),
            command=self._on_stop_clicked,
        )
        self._stop_btn.grid(row=0, column=1, padx=(6, 0), sticky="ew")

        # Compact level & progress meters
        meters = ctk.CTkFrame(
            frame,
            fg_color=_SURFACE,
            corner_radius=12,
            border_width=1,
            border_color=_BORDER,
        )
        meters.grid(row=1, column=0, pady=(0, 8), sticky="ew")
        meters.grid_columnconfigure(1, weight=1)

        ctk.CTkLabel(meters, text="Mic", text_color=_TEXT_MUTED, font=ctk.CTkFont(size=11)).grid(
            row=0, column=0, padx=(12, 8), pady=(10, 4), sticky="w"
        )
        self._mic_bar = ctk.CTkProgressBar(meters, height=8, progress_color=_GREEN)
        self._mic_bar.set(0.0)
        self._mic_bar.grid(row=0, column=1, padx=(0, 12), pady=(10, 4), sticky="ew")

        ctk.CTkLabel(meters, text="System", text_color=_TEXT_MUTED, font=ctk.CTkFont(size=11)).grid(
            row=1, column=0, padx=(12, 8), pady=4, sticky="w"
        )
        self._sys_bar = ctk.CTkProgressBar(meters, height=8, progress_color=_BLUE)
        self._sys_bar.set(0.0)
        self._sys_bar.grid(row=1, column=1, padx=(0, 12), pady=4, sticky="ew")

        ctk.CTkLabel(meters, text="Status", text_color=_TEXT_MUTED, font=ctk.CTkFont(size=11)).grid(
            row=2, column=0, padx=(12, 8), pady=(4, 10), sticky="w"
        )
        self._finalize_bar = ctk.CTkProgressBar(meters, height=8, progress_color=_BLUE)
        self._finalize_bar.set(0.0)
        self._finalize_bar.grid(row=2, column=1, padx=(0, 12), pady=(4, 10), sticky="ew")

        # Audio warning banner (hidden unless warnings exist)
        self._audio_warning_banner = ctk.CTkFrame(frame, fg_color="#3B2508", corner_radius=10)
        self._audio_warning_banner.grid_columnconfigure(0, weight=1)
        self._audio_warning_label = ctk.CTkLabel(
            self._audio_warning_banner,
            text="",
            font=ctk.CTkFont(size=11, weight="bold"),
            text_color="#FEF3C7",
            anchor="w",
            wraplength=380,
            justify="left",
        )
        self._audio_warning_label.grid(row=0, column=0, padx=12, pady=6, sticky="ew")

        # Resulting transcript area
        tx_hdr = ctk.CTkFrame(frame, fg_color="transparent")
        tx_hdr.grid(row=3, column=0, pady=(4, 4), sticky="ew")
        tx_hdr.grid_columnconfigure(0, weight=1)
        ctk.CTkLabel(
            tx_hdr,
            text="Local transcript",
            font=ctk.CTkFont(size=13, weight="bold"),
            text_color=_TEXT,
            anchor="w",
        ).grid(row=0, column=0, sticky="w")
        self._local_export_btn = ctk.CTkButton(
            tx_hdr,
            text="Export...",
            width=76,
            height=26,
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            state="disabled",
            font=ctk.CTkFont(size=11),
            command=self._on_export_session,
        )
        self._local_export_btn.grid(row=0, column=1, sticky="e")

        self._local_preview_box = ctk.CTkTextbox(
            frame,
            fg_color=_SURFACE,
            border_width=1,
            border_color=_BORDER,
            corner_radius=12,
            font=ctk.CTkFont(size=12),
            wrap="word",
        )
        self._local_preview_box.grid(row=4, column=0, pady=(0, 4), sticky="nsew")
        self._local_preview_box.insert(
            "1.0",
            "Local mode records on this device and transcribes completely offline.\n"
            "Audio is never sent to any cloud provider.\n",
        )
        self._local_preview_box.configure(state="disabled")

    def _build_settings_view(self) -> None:
        frame = ctk.CTkFrame(self._content, fg_color="transparent")
        frame.grid_columnconfigure(0, weight=1)
        frame.grid_rowconfigure(0, weight=1)
        self._views["settings"] = frame

        scroll = ctk.CTkScrollableFrame(frame, fg_color="transparent")
        scroll.grid(row=0, column=0, sticky="nsew")
        scroll.grid_columnconfigure(0, weight=1)

        def _card(title: str, row: int) -> ctk.CTkFrame:
            card = ctk.CTkFrame(
                scroll,
                fg_color=_SURFACE,
                corner_radius=12,
                border_width=1,
                border_color=_BORDER,
            )
            card.grid(row=row, column=0, pady=(0, 10), sticky="ew")
            card.grid_columnconfigure(1, weight=1)
            ctk.CTkLabel(
                card,
                text=title,
                font=ctk.CTkFont(size=12, weight="bold"),
                text_color=_BLUE,
                anchor="w",
            ).grid(row=0, column=0, columnspan=3, padx=12, pady=(10, 6), sticky="w")
            return card

        # 1. Audio Devices
        dev_card = _card("Audio Devices", 0)
        ctk.CTkLabel(dev_card, text="Microphone:", text_color=_TEXT_MUTED, font=ctk.CTkFont(size=12)).grid(
            row=1, column=0, padx=(12, 6), pady=4, sticky="w"
        )
        self._mic_var = ctk.StringVar(value=self._config.audio.preferred_mic_name or "System Default")
        self._mic_menu = ctk.CTkOptionMenu(
            dev_card,
            variable=self._mic_var,
            values=["System Default"],
            fg_color=_SURFACE_ALT,
            button_color=_BLUE,
            command=self._on_device_selected,
        )
        self._mic_menu.grid(row=1, column=1, padx=4, pady=4, sticky="ew")

        self._refresh_btn = ctk.CTkButton(
            dev_card,
            text="Refresh",
            width=72,
            height=28,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            command=self.refresh_devices,
        )
        self._refresh_btn.grid(row=1, column=2, rowspan=2, padx=(4, 12), pady=4)

        ctk.CTkLabel(dev_card, text="Loopback:", text_color=_TEXT_MUTED, font=ctk.CTkFont(size=12)).grid(
            row=2, column=0, padx=(12, 6), pady=(4, 12), sticky="w"
        )
        self._loopback_var = ctk.StringVar(value=self._config.audio.preferred_loopback_name or "System Default")
        self._loopback_menu = ctk.CTkOptionMenu(
            dev_card,
            variable=self._loopback_var,
            values=["System Default"],
            fg_color=_SURFACE_ALT,
            button_color=_BLUE,
            command=self._on_device_selected,
        )
        self._loopback_menu.grid(row=2, column=1, padx=4, pady=(4, 12), sticky="ew")

        # 2. ASR Model & Recording
        asr_card = _card("ASR Model & Recording", 1)
        ctk.CTkLabel(asr_card, text="Engine:", text_color=_TEXT_MUTED, font=ctk.CTkFont(size=12)).grid(
            row=1, column=0, padx=(12, 6), pady=4, sticky="w"
        )
        initial_mode = self._manager.get_active_provider_info().get("requested_mode", "whisperx_sherpa")
        initial_label = _MODE_TO_LABEL.get(str(initial_mode), "WhisperX + Sherpa (Diarized)")
        self._engine_var = ctk.StringVar(value=initial_label)
        self._engine_menu = ctk.CTkOptionMenu(
            asr_card,
            variable=self._engine_var,
            values=list(_ENGINE_LABELS.keys()),
            fg_color=_SURFACE_ALT,
            button_color=_BLUE,
            command=self._on_engine_selected,
        )
        self._engine_menu.grid(row=1, column=1, columnspan=2, padx=(4, 12), pady=4, sticky="ew")

        self._progressive_var = ctk.BooleanVar(value=self._config.transcription.progressive_enabled)
        self._progressive_switch = ctk.CTkSwitch(
            asr_card,
            text="Progressive transcription",
            variable=self._progressive_var,
            progress_color=_BLUE,
            font=ctk.CTkFont(size=12),
            command=self._on_toggle_progressive,
        )
        self._progressive_switch.grid(row=2, column=0, columnspan=3, padx=12, pady=4, sticky="w")

        self._autostop_var = ctk.BooleanVar(value=self._config.meeting_detection.auto_stop_on_meeting_end)
        self._autostop_switch = ctk.CTkSwitch(
            asr_card,
            text="Auto-stop on meeting end",
            variable=self._autostop_var,
            progress_color=_BLUE,
            font=ctk.CTkFont(size=12),
            command=self._on_toggle_autostop,
        )
        self._autostop_switch.grid(row=3, column=0, columnspan=3, padx=12, pady=(4, 12), sticky="w")

        # 3. Cloud Provider (Optional)
        cloud_card = _card("Cloud Provider (Optional)", 2)
        self._cloud_badge = ctk.CTkLabel(
            cloud_card,
            text="OFFLINE",
            fg_color=_GREEN_DARK,
            text_color="#FFFFFF",
            corner_radius=6,
            width=74,
            height=22,
            font=ctk.CTkFont(size=11, weight="bold"),
        )
        self._cloud_badge.grid(row=0, column=2, padx=(4, 12), pady=(10, 6), sticky="e")

        ctk.CTkLabel(cloud_card, text="Provider:", text_color=_TEXT_MUTED, font=ctk.CTkFont(size=12)).grid(
            row=1, column=0, padx=(12, 6), pady=4, sticky="w"
        )
        initial_cloud_id = str(self._config.cloud_transcription.provider or "disabled")
        initial_cloud_label = _CLOUD_ID_TO_LABEL.get(initial_cloud_id, "Groq Whisper Large v3 Turbo")
        self._cloud_provider_var = ctk.StringVar(value=initial_cloud_label)
        self._cloud_provider_menu = ctk.CTkOptionMenu(
            cloud_card,
            variable=self._cloud_provider_var,
            values=list(_CLOUD_PROVIDER_LABELS.keys()),
            fg_color=_SURFACE_ALT,
            button_color=_BLUE,
            command=self._on_cloud_provider_selected,
        )
        self._cloud_provider_menu.grid(row=1, column=1, columnspan=2, padx=(4, 12), pady=4, sticky="ew")

        self._cloud_fallback_var = ctk.BooleanVar(value=self._config.cloud_transcription.fallback_to_local)
        self._cloud_fallback_switch = ctk.CTkSwitch(
            cloud_card,
            text="Local fallback when unavailable",
            variable=self._cloud_fallback_var,
            progress_color=_BLUE,
            font=ctk.CTkFont(size=12),
            command=self._on_toggle_cloud_fallback,
        )
        self._cloud_fallback_switch.grid(row=2, column=0, columnspan=3, padx=12, pady=(4, 12), sticky="w")

        # 4. Synchronization
        sync_card = _card("Wispr Synchronization", 3)
        ctk.CTkLabel(sync_card, text="Interval:", text_color=_TEXT_MUTED, font=ctk.CTkFont(size=12)).grid(
            row=1, column=0, padx=(12, 6), pady=4, sticky="w"
        )
        self._sync_interval_var = ctk.StringVar(
            value=_nearest_interval_label(self._config.wispr_mcp.auto_sync_interval_seconds)
        )
        self._sync_interval_menu = ctk.CTkOptionMenu(
            sync_card,
            variable=self._sync_interval_var,
            values=list(_SYNC_INTERVAL_LABELS.keys()),
            fg_color=_SURFACE_ALT,
            button_color=_BLUE,
            command=self._on_sync_interval_selected,
        )
        self._sync_interval_menu.grid(row=1, column=1, columnspan=2, padx=(4, 12), pady=4, sticky="ew")

        self._reconnect_wispr_btn = ctk.CTkButton(
            sync_card,
            text="Connect / Re-authenticate",
            height=30,
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            font=ctk.CTkFont(size=12),
            command=self._on_wispr_reconnect,
        )
        self._reconnect_wispr_btn.grid(row=2, column=0, columnspan=3, padx=12, pady=4, sticky="ew")

        caps_note = ctk.CTkLabel(
            sync_card,
            text=self._wispr_caps.limitation_summary,
            font=ctk.CTkFont(size=11),
            text_color=_TEXT_DIM,
            anchor="w",
            wraplength=350,
            justify="left",
        )
        caps_note.grid(row=3, column=0, columnspan=3, padx=12, pady=(2, 12), sticky="ew")

        # 5. Storage Location
        store_card = _card("Storage Location", 4)
        self._tx_status_label = ctk.CTkLabel(
            store_card,
            text=f"{self._config.resolved_storage_dir()}",
            font=ctk.CTkFont(size=11),
            text_color=_TEXT_MUTED,
            anchor="w",
            wraplength=350,
            justify="left",
        )
        self._tx_status_label.grid(row=1, column=0, columnspan=3, padx=12, pady=(0, 6), sticky="ew")

        ctk.CTkButton(
            store_card,
            text="Change Folder...",
            height=28,
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            font=ctk.CTkFont(size=12),
            command=self._on_change_storage_dir,
        ).grid(row=2, column=0, columnspan=2, padx=(12, 6), pady=(0, 6), sticky="ew")

        ctk.CTkButton(
            store_card,
            text="Open",
            width=72,
            height=28,
            corner_radius=8,
            fg_color=_SURFACE_ALT,
            hover_color=_SURFACE_HOVER,
            font=ctk.CTkFont(size=12),
            command=self._open_session_folder,
        ).grid(row=2, column=2, padx=(0, 12), pady=(0, 6))

        ctk.CTkLabel(
            store_card,
            text=f"Retention policy: {self._config.retention_days} days",
            font=ctk.CTkFont(size=11),
            text_color=_TEXT_DIM,
            anchor="w",
        ).grid(row=3, column=0, columnspan=3, padx=12, pady=(0, 12), sticky="w")

        # 6. Diagnostics & Quotas
        diag_card = _card("Diagnostics & Quotas", 5)
        self._provider_label = ctk.CTkLabel(
            diag_card,
            text="Provider: whisperx_sherpa | Backlog: 0 chunks",
            font=ctk.CTkFont(size=11),
            text_color=_TEXT_MUTED,
            anchor="w",
            wraplength=350,
            justify="left",
        )
        self._provider_label.grid(row=1, column=0, columnspan=3, padx=12, pady=(0, 4), sticky="ew")

        self._cloud_quota_label = ctk.CTkLabel(
            diag_card,
            text="Cloud: Disabled | Quota: 0/10 RPM | Fallback: Local",
            font=ctk.CTkFont(size=11),
            text_color=_TEXT_DIM,
            anchor="w",
            wraplength=350,
            justify="left",
        )
        self._cloud_quota_label.grid(row=2, column=0, columnspan=3, padx=12, pady=(0, 12), sticky="ew")

    # ------------------------------------------------------------------
    # Navigation
    # ------------------------------------------------------------------
    def _show_view(self, view_name: str) -> None:
        if view_name not in self._views:
            return
        self._current_view = view_name
        for name, frame in self._views.items():
            if name == view_name:
                frame.grid(row=0, column=0, sticky="nsew")
            else:
                frame.grid_forget()

        titles = {
            "home": "AudioFlow",
            "cloud": "Cloud",
            "archive": "Archive",
            "local": "Local",
            "settings": "Settings",
        }
        self._header_title.configure(text=titles[view_name])
        if view_name == "home":
            self._back_btn.grid_forget()
            self._header_title.grid(row=0, column=0, columnspan=2, sticky="w")
        else:
            self._back_btn.grid(row=0, column=0, padx=(0, 10), sticky="w")
            self._header_title.grid(row=0, column=1, columnspan=1, sticky="w")

        self._settings_btn.configure(
            fg_color=_SURFACE_ALT if view_name == "settings" else "transparent",
            text_color=_TEXT if view_name == "settings" else _TEXT_MUTED,
        )

        for nav_id, btn in self._nav_buttons.items():
            active = nav_id == view_name
            btn.configure(
                fg_color=_BLUE if active else "transparent",
                hover_color=_BLUE_HOVER if active else _SURFACE_HOVER,
                text_color="#FFFFFF" if active else _TEXT_MUTED,
            )

        if view_name == "cloud" and self._config.wispr_mcp.enabled:
            if not self._cloud_loaded_once and self._manager.get_wispr_status().has_cached_auth:
                self._refresh_cloud_meetings_async()
        elif view_name == "archive":
            self._refresh_session_list()
        elif view_name == "settings":
            self._refresh_asr_status_ui()

    def _toggle_settings_view(self) -> None:
        if self._current_view == "settings":
            self._show_view("home")
        else:
            self._show_view("settings")

    # ------------------------------------------------------------------
    # Home / Wispr-First Actions
    # ------------------------------------------------------------------
    def _on_primary_action_clicked(self) -> None:
        if self._config.wispr_mcp.enabled:
            self._open_wispr_flow_action()
        else:
            self._show_view("local")

    def _open_wispr_flow_action(self) -> None:
        ok, message = open_wispr_flow(self._wispr_caps)
        self._home_feedback_label.configure(
            text="" if ok else message,
            text_color=_TEXT_MUTED if ok else _AMBER,
        )
        if not ok:
            self._tx_status_label.configure(text=message)

    def _on_meeting_banner_primary(self) -> None:
        candidate = self._pending_candidate
        self._pending_candidate = None
        self._hide_meeting_banner()
        if self._config.wispr_mcp.enabled:
            # Wispr-first mode: open Wispr Flow, never trigger a duplicate local recording.
            self._open_wispr_flow_action()
            return
        app_label = f"{candidate.app_name} ({candidate.window_title})" if candidate else None
        self._show_view("local")
        self._start_recording(
            trigger_mode="meeting_detected",
            meeting_app=app_label,
            meeting_candidate=candidate,
            local_only=True,
        )

    # ------------------------------------------------------------------
    # Devices & Local Recording
    # ------------------------------------------------------------------
    def _apply_device_discovery(self, discovery: DeviceDiscoveryResult, notify: bool = False) -> None:
        self._last_device_sig = device_signature(discovery)
        mic_names = ["System Default"] + [d.name for d in discovery.microphones]
        lb_names = ["System Default"] + [d.name for d in discovery.loopbacks]
        self._mic_menu.configure(values=mic_names)
        self._loopback_menu.configure(values=lb_names)
        if self._mic_var.get() not in mic_names:
            self._mic_var.set("System Default")
        if self._loopback_var.get() not in lb_names:
            self._loopback_var.set("System Default")
        if notify and self._manager.state == SessionState.IDLE:
            self._tx_status_label.configure(text="Audio devices updated")

    def refresh_devices(self) -> None:
        """Discover current Windows WASAPI devices without hardcoding indexes."""
        discovery = discover_wasapi_devices()
        self._apply_device_discovery(discovery, notify=False)

    def _on_device_selected(self, _choice: str) -> None:
        mic_name, lb_name = self._selected_devices()
        self._config.audio.preferred_mic_name = mic_name
        self._config.audio.preferred_loopback_name = lb_name
        self._persist_settings()

    def _selected_devices(self) -> tuple[str | None, str | None]:
        mic = self._mic_var.get()
        lb = self._loopback_var.get()
        return (
            None if mic == "System Default" else mic,
            None if lb == "System Default" else lb,
        )

    def _on_start_clicked(self) -> None:
        self._start_recording(
            trigger_mode="local_manual",
            meeting_app=None,
            meeting_candidate=None,
            local_only=True,
        )

    def _start_recording(
        self,
        trigger_mode: str,
        meeting_app: str | None,
        meeting_candidate: MeetingCandidate | None,
        local_only: bool = True,
    ) -> None:
        mic_name, lb_name = self._selected_devices()
        self._hide_meeting_banner()
        try:
            self._manager.authorize_and_start(
                trigger_mode=trigger_mode,
                meeting_app=meeting_app,
                mic_device_name=mic_name,
                loopback_device_name=lb_name,
                meeting_candidate=meeting_candidate,
                local_only=local_only,
            )
            self._open_folder_btn.configure(state="normal")
            self._open_tx_btn.configure(state="disabled")
            self._local_export_btn.configure(state="disabled")
            self._set_local_preview_text("Recording locally offline...\n")
        except Exception as exc:
            self._local_status_label.configure(text=f"Start failed: {exc}")
            self._tx_status_label.configure(text=f"Start failed: {exc}")

    def _on_stop_clicked(self) -> None:
        self._stop_btn.configure(state="disabled")
        try:
            self._manager.stop_and_transcribe()
        except Exception as exc:
            self._local_status_label.configure(text=f"Stop failed: {exc}")
            self._tx_status_label.configure(text=f"Stop failed: {exc}")

    # ------------------------------------------------------------------
    # Settings Callbacks
    # ------------------------------------------------------------------
    def _on_toggle_autodetect(self) -> None:
        enabled = bool(self._autodetect_var.get())
        self._config.meeting_detection.enabled = enabled
        self._manager.detector.set_enabled(enabled)
        self._autodetect_state_lbl.configure(
            text="ON" if enabled else "OFF",
            text_color=_GREEN if enabled else _TEXT_DIM,
        )
        self._persist_settings()

    def _on_toggle_autostop(self) -> None:
        self._config.meeting_detection.auto_stop_on_meeting_end = bool(self._autostop_var.get())
        self._persist_settings()

    def _on_engine_selected(self, choice: str) -> None:
        if self._engine_var.get() != choice:
            self._engine_var.set(choice)
        if choice.startswith("Free Cloud") or choice == "Fast Cloud Transcription":
            mode = ASRProviderMode.FAST_CLOUD
            if self._config.cloud_transcription.provider == "disabled":
                selected_pid = _CLOUD_PROVIDER_LABELS.get(self._cloud_provider_var.get(), "groq_whisper_v3_turbo")
                self._manager.set_cloud_provider(selected_pid)
        else:
            mode = _ENGINE_LABELS.get(choice, ASRProviderMode.AUTOMATIC_LOCAL)
        self._manager.set_provider_mode(mode)
        self._refresh_asr_status_ui()
        self._persist_settings()

    def _on_cloud_provider_selected(self, choice: str) -> None:
        if self._cloud_provider_var.get() != choice:
            self._cloud_provider_var.set(choice)
        provider_id = _CLOUD_PROVIDER_LABELS.get(choice, "groq_whisper_v3_turbo")
        self._manager.set_cloud_provider(provider_id)
        self._refresh_asr_status_ui()
        self._persist_settings()

    def _on_toggle_cloud_fallback(self) -> None:
        self._manager.set_cloud_fallback_to_local(bool(self._cloud_fallback_var.get()))
        self._refresh_asr_status_ui()
        self._persist_settings()

    def _on_toggle_progressive(self) -> None:
        self._manager.set_progressive_enabled(bool(self._progressive_var.get()))
        self._refresh_asr_status_ui()
        self._persist_settings()

    def _on_sync_interval_selected(self, choice: str) -> None:
        interval = _SYNC_INTERVAL_LABELS.get(choice, 120.0)
        self._config.wispr_mcp.auto_sync_interval_seconds = interval
        self._persist_settings()

    def _on_change_storage_dir(self) -> None:
        chosen = filedialog.askdirectory(
            title="Select AudioFlow Storage Folder",
            initialdir=str(self._config.resolved_storage_dir()),
        )
        if not chosen:
            return
        self._config.storage_dir = str(Path(chosen).resolve())
        self._tx_status_label.configure(text=str(self._config.resolved_storage_dir()))
        self._refresh_session_list()
        self._persist_settings()

    def _refresh_asr_status_ui(self) -> None:
        status = self._manager.get_progressive_status()
        cloud_status = self._manager.get_cloud_status()
        active_cid = str(cloud_status.get("active_cloud_provider") or "disabled")
        selected_pid = (
            active_cid
            if active_cid != "disabled"
            else _CLOUD_PROVIDER_LABELS.get(self._cloud_provider_var.get(), "groq_whisper_v3_turbo")
        )
        prov_map = cloud_status.get("providers") or {}
        sel_info = prov_map.get(selected_pid) or cloud_status.get("active_status") or {}
        quota = cloud_status.get("quota") or {}

        if status.active_provider == "blocked_fail_closed":
            self._cloud_badge.configure(text="BLOCKED", fg_color=_RED_DARK)
        elif status.is_cloud:
            self._cloud_badge.configure(text="CLOUD", fg_color=_AMBER_DARK)
        else:
            self._cloud_badge.configure(text="OFFLINE", fg_color=_GREEN_DARK)

        mode_txt = "progressive" if status.enabled else "batch"
        self._provider_label.configure(
            text=(
                f"Provider: {status.active_provider} ({mode_txt}) | "
                f"Backlog: {status.backlog_chunks} chunks ({status.backlog_audio_seconds:.0f}s) | "
                f"Done: {status.chunks_completed}/{status.chunks_enqueued}"
            )
        )
        fb_txt = "Local" if cloud_status.get("fallback_to_local", True) else "OFF (Fail-Closed)"
        rpm = int(quota.get("requests_last_minute", 0))
        max_rpm = int(quota.get("max_requests_per_minute", 10))
        rpd = int(quota.get("requests_last_day", 0))
        max_rpd = int(quota.get("max_requests_per_day", 100))
        daily_s = float(quota.get("daily_audio_seconds", 0.0))
        max_daily_s = int(quota.get("max_daily_audio_seconds", 28800))
        disp_name = str(sel_info.get("display_name") or self._cloud_provider_var.get())
        reason = str(sel_info.get("reason") or "Disabled")
        self._cloud_quota_label.configure(
            text=(
                f"Cloud: {disp_name} — {reason} | "
                f"Quota: {rpm}/{max_rpm} RPM, {rpd}/{max_rpd} RPD, {daily_s:.0f}/{max_daily_s}s/day | "
                f"Fallback: {fb_txt}"
            ),
            text_color="#86EFAC" if sel_info.get("ready") else _TEXT_MUTED,
        )
        if status.is_finalizing:
            self._finalize_bar.set(max(0.05, status.finalization_progress))
        elif self._manager.state == SessionState.COMPLETED:
            self._finalize_bar.set(1.0)
        else:
            self._finalize_bar.set(0.0)

    def _set_audio_warnings(self, warnings: list[str]) -> None:
        if not warnings:
            self._audio_warning_banner.grid_forget()
            return
        self._audio_warning_label.configure(text="Audio Warning: " + " | ".join(warnings))
        self._audio_warning_banner.grid(row=2, column=0, pady=(0, 6), sticky="ew")

    # ------------------------------------------------------------------
    # Live Segments & Meeting / Recovery Banners
    # ------------------------------------------------------------------
    def _on_live_segment(self, segment: TranscriptSegment) -> None:
        if self._closing:
            return
        self.after(0, lambda seg=segment: self._append_live_segment(seg))

    def _append_live_segment(self, seg: TranscriptSegment) -> None:
        total = max(0, int(round(seg.start)))
        end_t = max(0, int(round(seg.end)))
        s_str = f"{total // 60:02d}:{total % 60:02d}"
        e_str = f"{end_t // 60:02d}:{end_t % 60:02d}"
        line = f"[{s_str} - {e_str}] [{seg.source}] {seg.text}\n"
        self._local_preview_box.configure(state="normal")
        self._local_preview_box.insert("end", line)
        self._local_preview_box.see("end")
        self._local_preview_box.configure(state="disabled")

    def _dismiss_detected_meeting(self) -> None:
        if self._pending_candidate is not None:
            self._manager.detector.dismiss(self._pending_candidate.key)
            self._pending_candidate = None
        self._hide_meeting_banner()

    def _hide_meeting_banner(self) -> None:
        self._meeting_banner.grid_forget()

    def _show_recovery_banner(self, session: RecoverableSession) -> None:
        self._pending_recovery = session
        repaired_note = " (WAV repaired)" if session.repaired_wavs else ""
        self._recovery_label.configure(
            text=f"Interrupted local recording: {session.session_id}{repaired_note}."
        )
        self._recovery_banner.grid(row=2, column=0, pady=(0, 8), sticky="ew")

    def _hide_recovery_banner(self) -> None:
        self._recovery_banner.grid_forget()

    def _recover_interrupted_session(self) -> None:
        session = self._pending_recovery
        self._pending_recovery = None
        self._hide_recovery_banner()
        if session is not None:
            try:
                self._manager.recover_and_transcribe(session.session_dir)
                self._open_folder_btn.configure(state="normal")
                self._show_view("local")
            except Exception as exc:
                self._tx_status_label.configure(text=f"Recovery failed: {exc}")

    def _dismiss_recovery_session(self) -> None:
        session = self._pending_recovery
        self._pending_recovery = None
        self._hide_recovery_banner()
        if session is not None:
            self._manager.dismiss_recoverable_session(session.session_dir)

    def _on_meeting_detected(self, candidate: MeetingCandidate) -> None:
        if self._closing:
            return
        self.after(0, lambda c=candidate: self._show_meeting_banner(c))

    def _show_meeting_banner(self, candidate: MeetingCandidate) -> None:
        if self._manager.state in {SessionState.RECORDING, SessionState.TRANSCRIBING}:
            return
        self._pending_candidate = candidate
        if self._config.wispr_mcp.enabled:
            self._authorize_btn.configure(text="Open Wispr Flow")
            self._meeting_prompt_label.configure(
                text=f"Meeting detected · {candidate.app_name}\nOpen Wispr Flow to start Notetaker."
            )
            self._notify_tray(
                "AudioFlow — Meeting Detected",
                f"{candidate.app_name} detected. Open Wispr Flow to start Notetaker.",
            )
        else:
            self._authorize_btn.configure(text="Record Locally")
            self._meeting_prompt_label.configure(
                text=f"Meeting detected · {candidate.app_name}\nRecord locally offline?"
            )
            self._notify_tray(
                "AudioFlow — Meeting Detected",
                f"{candidate.app_name} detected. Open AudioFlow to record locally.",
            )
        self._meeting_banner.grid(row=1, column=0, pady=(0, 10), sticky="ew")

    def _on_meeting_state_changed(self, _state: MeetingState, _detail: str) -> None:
        return

    # ------------------------------------------------------------------
    # Session State Callbacks
    # ------------------------------------------------------------------
    def _on_manager_state_change(self, state: SessionState, message: str) -> None:
        if self._closing:
            return
        self.after(0, lambda s=state, m=message: self._apply_state_ui(s, m))

    def _apply_state_ui(self, state: SessionState, message: str) -> None:
        status_map = {
            SessionState.IDLE: (_GREEN, "Offline only · Ready"),
            SessionState.RECORDING: (_RED, "Recording locally..."),
            SessionState.TRANSCRIBING: (_AMBER, "Transcribing offline..."),
            SessionState.COMPLETED: (_GREEN, "Transcript ready"),
            SessionState.ERROR: (_RED, message or "Attention needed"),
        }
        dot_color, label_txt = status_map[state]
        self._local_status_dot.configure(text_color=dot_color)
        self._local_status_label.configure(text=label_txt)
        self._tx_status_label.configure(text=message)

        if state == SessionState.RECORDING:
            self._start_btn.configure(state="disabled")
            self._stop_btn.configure(state="normal")
            self._mic_menu.configure(state="disabled")
            self._loopback_menu.configure(state="disabled")
            self._refresh_btn.configure(state="disabled")
            self._engine_menu.configure(state="disabled")
            self._progressive_switch.configure(state="disabled")
            self._cloud_provider_menu.configure(state="disabled")
            self._cloud_fallback_switch.configure(state="disabled")
            self._set_audio_warnings([])
        elif state == SessionState.TRANSCRIBING:
            self._start_btn.configure(state="disabled")
            self._stop_btn.configure(state="disabled")
            self._engine_menu.configure(state="disabled")
            self._progressive_switch.configure(state="disabled")
            self._cloud_provider_menu.configure(state="disabled")
            self._cloud_fallback_switch.configure(state="disabled")
        else:
            self._start_btn.configure(state="normal")
            self._stop_btn.configure(state="disabled")
            self._mic_menu.configure(state="normal")
            self._loopback_menu.configure(state="normal")
            self._refresh_btn.configure(state="normal")
            self._engine_menu.configure(state="normal")
            self._progressive_switch.configure(state="normal")
            self._cloud_provider_menu.configure(state="normal")
            self._cloud_fallback_switch.configure(state="normal")

        self._refresh_asr_status_ui()
        if self._tray_icon is not None:
            try:
                self._tray_icon.icon = _create_tray_image(_TRAY_RGB[state])
                self._tray_icon.title = f"AudioFlow ({state.value})"
            except Exception:
                pass

    def _on_transcription_complete(self, session_dir: Path, result: TranscriptionResult) -> None:
        if self._closing:
            return
        self.after(0, lambda d=session_dir, r=result: self._handle_transcription_complete_ui(d, r))

    def _handle_transcription_complete_ui(self, session_dir: Path, result: TranscriptionResult) -> None:
        self._selected_session_dir = session_dir
        self._open_tx_btn.configure(state="normal")
        self._open_folder_btn.configure(state="normal")
        self._export_btn.configure(state="normal")
        self._local_export_btn.configure(state="normal")
        self._set_audio_warnings(result.audio_warnings)
        self._refresh_asr_status_ui()
        self._refresh_session_list(select_dir=session_dir)
        try:
            text = result.transcript_txt_path.read_text(encoding="utf-8")
        except OSError:
            text = f"Transcript saved to {result.transcript_txt_path}"
        self._set_preview_text(text)
        self._set_local_preview_text(text)
        self._notify_tray(
            "AudioFlow — Transcript Ready",
            f"Saved locally ({len(result.segments)} segments).",
        )

    # ------------------------------------------------------------------
    # Wispr Flow Sync & Cloud Meetings View
    # ------------------------------------------------------------------
    def _on_toggle_wispr_autosync(self) -> None:
        enabled = bool(self._wispr_autosync_var.get())
        self._manager.set_wispr_auto_sync(enabled)
        self._refresh_wispr_ui()
        self._persist_settings()

    def _on_wispr_sync_now(self) -> None:
        status = self._manager.get_wispr_status()
        interactive = not status.has_cached_auth
        self._wispr_sync_btn.configure(state="disabled")
        self._manager.trigger_wispr_sync(interactive=interactive)
        if status.has_cached_auth:
            self._refresh_cloud_meetings_async()

    def _on_wispr_reconnect(self) -> None:
        self._manager.trigger_wispr_sync(interactive=True)

    def _on_wispr_status_change(self, status: WisprSyncStatus) -> None:
        if self._closing:
            return
        self.after(0, lambda s=status: self._apply_wispr_status_ui(s))

    def _refresh_wispr_ui(self) -> None:
        self._apply_wispr_status_ui(self._manager.get_wispr_status())

    def _apply_wispr_status_ui(self, status: WisprSyncStatus) -> None:
        if self._closing:
            return

        # Home status line
        home_map = {
            "connected": (_GREEN, "Wispr Flow connected"),
            "syncing": (_AMBER, "Syncing with Wispr Flow..."),
            "error": (_RED, "Wispr Flow offline · retrying"),
            "auth_required": (_AMBER, "Wispr Flow sign-in needed"),
            "disconnected": (_TEXT_DIM, "Wispr Flow not connected"),
            "disabled": (_TEXT_DIM, "Local-only mode"),
        }
        dot_col, home_txt = home_map.get(status.state, (_TEXT_DIM, "Wispr Flow not connected"))
        self._home_status_dot.configure(text_color=dot_col)
        self._home_status_label.configure(text=home_txt, text_color=_TEXT if status.state == "connected" else _TEXT_MUTED)

        if not self._config.wispr_mcp.enabled:
            return

        badge_map = {
            "connected": ("CONNECTED", _GREEN_DARK),
            "syncing": ("SYNCING", _AMBER_DARK),
            "error": ("OFFLINE", _RED_DARK),
            "auth_required": ("SIGN IN", _AMBER_DARK),
            "disconnected": ("OFFLINE", _SURFACE_ALT),
            "disabled": ("DISABLED", _SURFACE_ALT),
        }
        badge_txt, badge_color = badge_map.get(status.state, ("OFFLINE", _SURFACE_ALT))
        self._wispr_badge.configure(text=badge_txt, fg_color=badge_color)
        self._wispr_sync_btn.configure(state="disabled" if status.state == "syncing" else "normal")
        if bool(self._wispr_autosync_var.get()) != status.auto_sync_enabled:
            self._wispr_autosync_var.set(status.auto_sync_enabled)

        ts_part = status.last_sync_at[:16].replace("T", " ") + " UTC" if status.last_sync_at else "Never"
        detail = status.last_sync_summary or "Ready"
        self._wispr_status_label.configure(text=f"Last sync: {ts_part} · {detail}")

    def _on_wispr_imported(self, report: WisprSyncReport) -> None:
        if self._closing:
            return
        self.after(0, lambda r=report: self._handle_wispr_imported_ui(r))

    def _handle_wispr_imported_ui(self, report: WisprSyncReport) -> None:
        if self._closing:
            return
        changed = list(report.imported) + list(report.updated)
        latest_dir = changed[-1].session_dir if changed else None
        self._refresh_session_list(select_dir=latest_dir)
        self._refresh_wispr_ui()
        if self._cloud_meetings:
            self._render_cloud_meetings(self._cloud_meetings)
        if changed:
            self._notify_tray(
                "AudioFlow — Wispr Flow Sync",
                f"Synced {len(report.imported)} new, {len(report.updated)} updated.",
            )

    def _refresh_cloud_meetings_async(self) -> None:
        if self._closing or self._cloud_loading or not self._config.wispr_mcp.enabled:
            return
        self._cloud_loading = True
        self._render_cloud_message("Loading Wispr Flow meetings...")

        def _worker() -> None:
            try:
                meetings = self._manager.list_wispr_cloud_meetings()
                if not self._closing:
                    self._cloud_loaded_once = True
                    self._ui_queue.put(lambda ms=meetings: self._render_cloud_meetings(ms))
            except BaseException as exc:
                if _unwrap_auth_error(exc) is not None:
                    if not self._closing:
                        self._ui_queue.put(lambda: self._render_cloud_message("Sign in required. Click Refresh to connect."))
                    return
                if not isinstance(exc, Exception):
                    raise
                if not self._closing:
                    err_txt = str(exc)
                    self._ui_queue.put(lambda e=err_txt: self._render_cloud_message(f"Could not load cloud meetings:\n{e}"))
            finally:
                self._cloud_loading = False

        threading.Thread(target=_worker, name="AudioFlowCloudList", daemon=True).start()

    def _render_cloud_message(self, msg: str) -> None:
        for child in self._cloud_list_frame.winfo_children():
            child.destroy()
        ctk.CTkLabel(
            self._cloud_list_frame,
            text=msg,
            text_color=_TEXT_MUTED,
            font=ctk.CTkFont(size=12),
            wraplength=340,
            justify="left",
            anchor="w",
        ).grid(row=0, column=0, padx=12, pady=12, sticky="w")

    def _render_cloud_meetings(self, meetings: list[WisprMeetingSummary]) -> None:
        self._cloud_meetings = list(meetings)
        for child in self._cloud_list_frame.winfo_children():
            child.destroy()

        if not meetings:
            self._render_cloud_message("No accessible Wispr Flow meetings found.")
            return

        imported = find_imported_wispr_meetings(self._config.resolved_storage_dir())
        for idx, m in enumerate(meetings):
            row = ctk.CTkFrame(self._cloud_list_frame, fg_color="transparent")
            row.grid(row=idx, column=0, padx=6, pady=3, sticky="ew")
            row.grid_columnconfigure(0, weight=1)

            title = m.title if len(m.title) <= 32 else m.title[:29] + "..."
            meta_parts: list[str] = []
            d_txt = _format_short_date(m.started_at)
            if d_txt:
                meta_parts.append(d_txt)
            dur_txt = _format_compact_duration(m.duration_seconds)
            if dur_txt:
                meta_parts.append(dur_txt)
            is_local = m.meeting_id in imported
            if not m.finalized or not m.has_transcript:
                meta_parts.append("Processing")
            elif is_local:
                meta_parts.append("Synced")
            else:
                meta_parts.append("Cloud")

            ctk.CTkLabel(
                row,
                text=title,
                font=ctk.CTkFont(size=13, weight="bold"),
                text_color=_TEXT,
                anchor="w",
            ).grid(row=0, column=0, padx=(6, 4), pady=(4, 0), sticky="w")

            ctk.CTkLabel(
                row,
                text=" · ".join(meta_parts),
                font=ctk.CTkFont(size=11),
                text_color=_GREEN if is_local else _TEXT_MUTED,
                anchor="w",
            ).grid(row=1, column=0, padx=(6, 4), pady=(0, 4), sticky="w")

            if is_local:
                local_dir = imported[m.meeting_id]
                ctk.CTkButton(
                    row,
                    text="Open",
                    width=66,
                    height=28,
                    corner_radius=8,
                    fg_color=_SURFACE_ALT,
                    hover_color=_SURFACE_HOVER,
                    font=ctk.CTkFont(size=11, weight="bold"),
                    command=lambda d=local_dir: self._open_local_in_cloud_preview(d),
                ).grid(row=0, column=1, rowspan=2, padx=(4, 6), pady=4)
            elif m.finalized and m.has_transcript:
                ctk.CTkButton(
                    row,
                    text="Import",
                    width=66,
                    height=28,
                    corner_radius=8,
                    fg_color=_BLUE,
                    hover_color=_BLUE_HOVER,
                    font=ctk.CTkFont(size=11, weight="bold"),
                    command=lambda mid=m.meeting_id: self._import_cloud_meeting_async(mid),
                ).grid(row=0, column=1, rowspan=2, padx=(4, 6), pady=4)

            if idx < len(meetings) - 1:
                ctk.CTkFrame(self._cloud_list_frame, fg_color=_BORDER, height=1).grid(
                    row=idx, column=0, padx=10, pady=(46, 0), sticky="sew"
                )

    def _open_local_in_cloud_preview(self, session_dir: Path) -> None:
        txt_path = session_dir / "transcript.txt"
        self._load_session_into_preview(session_dir)
        text = txt_path.read_text(encoding="utf-8") if txt_path.is_file() else f"No transcript in {session_dir}"
        self._set_cloud_preview_text(text)

    def _import_cloud_meeting_async(self, meeting_id: str) -> None:
        self._set_cloud_preview_text("Importing meeting transcript locally...")

        def _worker() -> None:
            try:
                res = self._manager.import_wispr_meeting(meeting_id)
                if not self._closing:
                    self._ui_queue.put(lambda r=res: self._on_cloud_import_done(r.session_dir))
            except Exception as exc:
                if not self._closing:
                    err_txt = str(exc)
                    self._ui_queue.put(lambda e=err_txt: self._set_cloud_preview_text(f"Import failed: {e}"))

        threading.Thread(target=_worker, name="AudioFlowCloudImport", daemon=True).start()

    def _on_cloud_import_done(self, session_dir: Path) -> None:
        self._refresh_session_list(select_dir=session_dir)
        self._open_local_in_cloud_preview(session_dir)
        if self._cloud_meetings:
            self._render_cloud_meetings(self._cloud_meetings)

    # ------------------------------------------------------------------
    # Recent Transcripts & Offline Archive
    # ------------------------------------------------------------------
    def _refresh_session_list(self, select_dir: Path | None = None) -> None:
        if self._closing:
            return
        sessions = self._manager.list_local_sessions()
        label_map: dict[str, dict[str, object]] = {}
        labels: list[str] = []
        selected_label: str | None = None
        target_str = str(select_dir) if select_dir is not None else (
            str(self._selected_session_dir) if self._selected_session_dir is not None else None
        )
        for item in sessions:
            is_wispr = bool(item.get("wispr_meeting_id"))
            tag = "[Wispr]" if is_wispr else "[Local]"
            title = str(item.get("title") or item.get("session_id") or "Session")
            if len(title) > 36:
                title = title[:33] + "..."
            date_part = str(item.get("started_at") or "")[:10]
            base_label = f"{tag} {title}" + (f" ({date_part})" if date_part else "")
            label = base_label
            idx = 2
            while label in label_map:
                label = f"{base_label} #{idx}"
                idx += 1
            label_map[label] = item
            labels.append(label)
            if target_str and str(item.get("session_dir") or "") == target_str:
                selected_label = label

        self._session_label_map = label_map
        self._render_recent_transcripts(sessions[:3])
        self._render_archive_rows(sessions)

        if not labels:
            self._session_menu.configure(values=["No saved sessions"])
            self._session_var.set("No saved sessions")
            self._export_btn.configure(state="disabled")
            self._local_export_btn.configure(state="disabled")
            return

        self._session_menu.configure(values=labels)
        if selected_label is not None:
            self._session_var.set(selected_label)
            self._export_btn.configure(state="normal")
        elif self._session_var.get() not in label_map:
            self._session_var.set(labels[0])
            first_dir = Path(str(label_map[labels[0]]["session_dir"]))
            self._selected_session_dir = first_dir
            self._export_btn.configure(state="normal")
            if self._manager.state == SessionState.IDLE and (first_dir / "transcript.txt").is_file():
                self._open_tx_btn.configure(state="normal")
                self._open_folder_btn.configure(state="normal")
                try:
                    self._set_preview_text((first_dir / "transcript.txt").read_text(encoding="utf-8"))
                except OSError:
                    pass

    def _render_recent_transcripts(self, recent: list[dict[str, object]]) -> None:
        for child in self._recent_list_frame.winfo_children():
            child.destroy()

        if not recent:
            ctk.CTkLabel(
                self._recent_list_frame,
                text="No transcripts yet. Open Wispr Flow or record locally.",
                text_color=_TEXT_DIM,
                font=ctk.CTkFont(size=13),
                wraplength=380,
                justify="left",
                anchor="w",
            ).grid(row=0, column=0, pady=10, sticky="w")
            return

        for idx, item in enumerate(recent):
            s_dir = Path(str(item["session_dir"]))
            title = str(item.get("title") or item.get("session_id") or "Session")
            if len(title) > 38:
                title = title[:35] + "..."
            meta = _format_session_meta(item)

            card = ctk.CTkFrame(
                self._recent_list_frame,
                fg_color="transparent",
                corner_radius=10,
                cursor="hand2",
            )
            card.grid(row=idx * 2, column=0, pady=3, sticky="ew")
            card.grid_columnconfigure(0, weight=1)

            t_lbl = ctk.CTkLabel(
                card,
                text=title,
                font=ctk.CTkFont(size=14, weight="bold"),
                text_color=_TEXT,
                anchor="w",
                cursor="hand2",
            )
            t_lbl.grid(row=0, column=0, padx=6, pady=(6, 1), sticky="w")

            m_lbl = ctk.CTkLabel(
                card,
                text=meta,
                font=ctk.CTkFont(size=12),
                text_color=_TEXT_MUTED,
                anchor="w",
                cursor="hand2",
            )
            m_lbl.grid(row=1, column=0, padx=6, pady=(0, 6), sticky="w")

            for widget in (card, t_lbl, m_lbl):
                widget.bind("<Button-1>", lambda _e, d=s_dir: self._open_session_in_archive(d))
                widget.bind("<Enter>", lambda _e, c=card: c.configure(fg_color=_SURFACE))
                widget.bind("<Leave>", lambda _e, c=card: c.configure(fg_color="transparent"))

            if idx < len(recent) - 1:
                ctk.CTkFrame(self._recent_list_frame, fg_color=_BORDER, height=1).grid(
                    row=idx * 2 + 1, column=0, pady=2, sticky="ew"
                )

    def _render_archive_rows(self, sessions: list[dict[str, object]]) -> None:
        for child in self._archive_list_frame.winfo_children():
            child.destroy()

        if not sessions:
            ctk.CTkLabel(
                self._archive_list_frame,
                text="No archived transcripts.",
                text_color=_TEXT_DIM,
                font=ctk.CTkFont(size=12),
            ).grid(row=0, column=0, padx=12, pady=12, sticky="w")
            return

        for idx, item in enumerate(sessions):
            s_dir = Path(str(item["session_dir"]))
            is_wispr = bool(item.get("wispr_meeting_id"))
            title = str(item.get("title") or item.get("session_id") or "Session")
            if len(title) > 30:
                title = title[:27] + "..."
            meta = _format_session_meta(item)

            is_sel = self._selected_session_dir is not None and s_dir == self._selected_session_dir
            row = ctk.CTkFrame(
                self._archive_list_frame,
                fg_color=_SURFACE_ALT if is_sel else "transparent",
                corner_radius=8,
                cursor="hand2",
            )
            row.grid(row=idx, column=0, padx=4, pady=2, sticky="ew")
            row.grid_columnconfigure(0, weight=1)

            t_lbl = ctk.CTkLabel(
                row,
                text=title,
                font=ctk.CTkFont(size=12, weight="bold"),
                text_color=_TEXT,
                anchor="w",
                cursor="hand2",
            )
            t_lbl.grid(row=0, column=0, padx=(8, 4), pady=(4, 0), sticky="w")

            m_lbl = ctk.CTkLabel(
                row,
                text=meta,
                font=ctk.CTkFont(size=11),
                text_color=_TEXT_MUTED,
                anchor="w",
                cursor="hand2",
            )
            m_lbl.grid(row=1, column=0, padx=(8, 4), pady=(0, 4), sticky="w")

            badge = ctk.CTkLabel(
                row,
                text="Wispr" if is_wispr else "Local",
                font=ctk.CTkFont(size=10, weight="bold"),
                text_color=_GREEN if is_wispr else "#93C5FD",
                fg_color=_SURFACE,
                corner_radius=6,
                width=46,
                height=20,
            )
            badge.grid(row=0, column=1, rowspan=2, padx=(4, 8), pady=4)

            for widget in (row, t_lbl, m_lbl, badge):
                widget.bind("<Button-1>", lambda _e, d=s_dir: self._select_archive_dir(d))

    def _select_archive_dir(self, session_dir: Path) -> None:
        self._load_session_into_preview(session_dir)
        for label, item in self._session_label_map.items():
            if str(item.get("session_dir") or "") == str(session_dir):
                self._session_var.set(label)
                break
        self._render_archive_rows(self._manager.list_local_sessions())

    def _open_session_in_archive(self, session_dir: Path) -> None:
        self._select_archive_dir(session_dir)
        self._show_view("archive")

    def _on_session_selected(self, choice: str) -> None:
        item = self._session_label_map.get(choice)
        if not item:
            return
        session_dir = Path(str(item["session_dir"]))
        self._load_session_into_preview(session_dir)
        self._render_archive_rows(self._manager.list_local_sessions())

    def _load_session_into_preview(self, session_dir: Path) -> None:
        self._selected_session_dir = session_dir
        txt_path = session_dir / "transcript.txt"
        self._open_folder_btn.configure(state="normal" if session_dir.is_dir() else "disabled")
        has_exportable = txt_path.is_file() or (session_dir / "transcript.json").is_file()
        self._export_btn.configure(state="normal" if has_exportable else "disabled")
        self._local_export_btn.configure(state="normal" if has_exportable else "disabled")
        if txt_path.is_file():
            self._manager.register_imported_session(session_dir, txt_path)
            self._open_tx_btn.configure(state="normal")
            try:
                self._set_preview_text(txt_path.read_text(encoding="utf-8"))
            except OSError as exc:
                self._set_preview_text(f"Could not read transcript: {exc}")
        else:
            self._open_tx_btn.configure(state="disabled")
            self._set_preview_text(f"No transcript.txt found in:\n{session_dir}\n")

    def _on_export_session(self) -> None:
        session_dir = self._selected_session_dir or self._manager.current_session_dir
        if session_dir is None or not session_dir.is_dir():
            return
        dest = filedialog.asksaveasfilename(
            title="Export Transcript",
            defaultextension=".txt",
            initialfile=f"{session_dir.name}.txt",
            filetypes=[
                ("Text Transcript", "*.txt"),
                ("Markdown Document", "*.md"),
                ("JSON Data", "*.json"),
            ],
        )
        if not dest:
            return
        dest_path = Path(dest)
        suffix = dest_path.suffix.lower().lstrip(".")
        fmt: Literal["txt", "json", "md"] = "md" if suffix == "md" else ("json" if suffix == "json" else "txt")
        try:
            out_path = export_session_transcript(session_dir, dest_path, fmt=fmt)
            self._tx_status_label.configure(text=f"Exported ({fmt.upper()}): {out_path}")
        except Exception as exc:
            self._tx_status_label.configure(text=f"Export failed: {exc}")

    def _on_manager_error(self, message: str) -> None:
        if self._closing:
            return
        self.after(0, lambda m=message: self._tx_status_label.configure(text=m))

    def _set_preview_text(self, text: str) -> None:
        self._preview_box.configure(state="normal")
        self._preview_box.delete("1.0", "end")
        self._preview_box.insert("1.0", text)
        self._preview_box.configure(state="disabled")

    def _set_cloud_preview_text(self, text: str) -> None:
        self._cloud_preview_box.configure(state="normal")
        self._cloud_preview_box.delete("1.0", "end")
        self._cloud_preview_box.insert("1.0", text)
        self._cloud_preview_box.configure(state="disabled")

    def _set_local_preview_text(self, text: str) -> None:
        self._local_preview_box.configure(state="normal")
        self._local_preview_box.delete("1.0", "end")
        self._local_preview_box.insert("1.0", text)
        self._local_preview_box.configure(state="disabled")

    def _open_transcript(self) -> None:
        if self._selected_session_dir and (self._selected_session_dir / "transcript.txt").is_file():
            os.startfile(str(self._selected_session_dir / "transcript.txt"))
            return
        path = self._manager.last_transcript_txt
        if path and path.is_file():
            os.startfile(str(path))

    def _open_session_folder(self) -> None:
        folder = self._selected_session_dir or self._manager.current_session_dir or self._config.resolved_storage_dir()
        if folder.is_dir():
            os.startfile(str(folder))

    # ------------------------------------------------------------------
    # Polling & System Tray
    # ------------------------------------------------------------------
    def _check_hotplug_async(self) -> None:
        if self._hotplug_busy or self._closing:
            return
        self._hotplug_busy = True

        def _worker() -> None:
            try:
                discovery = discover_wasapi_devices()
                sig = device_signature(discovery)
                if not self._closing and sig != self._last_device_sig:
                    self.after(0, lambda d=discovery: self._apply_device_discovery(d, notify=True))
            except Exception:
                pass
            finally:
                self._hotplug_busy = False

        threading.Thread(target=_worker, name="AudioFlowHotplug", daemon=True).start()

    def _poll_live_ui(self) -> None:
        if self._closing:
            return
        while True:
            try:
                callback = self._ui_queue.get_nowait()
            except queue.Empty:
                break
            if callable(callback):
                try:
                    callback()
                except Exception:
                    pass
        if self._manager.recorder.is_recording:
            mic_lvl, sys_lvl = self._manager.recorder.get_levels()
            self._mic_bar.set(mic_lvl)
            self._sys_bar.set(sys_lvl)
            self._duration_label.configure(
                text=_format_duration(self._manager.recorder.get_elapsed_seconds())
            )
            self._refresh_asr_status_ui()
            live_warnings = self._manager.get_live_audio_warnings()
            if live_warnings:
                self._set_audio_warnings(live_warnings)
            self._bars_active = True
            self.after(80, self._poll_live_ui)
        else:
            if self._bars_active:
                self._mic_bar.set(0.0)
                self._sys_bar.set(0.0)
                self._bars_active = False
            if self._manager.state == SessionState.TRANSCRIBING:
                self._refresh_asr_status_ui()
            now = time.monotonic()
            if self._manager.state == SessionState.IDLE and now - self._last_hotplug_check >= 5.0:
                self._last_hotplug_check = now
                self._check_hotplug_async()
            self.after(250, self._poll_live_ui)

    def _start_tray_icon(self) -> None:
        menu = pystray.Menu(
            pystray.MenuItem("Show AudioFlow", lambda _icon, _item: self.after(0, self._restore_window)),
            pystray.MenuItem("Open Wispr Flow", lambda _icon, _item: self.after(0, self._open_wispr_flow_action)),
            pystray.MenuItem("Open Sessions Folder", lambda _icon, _item: self.after(0, self._open_session_folder)),
            pystray.MenuItem("Quit", lambda _icon, _item: self.after(0, self._on_close)),
        )
        self._tray_icon = pystray.Icon(
            "AudioFlow",
            _create_tray_image(_TRAY_RGB[SessionState.IDLE]),
            "AudioFlow",
            menu=menu,
        )
        self._tray_thread = threading.Thread(target=self._tray_icon.run, daemon=True)
        self._tray_thread.start()

    def _restore_window(self) -> None:
        self.deiconify()
        self.lift()
        self.focus_force()

    def _notify_tray(self, title: str, message: str) -> None:
        if self._tray_icon is not None:
            try:
                self._tray_icon.notify(message, title)
            except Exception:
                pass

    def _on_close(self) -> None:
        if self._closing:
            return
        self._closing = True
        if self._tray_icon is not None:
            try:
                self._tray_icon.stop()
            except Exception:
                pass
            self._tray_icon = None
        self._manager.shutdown(wait_for_transcription=False)
        self.destroy()


def launch_gui(config_path: Path | None = None, auto_close_ms: int | None = None) -> int:
    """Instantiate and run the AudioFlow CustomTkinter application."""
    if sys.platform == "win32":
        try:
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("AudioFlow.Desktop")
        except Exception:
            pass
    use_overrides = config_path is None
    config = load_config(config_path, include_user_overrides=use_overrides)
    persist_path = default_user_settings_path() if use_overrides else None
    app = AudioFlowApp(
        config=config,
        enable_tray=(auto_close_ms is None),
        persist_config_path=persist_path,
    )
    if auto_close_ms is not None:
        app.after(auto_close_ms, app._on_close)
    app.mainloop()
    return 0
