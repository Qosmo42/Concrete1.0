"""Summarize benchmark JSONL files into one CSV on stdout."""

import csv
import json
import re
import statistics
import sys
from pathlib import Path


def lookup_matches(reply, expected):
    """Count station and count values separately from exact formatting."""
    station, number = expected.split()
    stations = re.findall(r"\b(?:east|west|north|south)\b", reply.lower())
    values = re.findall(r"\d+", re.sub(r"(?i)\brow\s+\d+", "", reply))
    return stations == [station] and values == [number]


writer = csv.writer(sys.stdout, lineterminator="\n")
writer.writerow(
    [
        "run",
        "prose_wall_tps",
        "prose_decode_tps",
        "prose_chars_per_s",
        "prose_ttft_s",
        "code_wall_tps",
        "pair_wall_tps",
        "ledger_input_tokens",
        "ledger_ttft_s",
        "ledger_correct",
        "math_correct",
        "mean_tokens_per_step",
        "mmlu_pro",
        "gsm8k",
        "cold_lookup_s",
        "warm_lookup_median_s",
        "lookup_exact_format",
        "lookup_values_correct",
        "prefix_hit_tokens",
        "prefix_query_tokens",
    ]
)
for path in sorted(Path("runs").glob("*.jsonl")):
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    if path.stem.endswith("-score"):

        def result(task, rows=rows):
            cases = [r for r in rows if r["task"] == task]
            return f"{sum(r['correct'] for r in cases)}/{len(cases)}"

        writer.writerow(
            [path.stem] + [""] * 11 + [result("mmlu"), result("gsm8k")] + [""] * 6
        )
        continue
    by_id = {r["case"]: r for r in rows}
    if "prefix" in by_id:
        counts = by_id["prefix"]
        writer.writerow(
            [path.stem]
            + [""] * 13
            + [
                round(by_id["lookup0"]["ttft"], 3),
                round(
                    statistics.median(by_id[f"lookup{i}"]["ttft"] for i in range(1, 5)),
                    3,
                ),
                sum(by_id[f"check{i}"]["correct"] for i in range(5)),
                sum(
                    lookup_matches(
                        by_id[f"lookup{i}"]["answer"], by_id[f"check{i}"]["expected"]
                    )
                    for i in range(5)
                ),
                counts.get("vllm:prefix_cache_hits_total", ""),
                counts.get("vllm:prefix_cache_queries_total", ""),
            ]
        )
        continue
    if "code" not in by_id:
        continue
    solo = [by_id[f"solo{i}"] for i in range(3)]
    ledger = by_id.get("ledger", {})
    text = ledger.get("answer", "").lower()
    spec = by_id.get("spec", {})
    steps = spec.get("vllm:spec_decode_num_drafts_total", 0)
    accepted = spec.get("vllm:spec_decode_num_accepted_tokens_total", 0)
    writer.writerow(
        [
            path.stem,
            *(
                round(statistics.median(row[key] for row in solo), 3)
                for key in ["wall", "decode", "chars", "ttft"]
            ),
            round(by_id["code"]["wall"], 3),
            round(by_id["pair_total"]["wall"], 3) if "pair_total" in by_id else "",
            ledger.get("input", ""),
            round(ledger["ttft"], 3) if ledger else "",
            "south" in text and "784" in text if ledger else "",
            "315" in by_id["math"]["answer"] if "math" in by_id else "",
            round(1 + accepted / steps, 3) if steps else "",
            *([""] * 8),
        ]
    )
