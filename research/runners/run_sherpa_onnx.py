"""Thin runner executing official sherpa-onnx VAD + Whisper Turbo ASR + OfflineSpeakerDiarization."""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import sherpa_onnx
import soundfile as sf

MODELS_DIR = Path(__file__).resolve().parents[1] / "candidates" / "sherpa-onnx" / "models"


def run_diarization(audio: np.ndarray, num_threads: int = 4) -> list[dict[str, float | str]]:
    cfg = sherpa_onnx.OfflineSpeakerDiarizationConfig(
        segmentation=sherpa_onnx.OfflineSpeakerSegmentationModelConfig(
            pyannote=sherpa_onnx.OfflineSpeakerSegmentationPyannoteModelConfig(
                model=str(MODELS_DIR / "sherpa-onnx-pyannote-segmentation-3-0" / "model.onnx"),
            ),
            num_threads=num_threads,
            provider="cpu",
        ),
        embedding=sherpa_onnx.SpeakerEmbeddingExtractorConfig(
            model=str(MODELS_DIR / "wespeaker_en_voxceleb_resnet34_LM.onnx"),
            num_threads=num_threads,
            provider="cpu",
        ),
        clustering=sherpa_onnx.FastClusteringConfig(num_clusters=-1, threshold=0.5),
        min_duration_on=0.3,
        min_duration_off=0.5,
    )
    if not cfg.validate():
        raise RuntimeError("Invalid sherpa-onnx diarization config")
    sd = sherpa_onnx.OfflineSpeakerDiarization(cfg)
    result = sd.process(audio).sort_by_start_time()
    return [
        {"start": round(float(s.start), 3), "end": round(float(s.end), 3), "speaker": f"SPEAKER_{s.speaker:02d}"}
        for s in result
    ]


def pick_speaker(start: float, end: float, diar: list[dict[str, float | str]]) -> str:
    if not diar:
        return "SPEAKER_00"
    overlaps: dict[str, float] = {}
    for d in diar:
        ov = max(0.0, min(end, float(d["end"])) - max(start, float(d["start"])))
        if ov > 0:
            spk = str(d["speaker"])
            overlaps[spk] = overlaps.get(spk, 0.0) + ov
    if overlaps:
        return max(overlaps.items(), key=lambda kv: kv[1])[0]
    mid = 0.5 * (start + end)
    nearest = min(diar, key=lambda d: abs(0.5 * (float(d["start"]) + float(d["end"])) - mid))
    return str(nearest["speaker"])


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--out-json", type=Path, required=True)
    parser.add_argument("--language", type=str, default="")
    parser.add_argument("--diarize-only", action="store_true")
    parser.add_argument("--threads", type=int, default=6)
    args = parser.parse_args()

    audio, sr = sf.read(str(args.wav), dtype="float32", always_2d=True)
    mono = np.ascontiguousarray(audio[:, 0], dtype=np.float32)
    if sr != 16000:
        raise ValueError(f"Expected 16kHz wav, got {sr}")

    t0 = time.perf_counter()
    diar_segs = run_diarization(mono, num_threads=min(4, args.threads))
    t_diar = round(time.perf_counter() - t0, 3)

    if args.diarize_only:
        payload = {"diarization": diar_segs, "segments": [], "diar_seconds": t_diar}
        args.out_json.parent.mkdir(parents=True, exist_ok=True)
        args.out_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        return 0

    t1 = time.perf_counter()
    whisper_dir = MODELS_DIR / "sherpa-onnx-whisper-turbo"
    recognizer = sherpa_onnx.OfflineRecognizer.from_whisper(
        encoder=str(whisper_dir / "turbo-encoder.int8.onnx"),
        decoder=str(whisper_dir / "turbo-decoder.int8.onnx"),
        tokens=str(whisper_dir / "turbo-tokens.txt"),
        num_threads=args.threads,
        decoding_method="greedy_search",
        language=args.language,
        task="transcribe",
    )

    vad_cfg = sherpa_onnx.VadModelConfig()
    vad_cfg.silero_vad.model = str(MODELS_DIR / "silero_vad.onnx")
    vad_cfg.silero_vad.min_silence_duration = 0.25
    vad_cfg.silero_vad.max_speech_duration = 25.0
    vad = sherpa_onnx.VoiceActivityDetector(vad_cfg, buffer_size_in_seconds=120)

    step = 512
    rem = mono.size % step
    padded = np.pad(mono, (0, step - rem)) if rem else mono
    for idx in range(0, padded.size, step):
        vad.accept_waveform(padded[idx : idx + step])
    vad.flush()

    transcript_segs: list[dict[str, float | str]] = []
    while not vad.empty():
        seg = vad.front
        start_s = float(seg.start) / 16000.0
        samples = np.array(seg.samples, dtype=np.float32, copy=True)
        vad.pop()
        end_s = start_s + samples.size / 16000.0
        stream = recognizer.create_stream()
        stream.accept_waveform(16000, samples)
        recognizer.decode_stream(stream)
        text = stream.result.text.strip()
        if text:
            spk = pick_speaker(start_s, end_s, diar_segs)
            transcript_segs.append(
                {"start": round(start_s, 3), "end": round(end_s, 3), "speaker": spk, "text": text}
            )

    t_asr = round(time.perf_counter() - t1, 3)
    payload = {
        "diarization": diar_segs,
        "segments": transcript_segs,
        "diar_seconds": t_diar,
        "asr_seconds": t_asr,
    }
    args.out_json.parent.mkdir(parents=True, exist_ok=True)
    args.out_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
