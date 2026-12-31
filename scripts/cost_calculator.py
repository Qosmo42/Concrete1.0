#!/usr/bin/env python3
"""Exact GPT-6.3 Astra token cost calculator (verified Dec 19, 2026).

Compares Standard, Prompt-Cached, Batch (50% off), and Fast (2x) costs,
and automatically flags the 272,000-token Long-Context pricing cliff.

Usage:
    python3 scripts/cost_calculator.py --input 100000 --cached 75000 --output 5000
    python3 scripts/cost_calculator.py --input 300000 --output 8000
"""

import argparse


def compute_cost(total_input: int, cached_input: int, output_tokens: int, mode: str) -> float:
    long_ctx = total_input > 272_000
    uncached = max(0, total_input - cached_input)

    if long_ctx:
        in_rate, cache_rate, out_rate = 16.0, 0.80, 60.0
    else:
        in_rate, cache_rate, out_rate = 8.0, 0.40, 40.0

    mult = {"standard": 1.0, "batch": 0.5, "fast": 2.0}[mode]
    return ((uncached * in_rate) + (cached_input * cache_rate) + (output_tokens * out_rate)) * mult / 1_000_000


def main() -> None:
    parser = argparse.ArgumentParser(description="GPT-6.3 Astra cost calculator")
    parser.add_argument("--input", type=int, required=True, help="Total input tokens (including cached)")
    parser.add_argument("--cached", type=int, default=0, help="Portion of input tokens served from prompt cache")
    parser.add_argument("--output", type=int, required=True, help="Output tokens (including reasoning tokens)")
    args = parser.parse_args()

    if args.cached > args.input:
        raise SystemExit("Error: --cached cannot exceed --input.")

    long_ctx = args.input > 272_000
    uncached_std = compute_cost(args.input, 0, args.output, "standard")
    cached_std = compute_cost(args.input, args.cached, args.output, "standard")
    batch_cost = compute_cost(args.input, args.cached, args.output, "batch")
    fast_cost = compute_cost(args.input, args.cached, args.output, "fast")

    print(f"GPT-6.3 Astra Cost Estimate ({args.input:,} input / {args.cached:,} cached / {args.output:,} output)")
    print(f"Context bracket: {'LONG CONTEXT (>272K — 2x input, 1.5x output!)' if long_ctx else 'Standard (<=272K)'}")
    print("-" * 64)
    print(f"Standard (no cache):      ${uncached_std:.5f}")
    print(f"Standard (with cache):    ${cached_std:.5f}   (saves {((uncached_std - cached_std) / uncached_std * 100) if uncached_std else 0:.1f}%)")
    print(f"Batch API (50% off):      ${batch_cost:.5f}   (saves {((uncached_std - batch_cost) / uncached_std * 100) if uncached_std else 0:.1f}%)")
    print(f"Fast Mode (2x Standard):  ${fast_cost:.5f}")


if __name__ == "__main__":
    main()
