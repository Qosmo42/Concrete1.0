"""Official sherpa-onnx OfflineSpeakerDiarization CLI wrapper (upstream Apache-2.0)."""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import sherpa_onnx
import soundfile as sf


def main() -> int:
    parser = argparse.ArgumentParser(description="Run upstream sherpa-onnx OfflineSpeakerDiarization.")
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--segmentation-model", type=Path, required=True)
    parser.add_argument("--embedding-model", type=Path, required=True)
    parser.add_argument("--out-json", type=Path, required=True)
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--num-clusters", type=int, default=-1)
    parser.add_argument("--threshold", type=float, default=0.5)
    args = parser.parse_args()

    audio, sr = sf.read(str(args.wav), dtype="float32", always_2d=True)
    mono = np.ascontiguousarray(audio[:, 0] if audio.shape[1] == 1 else audio.mean(axis=1), dtype=np.float32)
    if sr != 16000:
        raise ValueError(f"Expected 16 kHz audio for sherpa-onnx diarization, got {sr} Hz.")

    t0 = time.perf_counter()
    cfg = sherpa_onnx.OfflineSpeakerDiarizationConfig(
        segmentation=sherpa_onnx.OfflineSpeakerSegmentationModelConfig(
            pyannote=sherpa_onnx.OfflineSpeakerSegmentationPyannoteModelConfig(
                model=str(args.segmentation_model),
            ),
            num_threads=max(1, args.threads),
            provider="cpu",
        ),
        embedding=sherpa_onnx.SpeakerEmbeddingExtractorConfig(
            model=str(args.embedding_model),
            num_threads=max(1, args.threads),
            provider="cpu",
        ),
        clustering=sherpa_onnx.FastClusteringConfig(
            num_clusters=args.num_clusters,
            threshold=args.threshold,
        ),
        min_duration_on=0.3,
        min_duration_off=0.5,
    )
    if not cfg.validate():
        raise RuntimeError("Invalid sherpa-onnx OfflineSpeakerDiarizationConfig.")

    diarizer = sherpa_onnx.OfflineSpeakerDiarization(cfg)
    result = diarizer.process(mono).sort_by_start_time()
    diar_segments = [
        {
            "start": round(float(seg.start), 3),
            "end": round(float(seg.end), 3),
            "speaker": f"SPEAKER_{seg.speaker:02d}",
        }
        for seg in result
    ]

    args.out_json.parent.mkdir(parents=True, exist_ok=True)
    args.out_json.write_text(
        json.dumps(
            {
                "diarization": diar_segments,
                "elapsed_seconds": round(time.perf_counter() - t0, 3),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
