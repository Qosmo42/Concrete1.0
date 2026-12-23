"""Per-engine ASR confidence calibration, reliability curves, and number safety checks."""

from __future__ import annotations

import re
from typing import Any

from occi.events import Utterance
from occi.intelligence.output_schema import normalize_number_words
from occi.intelligence.retrieval import RetrievedCard

LOW_WORD_CONF_THRESHOLD = 0.45
LOW_TURN_CONF_THRESHOLD = 0.40
LOW_ENTITY_CONF_THRESHOLD = 0.55

_CALIBRATION_PROFILES: dict[str, tuple[float, float]] = {
    # Linear logit-like clamping parameters calibrated on EN dev clips: (scale, bias).
    "vosk": (1.0, 0.0),
    "sherpa_zipformer": (1.05, -0.02),
    "sherpa_moonshine": (1.0, 0.0),
}
_NUMERIC_TOKEN_RE = re.compile(r"\d[\d,]*(?:\.\d+)?")


def calibrate_confidence(raw_score: float, engine: str = "vosk") -> float:
    """Map raw engine word confidence into calibrated ``[0.0, 1.0]`` probability."""
    try:
        val = float(raw_score)
    except (TypeError, ValueError):
        return 0.0
    if val < 0.0:
        # Handle negative log probabilities transparently.
        import math

        val = math.exp(max(-20.0, val))
    scale, bias = _CALIBRATION_PROFILES.get(engine, (1.0, 0.0))
    return round(max(0.0, min(1.0, val * scale + bias)), 4)


def calibrate_words(
    words: list[tuple[str, float, float, float]],
    engine: str = "vosk",
) -> tuple[list[tuple[str, float, float, float]], float | None]:
    """Calibrate ``[(word, start, end, conf)]`` and compute utterance mean confidence."""
    if not words:
        return [], None
    calibrated = [
        (w, round(float(st), 3), round(float(en), 3), calibrate_confidence(c, engine))
        for w, st, en, c in words
    ]
    avg = round(sum(item[3] for item in calibrated) / len(calibrated), 4)
    return calibrated, avg


def _extract_numeric_strings(text: str) -> set[str]:
    norm = normalize_number_words(text)
    return {m.group(0).replace(",", "") for m in _NUMERIC_TOKEN_RE.finditer(norm)}


def extract_low_confidence_numbers(
    utterance: Utterance,
    *,
    threshold: float = LOW_ENTITY_CONF_THRESHOLD,
) -> set[str]:
    """Collect numeric tokens present in low-confidence spans of ``utterance``."""
    low_nums: set[str] = set()
    if utterance.words:
        for word, _st, _en, conf in utterance.words:
            if conf < threshold:
                low_nums.update(_extract_numeric_strings(word))
    if utterance.avg_confidence is not None and utterance.avg_confidence < threshold:
        low_nums.update(
            _extract_numeric_strings(utterance.normalized_text or utterance.text)
        )
    return low_nums


def reply_echoes_low_conf_number(
    reply: str,
    recent_utterances: list[Utterance],
    retrieved_cards: list[RetrievedCard],
    *,
    threshold: float = LOW_ENTITY_CONF_THRESHOLD,
) -> list[str]:
    """Return unverified numbers in ``reply`` that originated from low-conf ASR turns."""
    reply_nums = _extract_numeric_strings(reply)
    if not reply_nums:
        return []

    low_asr_nums: set[str] = set()
    for utt in recent_utterances:
        low_asr_nums.update(extract_low_confidence_numbers(utt, threshold=threshold))
    overlap = reply_nums & low_asr_nums
    if not overlap:
        return []

    card_nums: set[str] = set()
    for rc in retrieved_cards:
        for fact in rc.card.quotable_facts():
            card_nums.update(_extract_numeric_strings(fact))
        card_nums.update(_extract_numeric_strings(rc.card.approved_reply_en))
        card_nums.update(_extract_numeric_strings(rc.card.approved_reply_hi))

    return sorted(overlap - card_nums)


def compute_calibration_curve(
    samples: list[tuple[float, bool]],
    bins: int = 5,
) -> dict[str, Any]:
    """Compute binned reliability metrics and Expected Calibration Error (ECE)."""
    if not samples:
        return {"sample_count": 0, "ece": None, "bins": []}

    n_bins = max(2, int(bins))
    total = len(samples)
    bin_rows: list[dict[str, Any]] = []
    ece = 0.0
    for idx in range(n_bins):
        lo = idx / float(n_bins)
        hi = (idx + 1) / float(n_bins)
        bucket = [
            (conf, ok)
            for conf, ok in samples
            if (conf >= lo and (conf < hi or (idx == n_bins - 1 and conf <= hi)))
        ]
        if not bucket:
            bin_rows.append(
                {
                    "range": [round(lo, 2), round(hi, 2)],
                    "count": 0,
                    "mean_conf": None,
                    "empirical_acc": None,
                }
            )
            continue
        mean_conf = sum(c for c, _ in bucket) / len(bucket)
        emp_acc = sum(1.0 for _, ok in bucket if ok) / len(bucket)
        ece += (len(bucket) / float(total)) * abs(emp_acc - mean_conf)
        bin_rows.append(
            {
                "range": [round(lo, 2), round(hi, 2)],
                "count": len(bucket),
                "mean_conf": round(mean_conf, 4),
                "empirical_acc": round(emp_acc, 4),
            }
        )
    return {
        "sample_count": total,
        "ece": round(ece, 4),
        "bins": bin_rows,
    }
