"""Thin runner executing AudioFlow v0.3 baseline pipelines on benchmark WAV tracks."""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

from audioflow.config import load_config
from audioflow.progressive import ProgressiveSessionWorker
from audioflow.providers import ASRProviderRouter


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["parakeet_prog15", "whisper_small"], required=True)
    parser.add_argument("--mic-wav", type=Path, required=True)
    parser.add_argument("--sys-wav", type=Path, default=None)
    parser.add_argument("--out-json", type=Path, required=True)
    args = parser.parse_args()

    cfg = load_config()
    cfg.transcription.cpu_threads = 6
    cfg.transcription.language = "auto"

    with tempfile.TemporaryDirectory(prefix="af_bench_") as tmp:
        session_dir = Path(tmp)
        mic_audio, sr = sf.read(str(args.mic_wav), dtype="float32", always_2d=True)
        mic_mono = mic_audio[:, 0]
        dur = mic_mono.size / float(sr)

        if args.sys_wav is not None and args.sys_wav.is_file():
            sys_audio, sys_sr = sf.read(str(args.sys_wav), dtype="float32", always_2d=True)
            sys_mono = sys_audio[:, 0]
            dur = max(dur, sys_mono.size / float(sys_sr))
        else:
            sys_mono = np.zeros(0, dtype=np.float32)
            sys_sr = sr

        metadata = {
            "session_id": "benchmark",
            "duration_seconds": round(dur, 3),
            "trigger_mode": "benchmark",
            "mic_device_name": "benchmark_mic",
            "loopback_device_name": "benchmark_sys" if args.sys_wav else None,
        }

        if args.mode == "parakeet_prog15":
            cfg.transcription.provider = "parakeet_local"
            cfg.transcription.progressive_enabled = True
            cfg.transcription.progressive_chunk_seconds = 15.0
            cfg.transcription.progressive_overlap_seconds = 1.0
            router = ASRProviderRouter(cfg)
            worker = ProgressiveSessionWorker(cfg, router)

            frame_step = 1600  # 100ms chunks
            max_frames = max(mic_mono.size, sys_mono.size)
            for idx in range(0, max_frames, frame_step):
                if idx < mic_mono.size:
                    pcm = (np.clip(mic_mono[idx : idx + frame_step], -1.0, 1.0) * 32767.0).astype(np.int16).tobytes()
                    worker.feed_pcm("ME", pcm, sr)
                if idx < sys_mono.size:
                    pcm = (np.clip(sys_mono[idx : idx + frame_step], -1.0, 1.0) * 32767.0).astype(np.int16).tobytes()
                    worker.feed_pcm("SYSTEM AUDIO", pcm, sys_sr)

            sys_path = args.sys_wav if (args.sys_wav and args.sys_wav.is_file()) else (session_dir / "missing_sys.wav")
            result = worker.finalize(session_dir, args.mic_wav, sys_path, metadata)
        else:
            cfg.transcription.provider = "whisper_local"
            cfg.transcription.progressive_enabled = False
            router = ASRProviderRouter(cfg)
            sys_path = args.sys_wav if (args.sys_wav and args.sys_wav.is_file()) else (session_dir / "missing_sys.wav")
            result = router.whisper_backend.transcribe_session(session_dir, args.mic_wav, sys_path, metadata)

        payload = {
            "segments": [
                {
                    "start": s.start,
                    "end": s.end,
                    "speaker": s.source,
                    "text": s.text,
                    "language": s.language,
                }
                for s in result.segments
            ],
            "diarization": [
                {"start": s.start, "end": s.end, "speaker": s.source}
                for s in result.segments
            ],
            "audio_duration": result.audio_duration_seconds,
            "model_load_seconds": result.model_load_seconds,
            "inference_seconds": result.inference_seconds,
        }
        args.out_json.parent.mkdir(parents=True, exist_ok=True)
        args.out_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
