"""Standalone M1 audio capture verification tool (GUI or headless soak test).

Lets you test live microphone + WASAPI loopback level meters, device selection,
device-loss recovery, and echo detection without requiring the offline ASR/LLM
models to be downloaded first.
"""

from __future__ import annotations

import argparse
import json
import queue
import sys
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pyaudiowpatch as pyaudio

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.audio.capture import DualAudioCaptureManager  # noqa: E402
from occi.audio.devices import list_input_devices, list_loopback_devices  # noqa: E402
from occi.config import get_data_dir, load_config  # noqa: E402
from occi.events import (  # noqa: E402
    AudioFrame,
    AudioLevelUpdate,
    EchoWarningEvent,
    StreamHealthEvent,
)
from occi.system.logging_setup import configure_logging  # noqa: E402
from occi.system.offline_guard import install_offline_guard  # noqa: E402


class _AudioStatsRecorder:
    """Thread-safe stats collector for V3 real audio verification."""

    def __init__(self, mode: str) -> None:
        self.mode = mode
        self._lock = threading.Lock()
        self.started_utc = datetime.now(UTC).isoformat()
        self.t0 = time.monotonic()
        self.streams: dict[str, dict[str, Any]] = {
            "you": {
                "last_frame_ts": None,
                "gaps_over_100ms": 0,
                "max_gap_ms": 0.0,
                "level_updates": 0,
                "nonzero_level_updates": 0,
                "max_peak": 0.0,
                "rms_sum": 0.0,
            },
            "other": {
                "last_frame_ts": None,
                "gaps_over_100ms": 0,
                "max_gap_ms": 0.0,
                "level_updates": 0,
                "nonzero_level_updates": 0,
                "max_peak": 0.0,
                "rms_sum": 0.0,
            },
        }
        self.health_events: list[dict[str, Any]] = []
        self.echo_events: list[dict[str, Any]] = []

    def record_frame(self, frame: AudioFrame) -> None:
        with self._lock:
            st = self.streams[frame.speaker]
            prev = st["last_frame_ts"]
            if prev is not None:
                gap_ms = max(0.0, (frame.timestamp_s - prev) * 1000.0)
                st["max_gap_ms"] = max(st["max_gap_ms"], gap_ms)
                if gap_ms > 100.0:
                    st["gaps_over_100ms"] += 1
            st["last_frame_ts"] = frame.timestamp_s

    def record_level(self, update: AudioLevelUpdate) -> None:
        with self._lock:
            st = self.streams[update.speaker]
            st["level_updates"] += 1
            if update.peak > 0.005:
                st["nonzero_level_updates"] += 1
            st["max_peak"] = max(st["max_peak"], update.peak)
            st["rms_sum"] += update.rms

    def record_health(self, event: StreamHealthEvent) -> None:
        with self._lock:
            self.health_events.append(
                {
                    "elapsed_s": round(time.monotonic() - self.t0, 2),
                    "speaker": event.speaker,
                    "state": event.state,
                    "message": event.message,
                }
            )

    def record_echo(self, event: EchoWarningEvent) -> None:
        with self._lock:
            self.echo_events.append(
                {
                    "elapsed_s": round(time.monotonic() - self.t0, 2),
                    "active": event.active,
                    "similarity": round(event.similarity, 3),
                    "message": event.message,
                }
            )

    def build_report(self, manager: DualAudioCaptureManager) -> dict[str, Any]:
        with self._lock:
            duration_s = round(time.monotonic() - self.t0, 2)
            workers = {"you": manager.you_worker, "other": manager.other_worker}
            stream_summary: dict[str, Any] = {}
            for speaker, worker in workers.items():
                st = self.streams[speaker]
                updates = max(1, st["level_updates"])
                overflows = worker.raw_queue_overflows + worker.frame_queue_overflows
                stream_summary[speaker] = {
                    "device_name": worker.connected_device_name,
                    "frames_received": worker.frames_emitted,
                    "active_audio_frames": (
                        worker.frames_emitted - worker.synthetic_silence_frames
                    ),
                    "synthetic_silence_frames": worker.synthetic_silence_frames,
                    "dropped_frames": overflows,
                    "queue_overflows": overflows,
                    "raw_queue_overflows": worker.raw_queue_overflows,
                    "frame_queue_overflows": worker.frame_queue_overflows,
                    "gaps_over_100ms": st["gaps_over_100ms"],
                    "max_gap_ms": round(st["max_gap_ms"], 2),
                    "reconnect_count": worker.reconnect_count,
                    "level_meter": {
                        "updates": st["level_updates"],
                        "nonzero_updates": st["nonzero_level_updates"],
                        "max_peak": round(st["max_peak"], 4),
                        "mean_rms": round(st["rms_sum"] / updates, 5),
                    },
                }
            return {
                "mode": self.mode,
                "started_at_utc": self.started_utc,
                "ended_at_utc": datetime.now(UTC).isoformat(),
                "duration_seconds": duration_s,
                "streams": stream_summary,
                "echo_events": list(self.echo_events),
                "health_events": list(self.health_events),
            }


def print_device_diagnostics() -> int:
    """List PortAudio host APIs, all raw devices, and resolved OCCI endpoints."""
    pa = pyaudio.PyAudio()
    try:
        print("=== PortAudio Host APIs ===")
        for idx in range(pa.get_host_api_count()):
            info = pa.get_host_api_info_by_index(idx)
            print(
                f"  [{idx}] {info.get('name')} | defaultIn={info.get('defaultInputDevice')} "
                f"| defaultOut={info.get('defaultOutputDevice')} | devices={info.get('deviceCount')}"
            )
        print("\n=== All Raw PortAudio Devices ===")
        for idx in range(pa.get_device_count()):
            raw = pa.get_device_info_by_index(idx)
            print(
                f"  [{idx}] hostApi={raw.get('hostApi')} in={raw.get('maxInputChannels')} "
                f"out={raw.get('maxOutputChannels')} loopback={raw.get('isLoopbackDevice', False)} "
                f"sr={raw.get('defaultSampleRate')} name={raw.get('name')!r}"
            )
        print("\n=== OCCI Resolved Input Devices ===")
        mics = list_input_devices(pa=pa)
        for dev in mics:
            print(f"  - [{dev.index}] {dev.display_name}")
        if not mics:
            print("  (none)")
        print("\n=== OCCI Resolved Loopback Devices ===")
        loops = list_loopback_devices(pa=pa)
        for dev in loops:
            print(f"  - [{dev.index}] {dev.display_name}")
        if not loops:
            print("  (none)")
    finally:
        pa.terminate()
    return 0


def _play_speaker_echo_probe(stop_event: threading.Event) -> None:
    """Play 12 seconds of modulated multi-tone speech-band bursts on laptop speakers."""
    import numpy as np

    time.sleep(2.0)  # Wait for capture streams to finish connecting first.
    pa = pyaudio.PyAudio()
    try:
        out_idx: int | None = None
        for idx in range(pa.get_device_count()):
            info = pa.get_device_info_by_index(idx)
            if (
                int(info.get("maxOutputChannels", 0)) >= 2
                and "speakers (realtek" in str(info.get("name", "")).lower()
                and int(info.get("hostApi", -1)) == 2
            ):
                out_idx = idx
                break
        if out_idx is None:
            print("[ECHO-PROBE] Could not find Realtek WASAPI Speakers.", flush=True)
            return

        rate = 44100
        print(
            f"[ECHO-PROBE] Playing 12s modulated audio on Speakers (idx={out_idx})...",
            flush=True,
        )
        t = np.arange(int(rate * 1.0), dtype=np.float32) / rate
        env = np.clip(0.45 + 0.75 * np.sin(2.0 * np.pi * 2.3 * t), 0.0, 1.0)
        sig = (
            env
            * 0.75
            * (
                0.45 * np.sin(2.0 * np.pi * 340.0 * t)
                + 0.35 * np.sin(2.0 * np.pi * 820.0 * t)
                + 0.20 * np.sin(2.0 * np.pi * 1450.0 * t)
            )
        )
        pcm = np.round(np.column_stack((sig, sig)) * 32767.0).astype(np.int16).tobytes()
        stream = pa.open(
            format=pyaudio.paInt16,
            channels=2,
            rate=rate,
            output=True,
            output_device_index=out_idx,
        )
        try:
            for _ in range(12):
                if stop_event.is_set():
                    break
                stream.write(pcm)
        finally:
            stream.stop_stream()
            stream.close()
        print("[ECHO-PROBE] Finished playing Speakers audio.", flush=True)
    finally:
        pa.terminate()


def run_headless(
    duration_s: float,
    output_path: Path,
    input_device: str | None = None,
    output_device: str | None = None,
    play_echo_probe: bool = False,
) -> int:
    """Run dual audio capture headlessly for ``duration_s`` seconds and save JSON."""
    config = load_config()
    if input_device is not None:
        config.audio.input_device = input_device
    if output_device is not None:
        config.audio.output_device = output_device
    configure_logging(log_dir=get_data_dir() / "logs", level=config.logging.level)
    install_offline_guard(allow_loopback=config.system.allow_loopback)

    you_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=128)
    other_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=128)
    latest_peaks = {"you": 0.0, "other": 0.0}
    recorder = _AudioStatsRecorder(mode="headless")

    def on_level(update: AudioLevelUpdate) -> None:
        recorder.record_level(update)
        latest_peaks[update.speaker] = max(latest_peaks[update.speaker], update.peak)

    def on_health(ev: StreamHealthEvent) -> None:
        recorder.record_health(ev)
        print(f"[{ev.speaker}] {ev.state}: {ev.message}", flush=True)

    def on_echo(ev: EchoWarningEvent) -> None:
        recorder.record_echo(ev)
        print(
            f"[ECHO] active={ev.active} (sim={ev.similarity:.2f}): {ev.message}",
            flush=True,
        )

    manager = DualAudioCaptureManager(
        audio_config=config.audio,
        you_frame_queue=you_q,
        other_frame_queue=other_q,
        on_level=on_level,
        on_health=on_health,
        on_echo=on_echo,
    )

    print(f"Starting headless dual capture for {duration_s:.1f}s...", flush=True)
    manager.start()
    probe_stop = threading.Event()
    probe_thread: threading.Thread | None = None
    if play_echo_probe:
        probe_thread = threading.Thread(
            target=_play_speaker_echo_probe, args=(probe_stop,), daemon=True
        )
        probe_thread.start()
    start = time.monotonic()
    last_report = start

    try:
        while (time.monotonic() - start) < duration_s:
            while not you_q.empty():
                recorder.record_frame(you_q.get_nowait())
            while not other_q.empty():
                recorder.record_frame(other_q.get_nowait())

            now = time.monotonic()
            if (now - last_report) >= 2.0:
                elapsed = now - start
                y_bar = "#" * int(min(10, round(latest_peaks["you"] * 20)))
                o_bar = "#" * int(min(10, round(latest_peaks["other"] * 20)))
                print(
                    f"t={elapsed:6.1f}s | you={manager.you_worker.frames_emitted:5d} "
                    f"peak={latest_peaks['you']:.3f} [{y_bar:<10}] | "
                    f"other={manager.other_worker.frames_emitted:5d} "
                    f"peak={latest_peaks['other']:.3f} [{o_bar:<10}]",
                    flush=True,
                )
                latest_peaks["you"] = 0.0
                latest_peaks["other"] = 0.0
                last_report = now
            time.sleep(0.05)
    except KeyboardInterrupt:
        print("\nInterrupted by user; saving report...", flush=True)
    finally:
        probe_stop.set()
        if probe_thread is not None and probe_thread.is_alive():
            probe_thread.join(timeout=2.0)
        while not you_q.empty():
            recorder.record_frame(you_q.get_nowait())
        while not other_q.empty():
            recorder.record_frame(other_q.get_nowait())
        report = recorder.build_report(manager)
        manager.stop()
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print(f"Saved audio verification report to {output_path}", flush=True)

    return 0


def run_gui(output_path: Path) -> int:
    """Open a lightweight Qt window showing live M1 level meters and saving stats on close."""
    from PySide6.QtCore import QTimer
    from PySide6.QtGui import QCloseEvent
    from PySide6.QtWidgets import (
        QApplication,
        QLabel,
        QMainWindow,
        QVBoxLayout,
        QWidget,
    )

    from occi.ui.audio_panel import AudioMonitorPanel

    config = load_config()
    configure_logging(log_dir=get_data_dir() / "logs", level=config.logging.level)
    install_offline_guard(allow_loopback=config.system.allow_loopback)

    app = QApplication(sys.argv)
    recorder = _AudioStatsRecorder(mode="gui")

    class AudioCheckWindow(QMainWindow):
        def __init__(self) -> None:
            super().__init__()
            self.setWindowTitle("OCCI M1 — Live Audio Capture & Level Check")
            self.resize(780, 280)

            central = QWidget(self)
            layout = QVBoxLayout(central)
            info = QLabel(
                "Click Start Listening to test microphone ('You') and system audio ('Other') "
                "level meters, device reconnects, and speaker echo warnings.",
                central,
            )
            info.setWordWrap(True)
            layout.addWidget(info)

            self.panel = AudioMonitorPanel(listening_allowed=True, parent=central)
            self.panel.refresh_devices(
                preferred_input=config.audio.input_device,
                preferred_output=config.audio.output_device,
            )
            layout.addWidget(self.panel)
            self._elapsed_label = QLabel(
                "Elapsed: 00:00 / 10:00 (saved on Stop/Close)", central
            )
            layout.addWidget(self._elapsed_label)
            layout.addStretch(1)
            self.setCentralWidget(central)

            self._ui_timer = QTimer(self)
            self._ui_timer.setInterval(500)
            self._ui_timer.timeout.connect(self._update_elapsed)

            self.manager = DualAudioCaptureManager(
                audio_config=config.audio,
                on_frame=recorder.record_frame,
                on_level=self._on_level,
                on_health=self._on_health,
                on_echo=self._on_echo,
            )
            self._last_saved = False
            self.panel.start_requested.connect(self._start)
            self.panel.stop_requested.connect(self._stop)
            self.panel.devices_changed.connect(self.manager.set_devices)

        def _on_level(self, update: AudioLevelUpdate) -> None:
            recorder.record_level(update)
            self.panel.handle_level_update(update)

        def _on_health(self, ev: StreamHealthEvent) -> None:
            recorder.record_health(ev)
            self.panel.handle_health_event(ev)

        def _on_echo(self, ev: EchoWarningEvent) -> None:
            recorder.record_echo(ev)
            self.panel.handle_echo_event(ev)

        def _update_elapsed(self) -> None:
            if not self.manager.is_running:
                return
            sec = int(max(0.0, time.monotonic() - recorder.t0))
            self._elapsed_label.setText(
                f"Elapsed: {sec // 60:02d}:{sec % 60:02d} / 10:00 | "
                f"you={self.manager.you_worker.frames_emitted} "
                f"other={self.manager.other_worker.frames_emitted} "
                f"echo_events={len(recorder.echo_events)}"
            )

        def _start(self) -> None:
            recorder.t0 = time.monotonic()
            self._last_saved = False
            self.manager.set_devices(
                self.panel.selected_input_device(),
                self.panel.selected_output_device(),
            )
            self.manager.start()
            self.panel.set_listening_state(True)
            self._ui_timer.start()

        def _save_report(self) -> None:
            report = recorder.build_report(self.manager)
            output_path.parent.mkdir(parents=True, exist_ok=True)
            output_path.write_text(
                json.dumps(report, indent=2) + "\n", encoding="utf-8"
            )
            self._last_saved = True

        def _stop(self) -> None:
            self._ui_timer.stop()
            self._save_report()
            self.manager.stop()
            self.panel.set_listening_state(False)
            self._elapsed_label.setText(f"Saved report to {output_path}")

        def closeEvent(self, event: QCloseEvent) -> None:
            if self.manager.is_running or not self._last_saved:
                self._save_report()
            self.manager.stop()
            super().closeEvent(event)

    window = AudioCheckWindow()
    window.show()
    return app.exec()


def main() -> int:
    """CLI entry point for M1 audio verification."""
    parser = argparse.ArgumentParser(description="OCCI M1 Audio Check")
    parser.add_argument(
        "--list-devices",
        action="store_true",
        help="Print all PortAudio host APIs, raw devices, and resolved OCCI endpoints.",
    )
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Run without GUI for automated or soak testing.",
    )
    parser.add_argument(
        "--duration",
        type=float,
        default=10.0,
        help="Duration in seconds for --headless mode (e.g., 600 for 10-minute test).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=APP_DIR / "reports" / "audio_check_real.json",
        help="Path to write JSON verification report.",
    )
    parser.add_argument(
        "--input-device",
        type=str,
        default=None,
        help="Optional microphone name override.",
    )
    parser.add_argument(
        "--output-device",
        type=str,
        default=None,
        help="Optional loopback output device name override.",
    )
    parser.add_argument(
        "--play-speaker-echo",
        action="store_true",
        help="Play 12s modulated audio on Realtek Speakers during capture for echo check.",
    )
    args = parser.parse_args()

    if args.list_devices:
        return print_device_diagnostics()
    if args.headless:
        return run_headless(
            args.duration,
            args.output,
            input_device=args.input_device,
            output_device=args.output_device,
            play_echo_probe=args.play_speaker_echo,
        )
    return run_gui(args.output)


if __name__ == "__main__":
    raise SystemExit(main())
