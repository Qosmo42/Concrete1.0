"""Settings dialog editing audio, VAD, advanced ASR, LLM, retention, theme, and hotkeys."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

from PySide6.QtGui import QKeySequence
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QDoubleSpinBox,
    QFileDialog,
    QFormLayout,
    QGroupBox,
    QHBoxLayout,
    QKeySequenceEdit,
    QLabel,
    QLineEdit,
    QPushButton,
    QScrollArea,
    QSpinBox,
    QVBoxLayout,
    QWidget,
)

from occi.audio.devices import list_input_devices, list_loopback_devices
from occi.config import AppConfig

RECORDING_CONSENT_WARNING = (
    "Warning: Audio recording is enabled. Consent from all parties is required by law."
)


class SettingsDialog(QDialog):
    """Modal configuration editor persisting overrides to ``user_config.yaml``."""

    def __init__(
        self,
        config: AppConfig,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._base_config = deepcopy(config)
        self.setWindowTitle("OCCI — Settings")
        self.resize(580, 680)
        self._build_ui()

    def _build_ui(self) -> None:
        outer = QVBoxLayout(self)
        scroll = QScrollArea(self)
        scroll.setWidgetResizable(True)
        container = QWidget(scroll)
        root = QVBoxLayout(container)

        root.addWidget(self._build_audio_group(container))
        root.addWidget(self._build_vad_group(container))
        root.addWidget(self._build_asr_advanced_group(container))
        root.addWidget(self._build_llm_group(container))
        root.addWidget(self._build_misc_group(container))
        scroll.setWidget(container)
        outer.addWidget(scroll, stretch=1)

        buttons = QDialogButtonBox(
            QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel,
            self,
        )
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        outer.addWidget(buttons)

    def _build_audio_group(self, parent: QWidget) -> QGroupBox:
        audio_group = QGroupBox("Audio Devices & Privacy", parent)
        audio_form = QFormLayout(audio_group)

        self._mic_combo = QComboBox(audio_group)
        self._mic_combo.addItem("Windows Default", userData=None)
        for dev in list_input_devices():
            self._mic_combo.addItem(dev.display_name, userData=dev.name)
            if (
                self._base_config.audio.input_device
                and dev.name.lower() == self._base_config.audio.input_device.lower()
            ):
                self._mic_combo.setCurrentIndex(self._mic_combo.count() - 1)

        self._out_combo = QComboBox(audio_group)
        self._out_combo.addItem("Windows Default", userData=None)
        for dev in list_loopback_devices():
            self._out_combo.addItem(dev.display_name, userData=dev.name)
            if (
                self._base_config.audio.output_device
                and dev.name.lower() == self._base_config.audio.output_device.lower()
            ):
                self._out_combo.setCurrentIndex(self._out_combo.count() - 1)

        self._recording_chk = QCheckBox(
            "Save local WAV audio recording (off by default)",
            audio_group,
        )
        self._recording_chk.setChecked(self._base_config.audio.recording_enabled)

        self._recording_warn = QLabel(RECORDING_CONSENT_WARNING, audio_group)
        self._recording_warn.setWordWrap(True)
        self._recording_warn.setStyleSheet(
            "background-color: #7f1d1d; color: #fecaca; padding: 6px; "
            "border-radius: 4px; font-weight: bold;"
        )
        self._recording_warn.setVisible(self._base_config.audio.recording_enabled)
        self._recording_chk.toggled.connect(self._recording_warn.setVisible)

        audio_form.addRow("Microphone:", self._mic_combo)
        audio_form.addRow("System Audio (Loopback):", self._out_combo)
        audio_form.addRow("", self._recording_chk)
        audio_form.addRow("", self._recording_warn)
        return audio_group

    def _build_vad_group(self, parent: QWidget) -> QGroupBox:
        vad_group = QGroupBox("Voice Activity Detection (Silero VAD)", parent)
        vad_form = QFormLayout(vad_group)

        self._vad_threshold = QDoubleSpinBox(vad_group)
        self._vad_threshold.setRange(0.05, 0.95)
        self._vad_threshold.setSingleStep(0.05)
        self._vad_threshold.setValue(self._base_config.vad.threshold)

        self._silence_ms = QSpinBox(vad_group)
        self._silence_ms.setRange(200, 5000)
        self._silence_ms.setSingleStep(50)
        self._silence_ms.setSuffix(" ms")
        self._silence_ms.setValue(self._base_config.vad.min_silence_ms)

        vad_form.addRow("VAD Sensitivity Threshold:", self._vad_threshold)
        vad_form.addRow("End-of-Turn Silence:", self._silence_ms)
        return vad_group

    def _build_asr_advanced_group(self, parent: QWidget) -> QGroupBox:
        asr_group = QGroupBox("Speech recognition (advanced)", parent)
        form = QFormLayout(asr_group)
        asr = self._base_config.asr

        self._asr_first_engine = QComboBox(asr_group)
        self._asr_first_engine.addItem("Vosk (small offline)", userData="vosk")
        self._asr_first_engine.addItem(
            "Sherpa Zipformer (streaming ONNX)",
            userData="sherpa_zipformer",
        )
        self._select_combo_data(self._asr_first_engine, asr.first_pass.engine)

        self._asr_first_model = QLineEdit(asr.first_pass.model, asr_group)
        self._asr_second_enabled = QCheckBox(
            "Enable offline second-pass re-decode when CPU allows",
            asr_group,
        )
        self._asr_second_enabled.setChecked(asr.second_pass.enabled)

        self._asr_second_engine = QComboBox(asr_group)
        for label, key in (
            ("None (disabled)", "none"),
            ("Sherpa Moonshine Base (MIT)", "sherpa_moonshine"),
            ("Sherpa Zipformer Offline (Apache-2.0)", "sherpa_zipformer"),
            ("Faster-Whisper (8 GB+ only)", "faster_whisper"),
        ):
            self._asr_second_engine.addItem(label, userData=key)
        self._select_combo_data(self._asr_second_engine, asr.second_pass.engine)

        self._asr_second_model = QLineEdit(asr.second_pass.model, asr_group)
        self._asr_hotwords_chk = QCheckBox(
            "Enable contextual hotwords from knowledge packs",
            asr_group,
        )
        self._asr_hotwords_chk.setChecked(asr.hotwords.enabled)

        self._asr_hpf_chk = QCheckBox(
            "Enable 80 Hz DC/high-pass filter (both streams)",
            asr_group,
        )
        self._asr_hpf_chk.setChecked(asr.frontend.highpass_enabled)

        self._asr_agc_chk = QCheckBox(
            "Enable mic-only slow AGC + limiter",
            asr_group,
        )
        self._asr_agc_chk.setChecked(asr.frontend.agc_enabled)

        self._asr_denoise_chk = QCheckBox(
            "Enable RNNoise denoiser (48 kHz, optional)",
            asr_group,
        )
        self._asr_denoise_chk.setChecked(asr.frontend.denoise)

        form.addRow("First-pass Engine:", self._asr_first_engine)
        form.addRow("First-pass Model:", self._asr_first_model)
        form.addRow("", self._asr_second_enabled)
        form.addRow("Second-pass Engine:", self._asr_second_engine)
        form.addRow("Second-pass Model:", self._asr_second_model)
        form.addRow("", self._asr_hotwords_chk)
        form.addRow("", self._asr_hpf_chk)
        form.addRow("", self._asr_agc_chk)
        form.addRow("", self._asr_denoise_chk)
        return asr_group

    def _build_llm_group(self, parent: QWidget) -> QGroupBox:
        llm_group = QGroupBox("Local AI Model (llama.cpp CPU)", parent)
        llm_form = QFormLayout(llm_group)

        self._profile_combo = QComboBox(llm_group)
        self._profile_combo.addItem("auto (recommended)", userData="auto")
        for profile_name in sorted(self._base_config.llm.profiles.keys()):
            self._profile_combo.addItem(profile_name, userData=profile_name)
        initial_choice = (
            self._base_config.llm.profile_choice
            if getattr(self._base_config.llm, "profile_choice", "auto") != "auto"
            else "auto"
        )
        self._select_combo_data(self._profile_combo, initial_choice)
        self._profile_combo.currentIndexChanged.connect(self._sync_profile_fields)

        self._low_mem_chk = QCheckBox(
            "Low-memory mode (< 1.2 GB RAM: 0.6B model, n_ctx<=1536, no auto summary)",
            llm_group,
        )
        self._low_mem_chk.setChecked(self._base_config.low_memory_mode)
        self._auto_low_mem_chk = QCheckBox(
            "Auto-enable low-memory mode on < 6 GB RAM or < 2.5 GB available",
            llm_group,
        )
        self._auto_low_mem_chk.setChecked(self._base_config.auto_low_memory)
        self._profile_combo.activated.connect(self._on_profile_manually_picked)
        self._low_mem_chk.clicked.connect(
            lambda _checked: self._auto_low_mem_chk.setChecked(False)
        )

        custom_row = QHBoxLayout()
        self._custom_path = QLineEdit(
            self._base_config.llm.custom_model_path or "",
            llm_group,
        )
        self._custom_path.setPlaceholderText("Optional custom .gguf path...")
        browse_btn = QPushButton("Browse...", llm_group)
        browse_btn.clicked.connect(self._browse_gguf)
        custom_row.addWidget(self._custom_path, stretch=1)
        custom_row.addWidget(browse_btn)

        active_prof = self._base_config.llm.get_active_profile()
        self._threads_spin = QSpinBox(llm_group)
        self._threads_spin.setRange(0, 64)
        self._threads_spin.setSpecialValueText("Auto (physical cores)")
        self._threads_spin.setValue(active_prof.n_threads)

        self._ctx_spin = QSpinBox(llm_group)
        self._ctx_spin.setRange(512, 32768)
        self._ctx_spin.setSingleStep(256)
        self._ctx_spin.setValue(active_prof.n_ctx)

        llm_form.addRow("Model Profile:", self._profile_combo)
        llm_form.addRow("", self._low_mem_chk)
        llm_form.addRow("", self._auto_low_mem_chk)
        llm_form.addRow("Custom GGUF Path:", custom_row)
        llm_form.addRow("CPU Threads:", self._threads_spin)
        llm_form.addRow("Context Size (n_ctx):", self._ctx_spin)
        return llm_group

    def _build_misc_group(self, parent: QWidget) -> QGroupBox:
        misc_group = QGroupBox("Retention, Theme & Hotkeys", parent)
        misc_form = QFormLayout(misc_group)

        self._retention_spin = QSpinBox(misc_group)
        self._retention_spin.setRange(1, 3650)
        self._retention_spin.setSuffix(" days")
        self._retention_spin.setValue(self._base_config.storage.retention_days)

        self._theme_combo = QComboBox(misc_group)
        self._theme_combo.addItem("Dark", userData="dark")
        self._theme_combo.addItem("Light", userData="light")
        self._theme_combo.setCurrentIndex(
            1 if self._base_config.ui.theme == "light" else 0
        )

        self._hk_listen = QKeySequenceEdit(
            QKeySequence(self._base_config.ui.hotkeys.toggle_listening),
            misc_group,
        )
        self._hk_suggest = QKeySequenceEdit(
            QKeySequence(self._base_config.ui.hotkeys.suggest_now),
            misc_group,
        )
        self._hk_dismiss = QKeySequenceEdit(
            QKeySequence(self._base_config.ui.hotkeys.dismiss),
            misc_group,
        )
        self._hk_overlay = QKeySequenceEdit(
            QKeySequence(self._base_config.ui.hotkeys.toggle_overlay),
            misc_group,
        )

        misc_form.addRow("Transcript Retention:", self._retention_spin)
        misc_form.addRow("Theme:", self._theme_combo)
        misc_form.addRow("Start/Stop Listening:", self._hk_listen)
        misc_form.addRow("Suggest Now:", self._hk_suggest)
        misc_form.addRow("Dismiss Suggestion:", self._hk_dismiss)
        misc_form.addRow("Toggle Overlay:", self._hk_overlay)
        return misc_group

    @staticmethod
    def _select_combo_data(combo: QComboBox, value: Any) -> None:
        idx = combo.findData(value)
        if idx >= 0:
            combo.setCurrentIndex(idx)

    def _on_profile_manually_picked(self) -> None:
        chosen = str(self._profile_combo.currentData() or "auto")
        if chosen == "auto":
            self._auto_low_mem_chk.setChecked(True)
        else:
            self._auto_low_mem_chk.setChecked(False)

    def _sync_profile_fields(self) -> None:
        name = str(self._profile_combo.currentData() or "auto")
        if name == "auto":
            name = "low_memory" if self._low_mem_chk.isChecked() else "normal"
        prof = self._base_config.llm.profiles.get(name)
        if prof is not None:
            self._threads_spin.setValue(prof.n_threads)
            self._ctx_spin.setValue(prof.n_ctx)

    def _browse_gguf(self) -> None:
        selected, _ = QFileDialog.getOpenFileName(
            self,
            "Select Local GGUF Model",
            "",
            "GGUF Models (*.gguf);;All Files (*)",
        )
        if selected:
            self._custom_path.setText(selected)

    def build_updated_config(self) -> AppConfig:
        """Return a newly validated ``AppConfig`` reflecting dialog inputs."""
        data = self._base_config.model_dump()
        data["audio"]["input_device"] = self._mic_combo.currentData()
        data["audio"]["output_device"] = self._out_combo.currentData()
        data["audio"]["recording_enabled"] = self._recording_chk.isChecked()

        data["vad"]["threshold"] = float(self._vad_threshold.value())
        data["vad"]["min_silence_ms"] = int(self._silence_ms.value())

        data["asr"]["first_pass"]["engine"] = str(
            self._asr_first_engine.currentData() or "vosk"
        )
        data["asr"]["first_pass"]["model"] = (
            self._asr_first_model.text().strip() or "auto"
        )
        data["asr"]["second_pass"]["enabled"] = self._asr_second_enabled.isChecked()
        data["asr"]["second_pass"]["engine"] = str(
            self._asr_second_engine.currentData() or "none"
        )
        data["asr"]["second_pass"]["model"] = self._asr_second_model.text().strip()
        data["asr"]["hotwords"]["enabled"] = self._asr_hotwords_chk.isChecked()
        data["asr"]["frontend"]["highpass_enabled"] = self._asr_hpf_chk.isChecked()
        data["asr"]["frontend"]["agc_enabled"] = self._asr_agc_chk.isChecked()
        data["asr"]["frontend"]["denoise"] = self._asr_denoise_chk.isChecked()

        chosen_profile = str(self._profile_combo.currentData() or "auto")
        data["low_memory_mode"] = self._low_mem_chk.isChecked()
        data["auto_low_memory"] = self._auto_low_mem_chk.isChecked()
        data["llm"]["profile_choice"] = (
            chosen_profile
            if chosen_profile != "auto"
            else (
                "low_memory"
                if data["low_memory_mode"] and not data["auto_low_memory"]
                else "auto"
            )
        )
        data["llm"]["active_profile"] = chosen_profile
        custom = self._custom_path.text().strip()
        data["llm"]["custom_model_path"] = custom or None

        target_prof = (
            "low_memory"
            if data["low_memory_mode"]
            else ("normal" if chosen_profile == "auto" else chosen_profile)
        )
        if target_prof in data["llm"]["profiles"]:
            data["llm"]["profiles"][target_prof]["n_threads"] = int(
                self._threads_spin.value()
            )
            data["llm"]["profiles"][target_prof]["n_ctx"] = int(self._ctx_spin.value())

        data["storage"]["retention_days"] = int(self._retention_spin.value())
        data["ui"]["theme"] = str(self._theme_combo.currentData() or "dark")

        hk = data["ui"]["hotkeys"]
        hk["toggle_listening"] = (
            self._hk_listen.keySequence().toString() or hk["toggle_listening"]
        )
        hk["suggest_now"] = (
            self._hk_suggest.keySequence().toString() or hk["suggest_now"]
        )
        hk["dismiss"] = self._hk_dismiss.keySequence().toString() or hk["dismiss"]
        hk["toggle_overlay"] = (
            self._hk_overlay.keySequence().toString() or hk["toggle_overlay"]
        )

        return AppConfig.model_validate(data)
