#!/usr/bin/env python3
"""Minimal GPT-6.3 Astra quickstart using the OpenAI Responses API.

Prints the model output plus exact token usage and estimated USD cost
(accounting for cached input tokens and the 272K long-context threshold).

Usage:
    pip install openai
    export OPENAI_API_KEY="sk-..."
    python3 examples/hello_astra.py "Review this SQL query for N+1 traps" --effort medium
"""

import argparse
import os
import sys

try:
    from openai import OpenAI
except ImportError:
    sys.exit("Install the official SDK first: pip install openai")


def estimate_cost_usd(input_tokens: int, cached_tokens: int, output_tokens: int) -> float:
    long_ctx = input_tokens > 272_000
    in_rate = 16.0 if long_ctx else 8.0
    cache_rate = 0.80 if long_ctx else 0.40
    out_rate = 60.0 if long_ctx else 40.0
    uncached = max(0, input_tokens - cached_tokens)
    return (uncached * in_rate + cached_tokens * cache_rate + output_tokens * out_rate) / 1_000_000


def main() -> None:
    parser = argparse.ArgumentParser(description="Call GPT-6.3 Astra via the Responses API")
    parser.add_argument("prompt", help="Prompt text to send")
    parser.add_argument(
        "--effort",
        default="medium",
        choices=["low", "medium", "high", "xhigh", "max"],
        help="Reasoning effort (default: medium — best score-to-cost ratio)",
    )
    args = parser.parse_args()

    if not os.getenv("OPENAI_API_KEY"):
        sys.exit("Error: OPENAI_API_KEY is not set.")

    client = OpenAI()
    response = client.responses.create(
        model="gpt-6.3-astra",
        reasoning={"effort": args.effort},
        input=args.prompt,
    )

    print(response.output_text)

    usage = getattr(response, "usage", None)
    if usage:
        in_tok = getattr(usage, "input_tokens", 0) or 0
        out_tok = getattr(usage, "output_tokens", 0) or 0
        details = getattr(usage, "input_tokens_details", None)
        cached = getattr(details, "cached_tokens", 0) or 0 if details else 0
        cost = estimate_cost_usd(in_tok, cached, out_tok)
        print(
            f"\n--- Usage: {in_tok:,} in ({cached:,} cached) · {out_tok:,} out · est. ${cost:.5f} ---",
            file=sys.stderr,
        )


if __name__ == "__main__":
    main()
