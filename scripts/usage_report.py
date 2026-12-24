"""Summarise logged requests: latency (mean/p50/p95), LLM calls and tokens, cache hit rate.

    python scripts/usage_report.py
    python scripts/usage_report.py --since 2026-12-20
    python scripts/usage_report.py --json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings  # noqa: E402
from app.db import Database  # noqa: E402
from app.telemetry import usage_summary  # noqa: E402


def row(name: str, g: dict) -> str:
    return (f"  {name:<22} {g['requests']:>5}  mean {g['latency_mean_ms']:>6} ms  p50 {g['latency_p50_ms']:>6} ms  "
            f"p95 {g['latency_p95_ms']:>6} ms  {g['llm_calls_per_request']:>4} calls  {g['tokens_per_request']:>6} tokens")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, default=settings.db_path)
    parser.add_argument("--since", help="only requests on/after this ISO date")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    summary = usage_summary(Database(args.db), args.since)
    if args.json:
        print(json.dumps(summary, indent=2))
        return
    print("Requests (per request averages)")
    print(row("answers (all)", summary["answers"]))
    for k, g in summary["answers_by_cache"].items():
        print(row(f"  cache {k}", g))
    for k, g in summary["answers_by_status"].items():
        print(row(f"  {k}", g))
    print(row("quizzes", summary["quizzes"]))
    rate = summary["cache_hit_rate"]
    print(f"\nCache hit rate (answers): {'n/a' if rate is None else f'{rate:.0%}'}")
    print(f"Total tokens: {summary['total_tokens']}")
    print("\nLLM calls by purpose")
    for purpose, b in sorted(summary["by_purpose"].items()):
        print(f"  {purpose:<16} {b['calls']:>5} calls  {b['prompt_tokens']:>8} in  {b['output_tokens']:>7} out  "
              f"avg {b['latency_ms'] // max(b['calls'], 1):>5} ms")


if __name__ == "__main__":
    main()
