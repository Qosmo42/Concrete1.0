"""Official upstream whisperX + sherpa-onnx diarized transcription runner."""

from __future__ import annotations

import argparse
import gc
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import soundfile as sf
import torch
import whisperx
import whisperx.diarize


def _words_to_speaker_segments(aligned_result: dict[str, Any]) -> list[dict[str, Any]]:
    """Group upstream assign_word_speakers word assignments into contiguous speaker utterances."""
    out: list[dict[str, Any]] = []
    for seg in aligned_result.get("segments", []):
        words = seg.get("words") or []
        if not words:
            text = str(seg.get("text", "")).strip()
            if text:
                out.append(
                    {
                        "start": round(float(seg.get("start", 0.0)), 3),
                        "end": round(float(seg.get("end", 0.0)), 3),
                        "speaker": str(seg.get("speaker") or "SPEAKER_00"),
                        "text": text,
                        "words": [],
                    }
                )
            continue

        cur_spk: str | None = None
        cur_words: list[dict[str, Any]] = []
        cur_start: float | None = None
        cur_end: float | None = None
        fallback_spk = str(seg.get("speaker") or "SPEAKER_00")

        for w in words:
            token = str(w.get("word", "")).strip()
            if not token:
                continue
            spk = str(w.get("speaker") or fallback_spk)
            w_s = float(w.get("start", cur_end if cur_end is not None else seg.get("start", 0.0)))
            w_e = float(w.get("end", w_s))
            w_item = {
                "word": token,
                "start": round(w_s, 3),
                "end": round(w_e, 3),
                "speaker": spk,
                "score": round(float(w["score"]), 4) if "score" in w else None,
            }
            if cur_spk is None:
                cur_spk = spk
                cur_words = [w_item]
                cur_start = w_s
                cur_end = w_e
            elif spk == cur_spk:
                cur_words.append(w_item)
                cur_end = max(cur_end or w_e, w_e)
            else:
                out.append(
                    {
                        "start": round(cur_start or 0.0, 3),
                        "end": round(cur_end or 0.0, 3),
                        "speaker": cur_spk,
                        "text": " ".join(x["word"] for x in cur_words),
                        "words": cur_words,
                    }
                )
                cur_spk = spk
                cur_words = [w_item]
                cur_start = w_s
                cur_end = w_e

        if cur_words and cur_spk is not None:
            out.append(
                {
                    "start": round(cur_start or 0.0, 3),
                    "end": round(cur_end or 0.0, 3),
                    "speaker": cur_spk,
                    "text": " ".join(x["word"] for x in cur_words),
                    "words": cur_words,
                }
            )
    return out


def _ensure_16k_wav(src_path: Path, tmp_dir: Path) -> Path:
    """Ensure a 16 kHz mono PCM16 WAV exists for sherpa-onnx diarization."""
    info = sf.info(str(src_path))
    if src_path.suffix.lower() == ".wav" and info.samplerate == 16000 and info.channels == 1:
        return src_path
    audio = whisperx.load_audio(str(src_path))
    out_wav = tmp_dir / "audio_16k.wav"
    pcm16 = (np.clip(audio, -1.0, 1.0) * 32767.0).astype(np.int16)
    sf.write(str(out_wav), pcm16, 16000, subtype="PCM_16")
    return out_wav


def main() -> int:
    parser = argparse.ArgumentParser(description="Run upstream whisperX + sherpa-onnx pipeline.")
    parser.add_argument("--audio", type=Path, required=True)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--sherpa-python", type=Path, required=True)
    parser.add_argument("--sherpa-script", type=Path, required=True)
    parser.add_argument("--segmentation-model", type=Path, required=True)
    parser.add_argument("--embedding-model", type=Path, required=True)
    parser.add_argument("--out-json", type=Path, required=True)
    parser.add_argument("--language", type=str, default=None)
    parser.add_argument("--threads", type=int, default=6)
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--vad-onset", type=float, default=0.20)
    parser.add_argument("--cluster-threshold", type=float, default=0.50)
    parser.add_argument("--no-diarize", action="store_true")
    args = parser.parse_args()

    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    torch.set_num_threads(max(1, args.threads))
    t0 = time.perf_counter()

    # 1. Upstream whisperX load + Silero VAD + transcription
    audio = whisperx.load_audio(str(args.audio))
    lang_arg = None if (not args.language or args.language.lower() == "auto") else args.language
    model = whisperx.load_model(
        str(args.model_dir),
        device="cpu",
        compute_type="int8",
        vad_method="silero",
        vad_options={"vad_onset": args.vad_onset},
        language=lang_arg,
        threads=max(1, args.threads),
        local_files_only=True,
    )
    asr_res = model.transcribe(audio, batch_size=max(1, args.batch_size), language=lang_arg)
    detected_lang = str(asr_res.get("language") or lang_arg or "en")

    # Release Whisper weights before loading Wav2Vec2 alignment model to curb peak RAM
    del model
    gc.collect()

    # 2. Upstream whisperX forced word-level alignment
    aligned: dict[str, Any] = asr_res
    try:
        align_model, align_meta = whisperx.load_align_model(language_code=detected_lang, device="cpu")
        aligned = whisperx.align(
            asr_res["segments"],
            align_model,
            align_meta,
            audio,
            device="cpu",
            return_char_alignments=False,
        )
        del align_model
        gc.collect()
    except Exception:
        aligned = asr_res

    # 3. Upstream sherpa-onnx OfflineSpeakerDiarization + whisperX assign_word_speakers
    diar_segs: list[dict[str, Any]] = []
    if not args.no_diarize:
        with tempfile.TemporaryDirectory(prefix="wx_diar_") as tmp:
            tmp_dir = Path(tmp)
            wav_16k = _ensure_16k_wav(args.audio, tmp_dir)
            diar_json = tmp_dir / "diar.json"
            subprocess.run(
                [
                    str(args.sherpa_python),
                    str(args.sherpa_script),
                    "--wav",
                    str(wav_16k),
                    "--segmentation-model",
                    str(args.segmentation_model),
                    "--embedding-model",
                    str(args.embedding_model),
                    "--out-json",
                    str(diar_json),
                    "--threads",
                    str(min(4, max(1, args.threads))),
                    "--threshold",
                    str(args.cluster_threshold),
                ],
                check=True,
            )
            diar_segs = json.loads(diar_json.read_text(encoding="utf-8")).get("diarization", [])

        if diar_segs:
            diarize_df = pd.DataFrame(diar_segs)[["start", "end", "speaker"]]
            aligned = whisperx.diarize.assign_word_speakers(diarize_df, aligned, fill_nearest=True)

    segments = _words_to_speaker_segments(aligned)
    elapsed = round(time.perf_counter() - t0, 3)

    payload = {
        "language": detected_lang,
        "diarization": diar_segs,
        "segments": segments,
        "word_segments": aligned.get("word_segments", []),
        "elapsed_seconds": elapsed,
    }
    args.out_json.parent.mkdir(parents=True, exist_ok=True)
    args.out_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
