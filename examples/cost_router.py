#!/usr/bin/env python3
"""Hybrid cost router: use $0 models for routine work, escalate hard tasks to GPT-6.3 Astra.

Routing policy:
  - Routine / short tasks -> OpenRouter $0 tier ("openrouter/free") if OPENROUTER_API_KEY is set,
    otherwise OpenAI "gpt-6-luna" (eligible for OpenAI's complimentary daily data-sharing quota).
  - Hard / complex / explicit --hard tasks -> "gpt-6.3-astra" at medium reasoning effort.

Usage:
    export OPENAI_API_KEY="sk-..."
    export OPENROUTER_API_KEY="sk-or-..."   # optional, enables $0 OpenRouter tier
    python3 examples/cost_router.py "Summarize this git diff in 3 bullets"
    python3 examples/cost_router.py --hard "Find the race condition in this async worker pool"
"""

import argparse
import os
import sys

try:
    from openai import OpenAI
except ImportError:
    sys.exit("Install the official SDK first: pip install openai")

HARD_KEYWORDS = (
    "race condition",
    "deadlock",
    "security audit",
    "migrate",
    "architecture",
    "proof",
    "memory leak",
    "shader",
    "refactor",
)


def needs_astra(prompt: str, force_hard: bool) -> bool:
    if force_hard or len(prompt) > 2500:
        return True
    lower = prompt.lower()
    return any(k in lower for k in HARD_KEYWORDS)


def main() -> None:
    parser = argparse.ArgumentParser(description="Hybrid $0 + GPT-6.3 Astra cost router")
    parser.add_argument("prompt", help="Task prompt")
    parser.add_argument("--hard", action="store_true", help="Force escalation to gpt-6.3-astra")
    args = parser.parse_args()

    if needs_astra(args.prompt, args.hard):
        if not os.getenv("OPENAI_API_KEY"):
            sys.exit("Escalated to gpt-6.3-astra, but OPENAI_API_KEY is not set.")
        print("[router] -> gpt-6.3-astra (medium effort)", file=sys.stderr)
        client = OpenAI()
        resp = client.responses.create(
            model="gpt-6.3-astra",
            reasoning={"effort": "medium"},
            input=args.prompt,
        )
        print(resp.output_text)
        return

    or_key = os.getenv("OPENROUTER_API_KEY")
    if or_key:
        print("[router] -> openrouter/free ($0)", file=sys.stderr)
        client = OpenAI(base_url="https://openrouter.ai/api/v1", api_key=or_key)
        chat = client.chat.completions.create(
            model="openrouter/free",
            messages=[{"role": "user", "content": args.prompt}],
        )
        print(chat.choices[0].message.content)
        return

    if not os.getenv("OPENAI_API_KEY"):
        sys.exit("Set OPENROUTER_API_KEY (for $0 routing) or OPENAI_API_KEY.")

    print("[router] -> gpt-6-luna (low-cost / complimentary-eligible tier)", file=sys.stderr)
    client = OpenAI()
    resp = client.responses.create(model="gpt-6-luna", input=args.prompt)
    print(resp.output_text)


if __name__ == "__main__":
    main()
