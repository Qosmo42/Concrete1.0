"""Standalone M2 VAD + Vosk transcription check tool (live or WAV replay).

Lets you test live dual-stream English and Hindi/Hinglish transcription once
``silero_vad.onnx`` and the Vosk model(s) are placed in ``models/``, even if
you have not downloaded the larger GGUF LLM model yet.
"""

from __future__ import annotations

import argparse
import queue
import sys
import threading
import time
import uuid
import wave
from pathlib import Path

import numpy as np

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.asr.worker import AsrPipelineManager  # noqa: E402
from occi.audio.capture import DualAudioCaptureManager  # noqa: E402
from occi.audio.resample import resample_pcm16  # noqa: E402
from occi.config import get_data_dir, load_config  # noqa: E402
from occi.events import AudioFrame, Utterance  # noqa: E402
from occi.system.logging_setup import configure_logging  # noqa: E402
from occi.system.offline_guard import install_offline_guard  # noqa: E402


def _feed_wav_to_queue(
    wav_path: Path,
    speaker: str,
    target_queue: queue.Queue[AudioFrame],
) -> None:
    """Read a WAV file, resample to 16 kHz mono, and push 512-sample frames."""
    with wave.open(str(wav_path), "rb") as wf:
        channels = wf.getnchannels()
        sample_width = wf.getsampwidth()
        rate = wf.getframerate()
        if sample_width != 2:
            raise ValueError(f"{wav_path} must be 16-bit PCM WAV.")
        raw = wf.readframes(wf.getnframes())

    pcm = np.frombuffer(raw, dtype=np.int16)
    mono_16k = resample_pcm16(pcm, in_rate=rate, out_rate=16000, in_channels=channels)

    # Append 1 second of silence so VAD triggers end-of-turn cleanly at file end.
    trailing_silence = np.zeros(16000, dtype=np.int16)
    mono_16k = np.concatenate((mono_16k, trailing_silence))

    ts = 0.0
    for start in range(0, mono_16k.size, 512):
        chunk = mono_16k[start : start + 512]
        if chunk.size < 512:
            padded = np.zeros(512, dtype=np.int16)
            padded[: chunk.size] = chunk
            chunk = padded
        frame = AudioFrame(
            speaker=speaker,  # type: ignore[arg-type]
            pcm16=chunk,
            timestamp_s=ts,
            sample_rate=16000,
        )
        target_queue.put(frame)
        ts += 512.0 / 16000.0


def run_wav_check(
    wav_you: Path | None,
    wav_other: Path | None,
    language: str,
) -> int:
    """Transcribe one or two local WAV files through Silero VAD + Vosk."""
    config = load_config()
    configure_logging(log_dir=get_data_dir() / "logs", level=config.logging.level)
    install_offline_guard(allow_loopback=config.system.allow_loopback)

    you_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=4096)
    other_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=4096)

    def on_utt(utt: Utterance) -> None:
        if utt.is_final:
            label = "YOU" if utt.speaker == "you" else "OTHER"
            print(
                f"[{label}] ({utt.start_time:.2f}s-{utt.end_time:.2f}s): {utt.normalized_text}"
            )

    asr = AsrPipelineManager(
        config=config,
        app_dir=APP_DIR,
        you_frame_queue=you_q,
        other_frame_queue=other_q,
        on_utterance=on_utt,
        on_error=lambda msg: print(f"ERROR: {msg}", file=sys.stderr),
    )

    asr.start(session_id=uuid.uuid4().hex, language=language)
    try:
        if wav_you is not None:
            _feed_wav_to_queue(wav_you, "you", you_q)
        if wav_other is not None:
            _feed_wav_to_queue(wav_other, "other", other_q)
        while not you_q.empty() or not other_q.empty():
            time.sleep(0.05)
        time.sleep(0.3)
    finally:
        asr.stop()
    return 0


def run_gui() -> int:
    """Open the M2 live audio + live transcript test window."""
    from PySide6.QtCore import Signal
    from PySide6.QtGui import QCloseEvent
    from PySide6.QtWidgets import (
        QApplication,
        QComboBox,
        QHBoxLayout,
        QLabel,
        QMainWindow,
        QMessageBox,
        QVBoxLayout,
        QWidget,
    )

    from occi.conversation.transcript import TranscriptManager
    from occi.ui.audio_panel import AudioMonitorPanel
    from occi.ui.transcript_panel import TranscriptPanel

    config = load_config()
    configure_logging(log_dir=get_data_dir() / "logs", level=config.logging.level)
    install_offline_guard(allow_loopback=config.system.allow_loopback)

    app = QApplication(sys.argv)

    class AsrCheckWindow(QMainWindow):
        asr_status = Signal(bool, str)

        def __init__(self) -> None:
            super().__init__()
            self.setWindowTitle("OCCI M2 — Live VAD + Vosk Transcript Check")
            self.resize(860, 580)
            self._active = False

            self._you_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=128)
            self._other_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=128)
            self._transcript = TranscriptManager()

            central = QWidget(self)
            layout = QVBoxLayout(central)

            lang_row = QHBoxLayout()
            lang_row.addWidget(QLabel("Session Language:", central))
            self._lang_combo = QComboBox(central)
            self._lang_combo.addItem("English (India)", userData="english")
            self._lang_combo.addItem("Hindi / Hinglish", userData="hindi_hinglish")
            self._lang_combo.setCurrentIndex(
                1 if config.asr.session_language == "hindi_hinglish" else 0
            )
            self._lang_combo.currentIndexChanged.connect(self._on_lang_changed)
            lang_row.addWidget(self._lang_combo)
            lang_row.addStretch(1)
            layout.addLayout(lang_row)

            self._audio_panel = AudioMonitorPanel(
                listening_allowed=True, parent=central
            )
            self._audio_panel.refresh_devices(
                preferred_input=config.audio.input_device,
                preferred_output=config.audio.output_device,
            )
            layout.addWidget(self._audio_panel)

            self._transcript_panel = TranscriptPanel(self._transcript, parent=central)
            layout.addWidget(self._transcript_panel, stretch=1)
            self.setCentralWidget(central)

            self._capture = DualAudioCaptureManager(
                audio_config=config.audio,
                you_frame_queue=self._you_q,
                other_frame_queue=self._other_q,
                on_level=self._audio_panel.handle_level_update,
                on_health=self._audio_panel.handle_health_event,
                on_echo=self._audio_panel.handle_echo_event,
            )
            self._asr = AsrPipelineManager(
                config=config,
                app_dir=APP_DIR,
                you_frame_queue=self._you_q,
                other_frame_queue=self._other_q,
                on_utterance=self._transcript.add_utterance,
                on_error=lambda msg: self.asr_status.emit(False, msg),
            )

            self._audio_panel.start_requested.connect(self._start)
            self._audio_panel.stop_requested.connect(self._stop)
            self._audio_panel.devices_changed.connect(self._capture.set_devices)
            self.asr_status.connect(self._on_asr_status)
            self.statusBar().showMessage(
                "Ready. Select language and click Start Listening."
            )

        def _lang(self) -> str:
            return str(self._lang_combo.currentData() or "english")

        def _on_lang_changed(self) -> None:
            if self._active:
                self._asr.stop()
                self._start_asr_async(self._lang())

        def _start(self) -> None:
            self._active = True
            self._capture.set_devices(
                self._audio_panel.selected_input_device(),
                self._audio_panel.selected_output_device(),
            )
            self._capture.start()
            self._audio_panel.set_listening_state(True)
            self.statusBar().showMessage("Loading Silero VAD + Vosk model...")
            self._start_asr_async(self._lang())

        def _start_asr_async(self, language: str) -> None:
            def _load() -> None:
                try:
                    self._asr.start(session_id=uuid.uuid4().hex, language=language)
                    self.asr_status.emit(True, f"Transcribing ({language})")
                except Exception as exc:
                    self.asr_status.emit(False, f"ASR failed to load: {exc}")

            threading.Thread(target=_load, daemon=True).start()

        def _on_asr_status(self, ok: bool, message: str) -> None:
            self.statusBar().showMessage(message)
            if not ok and self._active:
                QMessageBox.warning(self, "ASR Model Error", message)

        def _stop(self) -> None:
            self._active = False
            self._capture.stop()
            self._asr.stop()
            self._audio_panel.set_listening_state(False)
            self.statusBar().showMessage("Stopped.")

        def closeEvent(self, event: QCloseEvent) -> None:
            self._stop()
            super().closeEvent(event)

    window = AsrCheckWindow()
    window.show()
    return app.exec()


def main() -> int:
    """CLI entry point for M2 ASR verification."""
    parser = argparse.ArgumentParser(description="OCCI M2 ASR Check")
    parser.add_argument("--wav-you", type=Path, default=None, help="WAV file for 'You'")
    parser.add_argument(
        "--wav-other", type=Path, default=None, help="WAV file for 'Other'"
    )
    parser.add_argument(
        "--language",
        choices=["english", "hindi_hinglish"],
        default="english",
        help="Session language for WAV mode",
    )
    args = parser.parse_args()

    if args.wav_you is not None or args.wav_other is not None:
        return run_wav_check(args.wav_you, args.wav_other, args.language)
    return run_gui()


if __name__ == "__main__":
    raise SystemExit(main())
