#!/usr/bin/env python3
"""Live-Meko version of the 30-fact experiment.

Quota-frugal by design: exactly 30 memory_add (agent-a) + 30
context_search (agent-b) = 30 context searches against the free-tier
lifetime allowance of 1,000. Baseline (private memory) is the local
mock run, which spends no quota.

Reads MEKO_API_KEY / MEKO_DATAPACK_ID from the environment, or from
~/.meko/contextcon.env if present. The key is never printed.
Writes results_live.json with real numbers.
"""
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

from app import MekoStore, MockStore, Assistant
from experiment import FACTS, run as mock_run


def load_env():
    env_file = Path.home() / ".meko" / "contextcon.env"
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            line = line.strip()
            if line and "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


def main():
    load_env()
    key = os.environ.get("MEKO_API_KEY")
    datapack = os.environ.get("MEKO_DATAPACK_ID")
    if not key or not datapack:
        raise SystemExit("BLOCKED: MEKO_API_KEY/MEKO_DATAPACK_ID not set")

    baseline = mock_run(shared=False)  # private memory, no quota

    store = MekoStore(key, datapack)
    started = time.time()
    for fact, _ in FACTS:
        store.add(fact, "agent-a")
    add_seconds = time.time() - started
    time.sleep(8)  # indexing delay observed in smoke test

    details = []
    resolved = 0
    top1_correct = 0
    search_started = time.time()
    for fact, question in FACTS:
        hits = store.search(question, "agent-b", limit=5)
        texts = [h["text"] for h in hits]
        found = any(fact.lower() in t.lower() or t.lower() in fact.lower()
                    for t in texts)
        top1 = bool(texts) and (fact.lower() in texts[0].lower()
                                or texts[0].lower() in fact.lower())
        resolved += found
        top1_correct += top1
        details.append({"question": question, "expected_fact": fact,
                        "found_in_top5": found, "top1_correct": top1,
                        "hits": [{"text": h["text"], "agent_id": h["agent_id"],
                                  "score": h["score"]} for h in hits]})
    search_seconds = time.time() - search_started

    report = {
        "data": "REAL live Meko Cloud results (not simulation)",
        "ran_at_utc": datetime.now(timezone.utc).isoformat(),
        "synthetic_facts": len(FACTS),
        "quota_spent": {"memory_add": len(FACTS),
                        "context_search": len(FACTS)},
        "baseline_private_mock": baseline,
        "shared_live_meko": {
            "mode": "shared", "store": "meko",
            "questions": len(FACTS),
            "resolved_first_try_top5": resolved,
            "top1_correct": top1_correct,
            "clarifying_questions": len(FACTS) - resolved,
            "add_wall_seconds": round(add_seconds, 2),
            "search_wall_seconds": round(search_seconds, 2),
            "avg_search_seconds": round(search_seconds / len(FACTS), 3),
        },
        "details": details,
        "note": "Deterministic agents; measures shared-memory recall and "
                "workflow steps, not LLM quality. Facts are synthetic.",
    }
    out = Path(__file__).with_name("results_live.json")
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False))
    print(json.dumps({k: v for k, v in report.items() if k != "details"},
                     indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
