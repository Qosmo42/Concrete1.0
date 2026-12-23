"""Offline ASR evaluation metrics: WER/CER bootstrap CIs, entity accuracy, latency, and errors.

Dev-only metrics library used by ``tools/asr_eval.py``. Extracts domain terms
dynamically from ``packs/`` rather than from held-out or test sentences.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

import jiwer
import numpy as np
import yaml

from occi.intelligence.output_schema import normalize_number_words

APP_DIR = Path(__file__).resolve().parent.parent

_WORD_TRANSFORM = jiwer.Compose(
    [
        jiwer.ToLowerCase(),
        jiwer.RemovePunctuation(),
        jiwer.RemoveMultipleSpaces(),
        jiwer.Strip(),
        jiwer.ReduceToListOfListOfWords(),
    ]
)

_CHAR_TRANSFORM = jiwer.Compose(
    [
        jiwer.ToLowerCase(),
        jiwer.RemovePunctuation(),
        jiwer.RemoveMultipleSpaces(),
        jiwer.Strip(),
        jiwer.ReduceToListOfListOfChars(),
    ]
)

_STATIC_DOMAIN_TERMS: tuple[str, ...] = (
    "annual fee",
    "joining fee",
    "late fee",
    "hidden charge",
    "hidden charges",
    "reward points",
    "rewards card",
    "cashback card",
    "credit card",
    "debit card",
    "credit limit",
    "platinum plan",
    "video kyc",
    "lounge access",
    "balance transfer",
    "fee waiver",
    "waiver threshold",
    "gst",
    "emi",
    "kyc",
    "pan",
    "aadhaar",
    "cashback",
    "discount",
    "refund",
    "invoice",
    "billing",
    "warranty",
    "replacement",
    "escalation",
    "courier",
    "tracking",
    "delivery",
    "login",
    "password",
    "otp",
    "ticket",
    "सालाना शुल्क",
    "शुरुआती शुल्क",
    "संदर्भ संख्या",
    "कूरियर",
    "डिलीवरी",
    "वापसी",
    "रसीद",
    "खाता",
    "पासवर्ड",
    "पिन",
    "ऑर्डर",
    "आवेदन",
    "मंजूरी",
)

_ENGLISH_NUMBER_WORDS: dict[str, str] = {
    "zero": "0",
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "eight": "8",
    "nine": "9",
    "ten": "10",
    "eleven": "11",
    "twelve": "12",
    "thirteen": "13",
    "fourteen": "14",
    "fifteen": "15",
    "sixteen": "16",
    "seventeen": "17",
    "eighteen": "18",
    "nineteen": "19",
    "twenty": "20",
    "thirty": "30",
    "forty": "40",
    "fifty": "50",
    "sixty": "60",
    "seventy": "70",
    "eighty": "80",
    "ninety": "90",
    "hundred": "100",
    "thousand": "1000",
    "lakh": "100000",
    "crore": "10000000",
}

_DEVANAGARI_NUMBER_WORDS: dict[str, str] = {
    "शून्य": "0",
    "एक": "1",
    "दो": "2",
    "तीन": "3",
    "चार": "4",
    "पाँच": "5",
    "पांच": "5",
    "छह": "6",
    "सात": "7",
    "आठ": "8",
    "नौ": "9",
    "दस": "10",
    "बीस": "20",
    "तीस": "30",
    "पचास": "50",
    "सौ": "100",
    "हजार": "1000",
    "हज़ार": "1000",
    "लाख": "100000",
}

_DIGIT_RE = re.compile(r"\b\d+(?:\.\d+)?\b")
_RUPEE_RE = re.compile(
    r"(?:₹\s*\d[\d,]*|\b(?:rs\.?|inr)\s*\d[\d,]*|"
    r"\b(?:[a-z\u0900-\u097f]+|\d+(?:\.\d+)?)\s+(?:rupees|rupee|rupaye|रुपये)\b)",
    re.IGNORECASE,
)
_PERCENT_RE = re.compile(
    r"(?:\b(?:\d+(?:\.\d+)?|[a-z]+)\s*%|\b(?:\d+(?:\.\d+)?|[a-z\u0900-\u097f]+)\s+(?:percent|pratishat|प्रतिशत)\b)",
    re.IGNORECASE,
)
_DURATION_RE = re.compile(
    r"\b(?:(?:\d+(?:\.\d+)?|first|last|ek|do|teen|char|paanch|saat|aath|nau|das|"
    r"एक|दो|तीन|चार|पाँच|पांच|सात|पिछले|हर)\s+"
    r"(?:year|years|day|days|month|months|week|weeks|hour|hours|minute|minutes|"
    r"saal|din|mahine|mahina|hafte|ghante|साल|वर्ष|दिन|महीने|महीना|हफ्ते|हफ्ता|घंटे|मिनट)|"
    r"monthly|yearly|सालाना)\b",
    re.IGNORECASE,
)


def load_pack_entity_vocab(packs_dir: Path | None = None) -> tuple[set[str], set[str]]:
    """Collect product/card names and domain business terms from ``packs/*/``."""
    base = packs_dir if packs_dir is not None else (APP_DIR / "packs")
    product_names: set[str] = {
        "hdfc",
        "sbi",
        "icici",
        "axis",
        "एचडीएफसी",
        "rewards card",
        "cashback card",
        "platinum plan",
        "credit card",
        "debit card",
    }
    business_terms: set[str] = {t.lower() for t in _STATIC_DOMAIN_TERMS}

    if base.is_dir():
        for pack_yaml in sorted(base.glob("*/pack.yaml")):
            try:
                raw = yaml.safe_load(pack_yaml.read_text(encoding="utf-8")) or {}
            except (OSError, yaml.YAMLError):
                continue
            entities = raw.get("entities") or {}
            for item in entities.get("products", []) or []:
                val = str(item).strip().lower()
                if len(val) >= 2:
                    product_names.add(val)
            for item in entities.get("competitors", []) or []:
                val = str(item).strip().lower()
                if len(val) >= 2:
                    product_names.add(val)
            for rule in raw.get("rules", []) or []:
                for kw in rule.get("keywords", []) or []:
                    val = str(kw).strip().lower()
                    if len(val) >= 3 and " " in val:
                        business_terms.add(val)
    return product_names, business_terms


def compute_word_edits(ref_text: str, hyp_text: str) -> tuple[int, int]:
    """Return ``(edits, ref_word_count)`` for micro-averaged corpus WER."""
    ref_words = _WORD_TRANSFORM(ref_text)[0]
    hyp_words = _WORD_TRANSFORM(hyp_text)[0]
    if not ref_words:
        return len(hyp_words), 0
    if not hyp_words:
        return len(ref_words), len(ref_words)
    out = jiwer.process_words(
        ref_text,
        hyp_text,
        reference_transform=_WORD_TRANSFORM,
        hypothesis_transform=_WORD_TRANSFORM,
    )
    edits = int(out.substitutions + out.deletions + out.insertions)
    ref_len = int(out.hits + out.substitutions + out.deletions)
    return edits, max(1, ref_len)


def compute_char_edits(ref_text: str, hyp_text: str) -> tuple[int, int]:
    """Return ``(edits, ref_char_count)`` for micro-averaged corpus CER."""
    ref_chars = _CHAR_TRANSFORM(ref_text)[0]
    hyp_chars = _CHAR_TRANSFORM(hyp_text)[0]
    if not ref_chars:
        return len(hyp_chars), 0
    if not hyp_chars:
        return len(ref_chars), len(ref_chars)
    out = jiwer.process_characters(
        ref_text,
        hyp_text,
        reference_transform=_CHAR_TRANSFORM,
        hypothesis_transform=_CHAR_TRANSFORM,
    )
    edits = int(out.substitutions + out.deletions + out.insertions)
    ref_len = int(out.hits + out.substitutions + out.deletions)
    return edits, max(1, ref_len)


def collect_alignment_errors(
    ref_text: str,
    hyp_text: str,
    counter: Counter[str],
) -> None:
    """Record word-level SUB/DEL/INS errors (call ONLY on ``dev`` split!)."""
    ref_tokens = _WORD_TRANSFORM(ref_text)[0]
    hyp_tokens = _WORD_TRANSFORM(hyp_text)[0]
    if not ref_tokens:
        return
    if not hyp_tokens:
        for rw in ref_tokens:
            counter[f"DEL: '{rw}'"] += 1
        return
    out = jiwer.process_words(
        ref_text,
        hyp_text,
        reference_transform=_WORD_TRANSFORM,
        hypothesis_transform=_WORD_TRANSFORM,
    )
    for chunk in out.alignments[0]:
        if chunk.type == "substitute":
            r_slice = " ".join(
                out.references[0][chunk.ref_start_idx : chunk.ref_end_idx]
            )
            h_slice = " ".join(
                out.hypotheses[0][chunk.hyp_start_idx : chunk.hyp_end_idx]
            )
            counter[f"SUB: '{r_slice}' -> '{h_slice}'"] += 1
        elif chunk.type == "delete":
            for rw in out.references[0][chunk.ref_start_idx : chunk.ref_end_idx]:
                counter[f"DEL: '{rw}'"] += 1
        elif chunk.type == "insert":
            for hw in out.hypotheses[0][chunk.hyp_start_idx : chunk.hyp_end_idx]:
                counter[f"INS: '{hw}'"] += 1


def bootstrap_ratio_ci(
    numerators: list[int],
    denominators: list[int],
    n_resamples: int = 1000,
    seed: int = 42,
) -> dict[str, float | None]:
    """Compute point estimate and 95% bootstrap confidence interval for ``sum(num)/sum(den)``."""
    total_den = sum(denominators)
    if not numerators or total_den <= 0:
        return {"point": None, "ci95_low": None, "ci95_high": None}

    num_arr = np.asarray(numerators, dtype=np.float64)
    den_arr = np.asarray(denominators, dtype=np.float64)
    point = float(num_arr.sum() / den_arr.sum())
    n = len(numerators)
    if n == 1:
        val = round(point, 4)
        return {"point": val, "ci95_low": val, "ci95_high": val}

    rng = np.random.default_rng(seed)
    idx = rng.integers(0, n, size=(n_resamples, n))
    boot_num = num_arr[idx].sum(axis=1)
    boot_den = den_arr[idx].sum(axis=1)
    valid = boot_den > 0
    if not np.any(valid):
        val = round(point, 4)
        return {"point": val, "ci95_low": val, "ci95_high": val}
    samples = boot_num[valid] / boot_den[valid]
    low, high = np.percentile(samples, [2.5, 97.5])
    return {
        "point": round(point, 4),
        "ci95_low": round(float(low), 4),
        "ci95_high": round(float(high), 4),
    }


_UNIT_WORD_TO_CHAR: dict[str, str] = {
    "zero": "0",
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "eight": "8",
    "nine": "9",
}


def _preserve_spaced_unit_digits(text: str) -> str:
    """Convert consecutive single-digit spoken runs like ``seven four two nine`` to separate digits."""
    tokens = text.split()
    out: list[str] = []
    i = 0
    while i < len(tokens):
        if tokens[i] in _UNIT_WORD_TO_CHAR:
            j = i
            while j < len(tokens) and tokens[j] in _UNIT_WORD_TO_CHAR:
                j += 1
            if (j - i) >= 2:
                out.append("".join(_UNIT_WORD_TO_CHAR[tokens[k]] for k in range(i, j)))
            else:
                out.append(tokens[i])
            i = j
        else:
            out.append(tokens[i])
            i += 1
    return " ".join(out)


def extract_entities(
    text: str,
    product_names: set[str],
    business_terms: set[str],
) -> dict[str, Counter[str]]:
    """Extract normalized multi-set entities across OCCI's 6 target categories."""
    lowered = re.sub(r"\s+", " ", re.sub(r"[,?!:;\"'()]+", " ", text.lower())).strip()
    digit_preserved = _preserve_spaced_unit_digits(lowered)
    norm_nums_text = normalize_number_words(digit_preserved)

    numbers: Counter[str] = Counter(_DIGIT_RE.findall(norm_nums_text))

    rupee_amounts: Counter[str] = Counter(
        m.strip() for m in _RUPEE_RE.findall(norm_nums_text) if m.strip()
    )
    percentages: Counter[str] = Counter(
        m.strip() for m in _PERCENT_RE.findall(norm_nums_text) if m.strip()
    )
    durations: Counter[str] = Counter(
        m.strip() for m in _DURATION_RE.findall(norm_nums_text) if m.strip()
    )

    products: Counter[str] = Counter()
    for term in product_names:
        count = len(
            re.findall(
                rf"(?<![\w\u0900-\u097F]){re.escape(term)}(?![\w\u0900-\u097F])",
                lowered,
            )
        )
        if count > 0:
            products[term] += count

    biz: Counter[str] = Counter()
    for term in business_terms:
        count = len(
            re.findall(
                rf"(?<![\w\u0900-\u097F]){re.escape(term)}(?![\w\u0900-\u097F])",
                lowered,
            )
        )
        if count > 0:
            biz[term] += count

    return {
        "numbers": numbers,
        "rupee_amounts": rupee_amounts,
        "percentages": percentages,
        "durations": durations,
        "product_card_names": products,
        "business_terms": biz,
    }


def score_clip_entities(
    ref_text: str,
    hyp_text: str,
    product_names: set[str],
    business_terms: set[str],
) -> dict[str, tuple[int, int, int]]:
    """Return ``category -> (tp, fp, fn)`` entity match counts for one clip."""
    ref_ents = extract_entities(ref_text, product_names, business_terms)
    hyp_ents = extract_entities(hyp_text, product_names, business_terms)
    per_cat: dict[str, tuple[int, int, int]] = {}
    for cat in ref_ents:
        r_map = ref_ents[cat]
        h_map = hyp_ents[cat]
        tp = sum(min(r_map[k], h_map.get(k, 0)) for k in r_map)
        total_ref = sum(r_map.values())
        total_hyp = sum(h_map.values())
        fp = max(0, total_hyp - tp)
        fn = max(0, total_ref - tp)
        per_cat[cat] = (tp, fp, fn)
    return per_cat


def summarize_entity_metrics(
    clip_entity_scores: list[dict[str, tuple[int, int, int]]],
    n_resamples: int = 1000,
) -> dict[str, Any]:
    """Compute micro P/R/F1, per-category breakdown, and 95% bootstrap CIs."""
    if not clip_entity_scores:
        return {
            "precision": None,
            "recall": None,
            "f1": None,
            "precision_ci95": {"point": None, "ci95_low": None, "ci95_high": None},
            "recall_ci95": {"point": None, "ci95_low": None, "ci95_high": None},
            "by_category": {},
        }

    tp_per_clip: list[int] = []
    hyp_per_clip: list[int] = []
    ref_per_clip: list[int] = []
    cat_totals: dict[str, list[int]] = {}

    for scores in clip_entity_scores:
        c_tp = c_fp = c_fn = 0
        for cat, (tp, fp, fn) in scores.items():
            c_tp += tp
            c_fp += fp
            c_fn += fn
            bucket = cat_totals.setdefault(cat, [0, 0, 0])
            bucket[0] += tp
            bucket[1] += fp
            bucket[2] += fn
        tp_per_clip.append(c_tp)
        hyp_per_clip.append(c_tp + c_fp)
        ref_per_clip.append(c_tp + c_fn)

    p_ci = bootstrap_ratio_ci(tp_per_clip, hyp_per_clip, n_resamples=n_resamples)
    r_ci = bootstrap_ratio_ci(tp_per_clip, ref_per_clip, n_resamples=n_resamples)
    p_val = p_ci["point"] or 0.0
    r_val = r_ci["point"] or 0.0
    f1 = round((2 * p_val * r_val / (p_val + r_val)) if (p_val + r_val) > 0 else 0.0, 4)

    by_category: dict[str, Any] = {}
    for cat, (tp, fp, fn) in sorted(cat_totals.items()):
        prec = round(tp / (tp + fp), 4) if (tp + fp) > 0 else None
        rec = round(tp / (tp + fn), 4) if (tp + fn) > 0 else None
        cat_f1 = (
            round(2 * prec * rec / (prec + rec), 4)
            if prec is not None and rec is not None and (prec + rec) > 0
            else (0.0 if (tp + fp + fn) > 0 else None)
        )
        by_category[cat] = {
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": prec,
            "recall": rec,
            "f1": cat_f1,
        }

    return {
        "precision": p_ci["point"],
        "recall": r_ci["point"],
        "f1": f1,
        "tp": sum(tp_per_clip),
        "fp": sum(hyp_per_clip) - sum(tp_per_clip),
        "fn": sum(ref_per_clip) - sum(tp_per_clip),
        "precision_ci95": p_ci,
        "recall_ci95": r_ci,
        "by_category": by_category,
    }


def compute_latency_summary(values_ms: list[float]) -> dict[str, float | int | None]:
    """Compute count, p50_ms, and p95_ms safely for latency arrays."""
    if not values_ms:
        return {"count": 0, "p50_ms": None, "p95_ms": None}
    arr = np.asarray(values_ms, dtype=np.float64)
    return {
        "count": int(arr.size),
        "p50_ms": round(float(np.percentile(arr, 50)), 2),
        "p95_ms": round(float(np.percentile(arr, 95)), 2),
    }


def discover_eval_clips(
    eval_dir: Path,
    split: str = "all",
) -> list[dict[str, Any]]:
    """Discover recorded ``.wav`` clips across english, hindi, hinglish, call_other, and noisy."""
    datasets = (
        ("english", eval_dir / "english", "english"),
        ("hindi", eval_dir / "hindi", "hindi_hinglish"),
        ("hinglish", eval_dir / "hinglish", "hindi_hinglish"),
        ("call_other/english", eval_dir / "call_other" / "english", "english"),
        ("call_other/hindi", eval_dir / "call_other" / "hindi", "hindi_hinglish"),
        ("call_other/hinglish", eval_dir / "call_other" / "hinglish", "hindi_hinglish"),
        ("noisy", eval_dir / "noisy", "english"),
    )
    items: list[dict[str, Any]] = []
    for dataset_name, folder, default_lang in datasets:
        if not folder.is_dir():
            continue
        for wav_path in sorted(folder.rglob("*.wav")):
            clip_id = wav_path.stem
            txt_path = wav_path.with_suffix(".txt")
            if not txt_path.is_file():
                txt_path = folder / f"{clip_id}.txt"
            if not txt_path.is_file():
                continue

            json_path = wav_path.with_suffix(".json")
            meta: dict[str, Any] = {}
            if json_path.is_file():
                try:
                    meta = json.loads(json_path.read_text(encoding="utf-8"))
                except (OSError, json.JSONDecodeError):
                    meta = {}

            clip_split = str(
                meta.get(
                    "split",
                    (
                        "heldout"
                        if any(h in clip_id for h in ("clip_08", "clip_09", "clip_10"))
                        else "dev"
                    ),
                )
            )
            if split != "all" and clip_split != split:
                continue

            items.append(
                {
                    "dataset": dataset_name,
                    "asr_language": default_lang,
                    "split": clip_split,
                    "clip_id": clip_id,
                    "wav_path": wav_path,
                    "txt_path": txt_path,
                    "metadata": meta,
                }
            )
    return items


def count_false_hotword_insertions(
    ref_text: str,
    hyp_text: str,
    hotword_phrases: list[str],
) -> tuple[int, list[str]]:
    """Count distinct boosted hotword phrases present in ``hyp`` but absent in ``ref``."""
    ref_low = f" {ref_text.lower()} "
    hyp_low = f" {hyp_text.lower()} "
    spurious: list[str] = []
    seen: set[str] = set()
    for raw in hotword_phrases:
        phrase = raw.strip().lower()
        if not phrase or phrase in seen:
            continue
        seen.add(phrase)
        pattern = rf"(?<![a-z0-9_]){re.escape(phrase)}(?![a-z0-9_])"
        in_hyp = re.search(pattern, hyp_low) is not None
        in_ref = re.search(pattern, ref_low) is not None
        if in_hyp and not in_ref:
            spurious.append(phrase)
    return len(spurious), spurious
