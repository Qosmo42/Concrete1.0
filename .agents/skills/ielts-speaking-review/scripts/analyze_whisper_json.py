#!/usr/bin/env python3
"""Summarize faster-whisper word timing without claiming an IELTS score."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from pathlib import Path
from statistics import mean
from typing import Any, Iterable


PAUSE_THRESHOLDS = (0.5, 1.0, 2.0)
MARKERS = ("well", "so", "like", "actually", "basically", "i mean", "you know")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def merge_intervals(intervals: Iterable[tuple[float, float]]) -> list[tuple[float, float]]:
    merged: list[list[float]] = []
    for start, end in sorted(intervals):
        if end <= start:
            continue
        if not merged or start > merged[-1][1]:
            merged.append([start, end])
        else:
            merged[-1][1] = max(merged[-1][1], end)
    return [(start, end) for start, end in merged]


def marker_counts(text: str) -> dict[str, int]:
    lowered = " ".join(re.findall(r"[a-z']+", text.lower()))
    return {
        marker: len(re.findall(rf"(?<!\w){re.escape(marker)}(?!\w)", lowered))
        for marker in MARKERS
        if re.search(rf"(?<!\w){re.escape(marker)}(?!\w)", lowered)
    }


def finite_round(value: float | None, digits: int = 2) -> float | None:
    if value is None or not math.isfinite(value):
        return None
    return round(value, digits)


def summarize(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)

    segments = data.get("segments") or []
    words: list[dict[str, Any]] = []
    for segment in segments:
        words.extend(segment.get("words") or [])

    timed_words = [
        word
        for word in words
        if isinstance(word.get("start"), (int, float))
        and isinstance(word.get("end"), (int, float))
        and word["end"] >= word["start"]
    ]
    intervals = [(float(word["start"]), float(word["end"])) for word in timed_words]
    merged = merge_intervals(intervals)
    active_seconds = sum(end - start for start, end in merged)

    pauses = []
    for previous, current in zip(timed_words, timed_words[1:]):
        gap = float(current["start"]) - float(previous["end"])
        if gap >= PAUSE_THRESHOLDS[0]:
            pauses.append(
                {
                    "start": round(float(previous["end"]), 2),
                    "end": round(float(current["start"]), 2),
                    "seconds": round(gap, 2),
                    "before": str(previous.get("word", "")).strip(),
                    "after": str(current.get("word", "")).strip(),
                }
            )

    first_start = float(timed_words[0]["start"]) if timed_words else None
    last_end = float(timed_words[-1]["end"]) if timed_words else None
    speaking_span = (last_end - first_start) if first_start is not None and last_end is not None else None
    probabilities = [
        float(word["probability"])
        for word in timed_words
        if isinstance(word.get("probability"), (int, float))
    ]
    text = " ".join(str(segment.get("text", "")).strip() for segment in segments).strip()

    word_count = len(timed_words)

    return {
        "transcript_json": path.name,
        "transcript_json_sha256": sha256(path),
        "model": data.get("model"),
        "device": data.get("device"),
        "compute_type": data.get("compute_type"),
        "language_mode": data.get("language_mode"),
        "language": data.get("language"),
        "duration_seconds": finite_round(float(data["duration"])) if isinstance(data.get("duration"), (int, float)) else None,
        "duration_after_vad_seconds": finite_round(float(data["duration_after_vad"])) if isinstance(data.get("duration_after_vad"), (int, float)) else None,
        "segment_count": len(segments),
        "word_count": word_count,
        "first_word_start": finite_round(first_start),
        "last_word_end": finite_round(last_end),
        "speaking_span_seconds": finite_round(speaking_span),
        "active_word_timing_seconds": finite_round(active_seconds),
        "speech_rate_wpm": finite_round(word_count * 60 / speaking_span) if speaking_span else None,
        "articulation_proxy_wpm": finite_round(word_count * 60 / active_seconds) if active_seconds else None,
        "pause_convention": "inter-word gaps; thresholds are analysis conventions, not IELTS rules",
        "pause_counts": {
            f"at_least_{threshold:.1f}s": sum(1 for pause in pauses if pause["seconds"] >= threshold)
            for threshold in PAUSE_THRESHOLDS
        },
        "pause_seconds": {
            f"at_least_{threshold:.1f}s": finite_round(
                sum(pause["seconds"] for pause in pauses if pause["seconds"] >= threshold)
            )
            for threshold in PAUSE_THRESHOLDS
        },
        "longest_pauses": sorted(pauses, key=lambda item: item["seconds"], reverse=True)[:10],
        "mean_word_probability": finite_round(mean(probabilities)) if probabilities else None,
        "words_below_probability_0_70": sum(1 for value in probabilities if value < 0.70),
        "words_below_probability_0_50": sum(1 for value in probabilities if value < 0.50),
        "discourse_marker_counts": marker_counts(text),
        "limitations": [
            "Word probability is an ASR confidence proxy, not a pronunciation score.",
            "Inter-word gaps may include deliberate content planning or recording silence.",
            "Stress, rhythm, intonation, phoneme control, and listener effort require auditory or acoustic review.",
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", nargs="+", type=Path, help="faster-whisper *.transcript.json files")
    parser.add_argument("--output", type=Path, help="write the batch JSON report here")
    args = parser.parse_args()

    missing = [str(path) for path in args.inputs if not path.is_file()]
    if missing:
        parser.error("missing input(s): " + ", ".join(missing))

    report = {
        "schema_version": 1,
        "files": [summarize(path.resolve()) for path in args.inputs],
    }
    rendered = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as stream:
            stream.write(rendered)
        print(args.output.resolve())
    else:
        print(rendered, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
