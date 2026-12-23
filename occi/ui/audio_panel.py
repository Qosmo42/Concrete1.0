"""Reusable audio status, device selection, and live level meter widget.

Worker threads push updates into thread-safe slots; a 10 Hz Qt timer batches
all widget repaints onto the UI thread so rendering never blocks audio capture.
"""

from __future__ import annotations

import math
import threading
from typing import Any

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtWidgets import (
    QComboBox,
    QHBoxLayout,
    QLabel,
    QProgressBar,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from occi.audio.devices import (
    AudioDeviceInfo,
    list_input_devices,
    list_loopback_devices,
)
from occi.events import (
    AudioLevelUpdate,
    EchoWarningEvent,
    Speaker,
    StreamHealthEvent,
)


def rms_to_meter_percent(rms: float) -> int:
    """Convert normalized RMS amplitude ``[0.0, 1.0]`` to a ``0..100`` dB meter value."""
    if rms <= 1e-4:
        return 0
    db = 20.0 * math.log10(min(1.0, rms))
    # Map -50 dB .. 0 dB linearly onto 0 .. 100.
    scaled = (db + 50.0) / 50.0 * 100.0
    return max(0, min(100, int(round(scaled))))


class AudioMonitorPanel(QWidget):
    """Displays Start/Stop Listening, red LISTENING badge, device selectors, and meters."""

    start_requested = Signal()
    stop_requested = Signal()
    devices_changed = Signal(object, object)  # (input_device_name, output_device_name)

    def __init__(
        self,
        listening_allowed: bool = True,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._listening_allowed = listening_allowed
        self._no_devices = False
        self._is_listening = False

        self._state_lock = threading.Lock()
        self._latest_levels: dict[Speaker, float] = {"you": 0.0, "other": 0.0}
        self._latest_health: dict[Speaker, str] = {
            "you": "Microphone: Idle",
            "other": "System audio: Idle",
        }
        self._echo_warning_text: str | None = None
        self._dropped_audio_count = 0
        self._asr_health_stats: dict[str, Any] = {}

        self._build_ui()
        self.refresh_devices()

        # Batch UI updates at 10 Hz (every 100 ms) per architecture threading guidelines.
        self._ui_timer = QTimer(self)
        self._ui_timer.setInterval(100)
        self._ui_timer.timeout.connect(self._flush_ui_updates)
        self._ui_timer.start()

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setSpacing(10)

        # Top control bar: Start/Stop button + clear red LISTENING indicator.
        top_row = QHBoxLayout()
        self._listen_button = QPushButton("Start Listening", self)
        self._listen_button.setMinimumHeight(34)
        self._listen_button.clicked.connect(self._on_listen_clicked)

        self._retry_btn = QPushButton("Retry", self)
        self._retry_btn.setMinimumHeight(34)
        self._retry_btn.setToolTip("Re-scan Windows audio microphones and speakers")
        self._retry_btn.clicked.connect(self.refresh_devices)
        self._retry_btn.setVisible(False)

        self._listening_badge = QLabel("○ IDLE", self)
        self._listening_badge.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._listening_badge.setMinimumWidth(120)
        self._apply_listening_badge(False)

        self._asr_health_dot = QLabel("● ASR Ready", self)
        self._asr_health_dot.setStyleSheet(
            "color: #4caf50; font-size: 11px; font-weight: bold; padding: 2px 6px;"
        )
        self._asr_health_dot.setToolTip("Speech engine healthy (no dropped audio)")

        top_row.addWidget(self._listen_button)
        top_row.addWidget(self._retry_btn)
        top_row.addWidget(self._listening_badge)
        top_row.addWidget(self._asr_health_dot)
        top_row.addStretch(1)
        root.addLayout(top_row)

        if not self._listening_allowed:
            self._listen_button.setEnabled(False)
            self._listen_button.setToolTip(
                "Listening is disabled until all models in models/MANIFEST.json are verified."
            )

        # Device selection row.
        dev_row = QHBoxLayout()
        dev_row.addWidget(QLabel("Mic:", self))
        self._mic_combo = QComboBox(self)
        self._mic_combo.setMinimumWidth(210)
        dev_row.addWidget(self._mic_combo, stretch=1)

        dev_row.addWidget(QLabel("System Audio:", self))
        self._loopback_combo = QComboBox(self)
        self._loopback_combo.setMinimumWidth(210)
        dev_row.addWidget(self._loopback_combo, stretch=1)

        self._refresh_btn = QPushButton("Refresh Devices", self)
        self._refresh_btn.clicked.connect(self.refresh_devices)
        dev_row.addWidget(self._refresh_btn)
        root.addLayout(dev_row)

        self._mic_combo.currentIndexChanged.connect(self._emit_device_selection)
        self._loopback_combo.currentIndexChanged.connect(self._emit_device_selection)

        # Live level meters row.
        you_row = QHBoxLayout()
        self._you_status_label = QLabel("Microphone: Idle", self)
        self._you_status_label.setMinimumWidth(240)
        self._you_meter = QProgressBar(self)
        self._you_meter.setRange(0, 100)
        self._you_meter.setValue(0)
        self._you_meter.setTextVisible(False)
        self._you_meter.setFixedHeight(16)
        you_row.addWidget(self._you_status_label)
        you_row.addWidget(self._you_meter, stretch=1)
        root.addLayout(you_row)

        other_row = QHBoxLayout()
        self._other_status_label = QLabel("System audio: Idle", self)
        self._other_status_label.setMinimumWidth(240)
        self._other_meter = QProgressBar(self)
        self._other_meter.setRange(0, 100)
        self._other_meter.setValue(0)
        self._other_meter.setTextVisible(False)
        self._other_meter.setFixedHeight(16)
        other_row.addWidget(self._other_status_label)
        other_row.addWidget(self._other_meter, stretch=1)
        root.addLayout(other_row)

        # Echo warning banner (hidden unless echo is detected).
        self._echo_banner = QLabel("", self)
        self._echo_banner.setStyleSheet(
            "background-color: #663c00; color: #ffd699; padding: 6px 10px; "
            "border-radius: 4px; font-weight: bold;"
        )
        self._echo_banner.setVisible(False)
        root.addWidget(self._echo_banner)

        # Overflow warning banner (hidden unless ASR/audio queues dropped frames).
        self._dropped_banner = QLabel("", self)
        self._dropped_banner.setStyleSheet(
            "background-color: #7f1d1d; color: #fecaca; padding: 6px 10px; "
            "border-radius: 4px; font-weight: bold;"
        )
        self._dropped_banner.setVisible(False)
        root.addWidget(self._dropped_banner)

    def refresh_devices(
        self, preferred_input: str | None = None, preferred_output: str | None = None
    ) -> None:
        """Populate microphone and WASAPI loopback dropdowns from Windows audio."""
        current_mic = (
            preferred_input
            if preferred_input is not None
            else self.selected_input_device()
        )
        current_out = (
            preferred_output
            if preferred_output is not None
            else self.selected_output_device()
        )

        self._mic_combo.blockSignals(True)
        self._loopback_combo.blockSignals(True)
        try:
            input_devices = list_input_devices()
            loopback_devices = list_loopback_devices()
            no_devices = not input_devices and not loopback_devices
            self._no_devices = no_devices
            self._populate_combo(
                self._mic_combo,
                input_devices,
                current_mic,
                "No audio devices available" if no_devices else "No microphone found",
            )
            self._populate_combo(
                self._loopback_combo,
                loopback_devices,
                current_out,
                (
                    "No audio devices available"
                    if no_devices
                    else "No output device found"
                ),
            )
            if self._listening_allowed:
                if no_devices:
                    self._listen_button.setEnabled(False)
                    self._listen_button.setToolTip(
                        "No audio devices available. Cards and Suggest now still work."
                    )
                else:
                    self._listen_button.setEnabled(True)
                    self._listen_button.setToolTip("")
            self._retry_btn.setVisible(no_devices)
            if no_devices:
                no_dev_msg = (
                    "No audio devices available. Cards and Suggest now still work."
                )
                with self._state_lock:
                    self._latest_health["you"] = no_dev_msg
                    self._latest_health["other"] = "No audio devices available"
                self._you_status_label.setText(no_dev_msg)
                self._other_status_label.setText("No audio devices available")
            elif not self._is_listening:
                with self._state_lock:
                    if self._latest_health["you"].startswith("No audio devices"):
                        self._latest_health["you"] = "Microphone: Idle"
                    if self._latest_health["other"].startswith("No audio devices"):
                        self._latest_health["other"] = "System audio: Idle"
                self._you_status_label.setText(self._latest_health["you"])
                self._other_status_label.setText(self._latest_health["other"])
        finally:
            self._mic_combo.blockSignals(False)
            self._loopback_combo.blockSignals(False)

    def set_listening_allowed(self, allowed: bool, reason: str = "") -> None:
        """Enable or disable Start Listening based on manifest verification status."""
        self._listening_allowed = allowed
        if not allowed:
            self._listen_button.setEnabled(False)
            self._listen_button.setToolTip(
                reason
                or "Listening is disabled until all models in models/MANIFEST.json are verified."
            )
        elif self._no_devices:
            self._listen_button.setEnabled(False)
            self._listen_button.setToolTip("No audio devices available")
        else:
            self._listen_button.setEnabled(True)
            self._listen_button.setToolTip("")

    @staticmethod
    def _populate_combo(
        combo: QComboBox,
        devices: list[AudioDeviceInfo],
        selected_name: str | None,
        empty_label: str,
    ) -> None:
        combo.clear()
        combo.addItem("Windows Default", userData=None)
        if not devices:
            combo.addItem(empty_label, userData=None)
            return

        selected_idx = 0
        for i, dev in enumerate(devices, start=1):
            combo.addItem(dev.display_name, userData=dev.name)
            if selected_name and dev.name.lower() == selected_name.lower():
                selected_idx = i
        combo.setCurrentIndex(selected_idx)

    def selected_input_device(self) -> str | None:
        """Return the selected microphone device name, or None for Windows Default."""
        data = self._mic_combo.currentData()
        return str(data) if data else None

    def selected_output_device(self) -> str | None:
        """Return the selected loopback device name, or None for Windows Default."""
        data = self._loopback_combo.currentData()
        return str(data) if data else None

    def set_listening_state(self, active: bool) -> None:
        """Update button text and the red LISTENING indicator."""
        self._is_listening = active
        self._listen_button.setText("Stop Listening" if active else "Start Listening")
        self._apply_listening_badge(active)
        if not active:
            with self._state_lock:
                self._latest_levels = {"you": 0.0, "other": 0.0}
                self._echo_warning_text = None

    def _apply_listening_badge(self, active: bool) -> None:
        if active:
            self._listening_badge.setText("● LISTENING")
            self._listening_badge.setStyleSheet(
                "background-color: #b71c1c; color: #ffffff; font-weight: bold; "
                "padding: 6px 12px; border-radius: 4px;"
            )
        else:
            self._listening_badge.setText("○ IDLE")
            self._listening_badge.setStyleSheet(
                "background-color: #37474f; color: #cfd8dc; font-weight: bold; "
                "padding: 6px 12px; border-radius: 4px;"
            )

    def _on_listen_clicked(self) -> None:
        if self._is_listening:
            self.stop_requested.emit()
        else:
            self.start_requested.emit()

    def _emit_device_selection(self) -> None:
        self.devices_changed.emit(
            self.selected_input_device(),
            self.selected_output_device(),
        )

    # Thread-safe callbacks invoked from background capture threads:
    def handle_level_update(self, event: AudioLevelUpdate) -> None:
        """Store the latest RMS level for the next batched UI refresh."""
        with self._state_lock:
            self._latest_levels[event.speaker] = event.rms

    def handle_health_event(self, event: StreamHealthEvent) -> None:
        """Store the latest device connection status for the next UI refresh."""
        with self._state_lock:
            self._latest_health[event.speaker] = event.message

    def handle_echo_event(self, event: EchoWarningEvent) -> None:
        """Store echo warning state for the next UI refresh."""
        with self._state_lock:
            self._echo_warning_text = event.message if event.active else None

    def set_dropped_audio_count(self, count: int) -> None:
        """Update dropped-audio count so 'Transcription fell behind' appears if > 0."""
        with self._state_lock:
            self._dropped_audio_count = max(0, int(count))

    def set_asr_health_stats(self, stats: dict[str, Any]) -> None:
        """Store non-PII ASR health summary for the panel status dot."""
        with self._state_lock:
            self._asr_health_stats = dict(stats)

    def _flush_ui_updates(self) -> None:
        with self._state_lock:
            you_rms = self._latest_levels["you"]
            other_rms = self._latest_levels["other"]
            you_text = self._latest_health["you"]
            other_text = self._latest_health["other"]
            echo_text = self._echo_warning_text
            dropped_count = self._dropped_audio_count
            asr_stats = dict(self._asr_health_stats)

        self._you_meter.setValue(rms_to_meter_percent(you_rms))
        self._other_meter.setValue(rms_to_meter_percent(other_rms))
        self._you_status_label.setText(you_text)
        self._other_status_label.setText(other_text)

        if echo_text:
            self._echo_banner.setText(echo_text)
            self._echo_banner.setVisible(True)
        else:
            self._echo_banner.setVisible(False)

        if dropped_count > 0:
            self._dropped_banner.setText(
                f"Transcription fell behind ({dropped_count} dropped audio buffer(s))"
            )
            self._dropped_banner.setVisible(True)
        else:
            self._dropped_banner.setVisible(False)

        self._render_asr_health_dot(dropped_count, asr_stats)

    def _render_asr_health_dot(
        self,
        dropped_count: int,
        stats: dict[str, Any],
    ) -> None:
        raw_skip = stats.get("pass2_skipped", 0)
        skipped = raw_skip if isinstance(raw_skip, int) else 0
        if dropped_count > 0:
            text, color = "● ASR Lag", "#ef4444"
        elif skipped > 0:
            text, color = "● ASR Busy", "#f59e0b"
        else:
            text, color = "● ASR OK", "#4caf50"
        self._asr_health_dot.setText(text)
        self._asr_health_dot.setStyleSheet(
            f"color: {color}; font-size: 11px; font-weight: bold; padding: 2px 6px;"
        )
        p2_hit = stats.get("pass2_hit_rate", 0.0)
        p2_p95 = stats.get("pass2_delay_p95_ms", 0.0)
        hw_cnt = stats.get("hotword_count", 0)
        confs = stats.get("avg_confidence_by_stream", {})
        self._asr_health_dot.setToolTip(
            f"drops={dropped_count} | p2_hit={p2_hit} | p2_p95={p2_p95}ms | "
            f"hotwords={hw_cnt} | conf={confs}"
        )
