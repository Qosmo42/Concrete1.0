"""Interactive first-run Voice Setup calibration dialog for OCCI."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable

import numpy as np
import numpy.typing as npt
from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from occi.audio.capture import AudioStreamWorker
from occi.audio.devices import AudioDeviceInfo, list_input_devices
from occi.audio.voice_setup import (
    VOICE_SETUP_PROMPT_SENTENCE,
    VoiceSetupMetrics,
    analyze_voice_setup,
    rank_input_devices,
)
from occi.config import AudioConfig
from occi.events import AudioFrame


class VoiceSetupDialog(QDialog):
    """30-second microphone level, noise floor, echo, and device check dialog."""

    _check_completed = Signal(object)

    def __init__(
        self,
        audio_config: AudioConfig,
        *,
        devices: list[AudioDeviceInfo] | None = None,
        on_apply_device: Callable[[str | None], None] | None = None,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self.setWindowTitle("Voice Setup — OCCI")
        self.resize(540, 400)
        self._audio_config = audio_config
        self._on_apply_device = on_apply_device
        self._devices = (
            rank_input_devices(devices)
            if devices is not None
            else rank_input_devices(list_input_devices())
        )
        self._last_metrics: VoiceSetupMetrics | None = None
        self._running = False

        self._check_completed.connect(self._on_check_completed)
        self._build_ui()

    def _build_ui(self) -> None:
        layout = QVBoxLayout(self)
        prompt_label = QLabel(VOICE_SETUP_PROMPT_SENTENCE, self)
        prompt_label.setWordWrap(True)
        layout.addWidget(prompt_label)

        dev_row = QHBoxLayout()
        dev_row.addWidget(QLabel("Microphone:", self))
        self._device_combo = QComboBox(self)
        for dev in self._devices:
            self._device_combo.addItem(dev.display_name, dev.name)
        if self._audio_config.input_device:
            idx = self._device_combo.findData(self._audio_config.input_device)
            if idx >= 0:
                self._device_combo.setCurrentIndex(idx)
        dev_row.addWidget(self._device_combo, stretch=1)
        layout.addLayout(dev_row)

        btn_row = QHBoxLayout()
        self._run_btn = QPushButton("Run 4s Mic Check", self)
        self._run_btn.clicked.connect(self._start_capture_check)
        btn_row.addWidget(self._run_btn)
        self._apply_btn = QPushButton("Use Recommended Mic", self)
        self._apply_btn.setEnabled(False)
        self._apply_btn.clicked.connect(self._apply_recommended)
        btn_row.addWidget(self._apply_btn)
        layout.addLayout(btn_row)

        self._results_box = QTextEdit(self)
        self._results_box.setReadOnly(True)
        self._results_box.setPlaceholderText(
            "Click 'Run 4s Mic Check' and read the sentence above..."
        )
        layout.addWidget(self._results_box, stretch=1)

        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Close, self)
        buttons.rejected.connect(self.reject)
        buttons.clicked.connect(self.accept)
        layout.addWidget(buttons)

    def _selected_device_name(self) -> str | None:
        data = self._device_combo.currentData(Qt.ItemDataRole.UserRole)
        return str(data) if data else None

    def _start_capture_check(self) -> None:
        if self._running:
            return
        self._running = True
        self._run_btn.setEnabled(False)
        self._results_box.setPlainText("Listening for 4 seconds... please read aloud.")
        selected = self._selected_device_name()
        t = threading.Thread(
            target=self._record_and_analyze,
            args=(selected,),
            daemon=True,
        )
        t.start()

    def _record_and_analyze(self, selected_device: str | None) -> None:
        mic_chunks: list[npt.NDArray[np.int16]] = []

        def _collect(frame: AudioFrame) -> None:
            if not frame.is_synthetic_silence:
                mic_chunks.append(frame.pcm16.copy())

        worker = AudioStreamWorker(
            speaker="you",
            is_loopback=False,
            preferred_device=selected_device,
            sample_rate=self._audio_config.sample_rate,
            chunk_samples=self._audio_config.chunk_samples,
            on_frame=_collect,
        )
        try:
            worker.start()
            time.sleep(4.0)
        finally:
            worker.stop(timeout=2.0)

        mic_arr = (
            np.concatenate(mic_chunks) if mic_chunks else np.empty(0, dtype=np.int16)
        )
        metrics = analyze_voice_setup(
            mic_arr,
            devices=self._devices,
            sample_rate=self._audio_config.sample_rate,
            chunk_samples=self._audio_config.chunk_samples,
        )
        self._check_completed.emit(metrics)

    def apply_metrics_for_test(self, metrics: VoiceSetupMetrics) -> None:
        """Render pre-computed ``VoiceSetupMetrics`` directly (for deterministic UI tests)."""
        self._on_check_completed(metrics)

    def _on_check_completed(self, metrics: VoiceSetupMetrics) -> None:
        self._running = False
        self._run_btn.setEnabled(True)
        self._last_metrics = metrics
        self._apply_btn.setEnabled(metrics.recommended_input_device is not None)
        lines = [
            f"Status: {metrics.summary_status.upper()}",
            f"Peak level: {metrics.peak:.3f} (RMS {metrics.rms:.3f})",
            f"Clipping fraction (>=0.98): {metrics.clipping_fraction * 100:.2f}%",
            f"Noise floor: {metrics.noise_floor_dbfs:.1f} dBFS",
            f"Echo detected: {'Yes' if metrics.echo_detected else 'No'} "
            f"(similarity {metrics.echo_similarity:.2f})",
            f"Recommended mic: {metrics.recommended_input_device or 'None found'}",
            "",
            "Notes:",
            *[f"- {rec}" for rec in metrics.recommendations],
        ]
        self._results_box.setPlainText("\n".join(lines))

    def _apply_recommended(self) -> None:
        if self._last_metrics is None:
            return
        best = self._last_metrics.recommended_input_device
        if best and self._on_apply_device is not None:
            self._on_apply_device(best)
        idx = self._device_combo.findData(best)
        if idx >= 0:
            self._device_combo.setCurrentIndex(idx)
