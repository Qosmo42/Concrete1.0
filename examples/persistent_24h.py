#!/usr/bin/env python3
"""Run GPT-6.3 Astra in 24-hour Persistent Reasoning mode (Responses API beta).

Requirements from OpenAI's official Persistent Reasoning docs:
  1. background=True (long-running async execution)
  2. tools=[{"type": "clock"}] (hosted clock tool)
  3. reasoning={"experimental": {"persistent": {"deadline": "24h"}}}
  4. Omit fixed reasoning.effort

Usage:
    export OPENAI_API_KEY="sk-..."
    python3 examples/persistent_24h.py "Design and verify a zero-downtime Postgres migration plan"
"""

import argparse
import os
import sys
import time

try:
    from openai import OpenAI
except ImportError:
    sys.exit("Install the official SDK first: pip install openai")


def main() -> None:
    parser = argparse.ArgumentParser(description="Start a GPT-6.3 Astra 24h persistent reasoning job")
    parser.add_argument("goal", help="Verifiable goal prompt for Astra")
    parser.add_argument("--poll", action="store_true", help="Poll until completion instead of exiting after submit")
    parser.add_argument("--interval", type=int, default=30, help="Polling interval in seconds (default: 30)")
    args = parser.parse_args()

    if not os.getenv("OPENAI_API_KEY"):
        sys.exit("Error: OPENAI_API_KEY is not set.")

    client = OpenAI()
    response = client.responses.create(
        model="gpt-6.3-astra",
        background=True,
        input=args.goal,
        tools=[{"type": "clock"}],
        reasoning={"experimental": {"persistent": {"deadline": "24h"}}},
    )

    print(f"Submitted persistent job: id={response.id} status={response.status}")
    if not args.poll:
        print(f"Retrieve later with: client.responses.retrieve('{response.id}')")
        return

    while response.status in {"queued", "in_progress"}:
        time.sleep(args.interval)
        response = client.responses.retrieve(response.id)
        print(f"[{time.strftime('%H:%M:%S')}] status={response.status}", file=sys.stderr)

    print(f"\nFinal status: {response.status}")
    if getattr(response, "output_text", None):
        print(response.output_text)


if __name__ == "__main__":
    main()
