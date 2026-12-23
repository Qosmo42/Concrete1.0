"""Opt-in CLI helper to record an explicit, non-confidential authorized operator test clip."""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from audioflow.config import load_config
from audioflow.recorder import DualAudioRecorder, archive_track_to_flac


def main() -> int:
    parser = argparse.ArgumentParser(description="Record a short authorized operator test clip for AudioFlow benchmarking.")
    parser.add_argument("--duration", type=float, default=30.0, help="Recording duration in seconds (default: 30).")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path("research/benchmark_data/operator_test"),
        help="Output directory for recorded WAV tracks.",
    )
    args = parser.parse_args()

    cfg = load_config()
    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    recorder = DualAudioRecorder(cfg.audio)

    print(f"[AudioFlow Operator Test] Starting explicit authorized capture for {args.duration:.1f}s...")
    print("[AudioFlow Operator Test] Output directory:", out_dir.resolve())
    mic_dev, loop_dev = recorder.start(session_dir=out_dir)
    print(f"[AudioFlow Operator Test] Mic: {mic_dev.name} | Loopback: {loop_dev.name}")
    print("[AudioFlow Operator Test] SPEAK NOW...")

    t0 = time.monotonic()
    try:
        while time.monotonic() - t0 < args.duration:
            time.sleep(0.25)
    except KeyboardInterrupt:
        print("\n[AudioFlow Operator Test] Stopped early by operator.")

    rec = recorder.stop()
    print(
        f"[AudioFlow Operator Test] Stopped: duration={rec.duration_seconds:.2f}s, "
        f"mic_frames={rec.mic_frames_written}, loopback_frames={rec.loopback_frames_written}"
    )
    if rec.mic_wav_path.is_file():
        archive_track_to_flac(rec.mic_wav_path, target_sample_rate=16000, remove_source=False)
    print("[AudioFlow Operator Test] Saved:", rec.mic_wav_path, rec.system_wav_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
