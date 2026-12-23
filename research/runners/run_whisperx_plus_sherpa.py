"""Thin runner composing upstream whisperX (ASR + alignment + assign_word_speakers) with sherpa-onnx diarization."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import pandas as pd
import torch
import whisperx
import whisperx.diarize

ROOT = Path(__file__).resolve().parents[2]
SHERPA_PY = ROOT / "research" / "candidates" / "sherpa-onnx" / ".venv" / "Scripts" / "python.exe"
SHERPA_SCRIPT = ROOT / "research" / "runners" / "run_sherpa_onnx.py"


def words_to_speaker_segments(aligned_result: dict) -> list[dict]:
    """Group whisperX assign_word_speakers word outputs into contiguous speaker turns."""
    out: list[dict] = []
    for seg in aligned_result.get("segments", []):
        words = seg.get("words") or []
        if not words:
            txt = str(seg.get("text", "")).strip()
            if txt:
                out.append(
                    {
                        "start": round(float(seg.get("start", 0.0)), 3),
                        "end": round(float(seg.get("end", 0.0)), 3),
                        "speaker": str(seg.get("speaker") or "SPEAKER_00"),
                        "text": txt,
                    }
                )
            continue

        cur_spk: str | None = None
        cur_words: list[str] = []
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
            if cur_spk is None:
                cur_spk = spk
                cur_words = [token]
                cur_start = w_s
                cur_end = w_e
            elif spk == cur_spk:
                cur_words.append(token)
                cur_end = max(cur_end or w_e, w_e)
            else:
                out.append(
                    {
                        "start": round(cur_start or 0.0, 3),
                        "end": round(cur_end or 0.0, 3),
                        "speaker": cur_spk,
                        "text": " ".join(cur_words),
                    }
                )
                cur_spk = spk
                cur_words = [token]
                cur_start = w_s
                cur_end = w_e

        if cur_words and cur_spk is not None:
            out.append(
                {
                    "start": round(cur_start or 0.0, 3),
                    "end": round(cur_end or 0.0, 3),
                    "speaker": cur_spk,
                    "text": " ".join(cur_words),
                }
            )
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--wav", type=Path, required=True)
    parser.add_argument("--model-dir", type=str, required=True)
    parser.add_argument("--out-json", type=Path, required=True)
    parser.add_argument("--language", type=str, default=None)
    parser.add_argument("--vad-onset", type=float, default=None)
    parser.add_argument("--threads", type=int, default=6)
    args = parser.parse_args()

    torch.set_num_threads(args.threads)
    t0 = time.perf_counter()

    # 1. Upstream whisperX ASR + alignment
    audio = whisperx.load_audio(str(args.wav))
    load_kwargs = dict(
        device="cpu",
        compute_type="int8",
        vad_method="silero",
        language=args.language,
        threads=args.threads,
        local_files_only=True,
    )
    if args.vad_onset is not None:
        load_kwargs["vad_options"] = {"vad_onset": args.vad_onset}
    model = whisperx.load_model(
        args.model_dir,
        **load_kwargs,
    )
    asr_res = model.transcribe(audio, batch_size=4, language=args.language)
    detected_lang = asr_res.get("language") or args.language or "en"

    align_model, align_meta = whisperx.load_align_model(language_code=detected_lang, device="cpu")
    aligned = whisperx.align(
        asr_res["segments"],
        align_model,
        align_meta,
        audio,
        device="cpu",
        return_char_alignments=False,
    )

    # 2. Upstream sherpa-onnx OfflineSpeakerDiarization
    with tempfile.TemporaryDirectory(prefix="wx_sherpa_") as tmp:
        diar_json = Path(tmp) / "diar.json"
        env = os.environ.copy()
        subprocess.run(
            [str(SHERPA_PY), str(SHERPA_SCRIPT), "--wav", str(args.wav), "--out-json", str(diar_json), "--diarize-only", "--threads", str(args.threads)],
            check=True,
            env=env,
        )
        diar_data = json.loads(diar_json.read_text(encoding="utf-8"))
        diar_segs = diar_data["diarization"]

    # 3. Upstream whisperx.diarize.assign_word_speakers
    if diar_segs:
        diarize_df = pd.DataFrame(diar_segs)[["start", "end", "speaker"]]
        final_res = whisperx.diarize.assign_word_speakers(diarize_df, aligned, fill_nearest=True)
    else:
        final_res = aligned

    speaker_segments = words_to_speaker_segments(final_res)
    elapsed = round(time.perf_counter() - t0, 3)

    payload = {
        "language": detected_lang,
        "diarization": diar_segs,
        "segments": speaker_segments,
        "elapsed_seconds": elapsed,
    }
    args.out_json.parent.mkdir(parents=True, exist_ok=True)
    args.out_json.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
