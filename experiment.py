#!/usr/bin/env python3
"""Baseline vs shared-memory experiment on 30 synthetic support facts.

Baseline: Agent B has only private memory, so every repeat question costs
a clarifying turn (the user must explain again).
Shared:   Agent A learns each fact once into the shared store; Agent B
          answers the repeat question from memory on the first try.

Agents are deterministic (see app.Assistant), so this measures workflow
steps and context size, not LLM quality. Re-run with MEKO_API_KEY set to
produce live-Meko numbers for the submission; the mock numbers must be
labelled as simulation wherever they are shown.
"""
import json
import time
from pathlib import Path

from app import Assistant, MockStore, make_store

FACTS = [
    ("The demo server runs on port 25085", "What port does the demo server run on?"),
    ("Mia prefers invoices in PDF format", "How does Mia prefer invoices?"),
    ("Customer Acme uses the Enterprise plan", "What plan does customer Acme use?"),
    ("The staging database is named orders_staging", "What is the staging database named?"),
    ("Support hours start at 9am Shanghai time", "When do support hours start?"),
    ("The refund window is 30 days", "How long is the refund window?"),
    ("Beta users get the new dashboard first", "Who gets the new dashboard first?"),
    ("The API rate limit is 600 requests per minute", "What is the API rate limit?"),
    ("Invoices are sent on the first Monday monthly", "When are invoices sent?"),
    ("The warehouse code for Shenzhen is SZ-04", "What is the warehouse code for Shenzhen?"),
    ("Leo is the on-call engineer this week", "Who is the on-call engineer this week?"),
    ("The mobile app requires iOS 16 or newer", "What iOS version does the mobile app require?"),
    ("Password resets expire after 15 minutes", "When do password resets expire?"),
    ("The free plan includes 3 projects", "How many projects does the free plan include?"),
    ("Data exports are delivered as CSV files", "What format are data exports delivered as?"),
    ("The status page updates every 5 minutes", "How often does the status page update?"),
    ("Enterprise contracts renew annually in March", "When do enterprise contracts renew?"),
    ("The backup region is Osaka", "What is the backup region?"),
    ("Trial accounts last 14 days", "How long do trial accounts last?"),
    ("The support mailbox is help@example.com", "What is the support mailbox?"),
    ("Shipping to Hainan takes 4 extra days", "How many extra days does shipping to Hainan take?"),
    ("The loyalty discount is 8 percent", "What is the loyalty discount?"),
    ("Webhooks retry 5 times with backoff", "How many times do webhooks retry?"),
    ("The office wifi network is named Studio-5G", "What is the office wifi network named?"),
    ("Quarterly reviews happen in April July October January", "When do quarterly reviews happen?"),
    ("The minimum order quantity is 20 units", "What is the minimum order quantity?"),
    ("Gift cards never expire", "When do gift cards expire?"),
    ("The design review is on Thursday afternoons", "When is the design review?"),
    ("Two-factor auth is required for admins", "Who is required to use two-factor auth?"),
    ("The changelog is published every Friday", "When is the changelog published?"),
]


def run(shared, store=None):
    store = store or MockStore()
    a = Assistant("agent-a", store, shared=shared)
    b = Assistant("agent-b", store, shared=shared)
    started = time.time()
    resolved_first_try = 0
    for fact, question in FACTS:
        a.reply(fact)
    for fact, question in FACTS:
        out = b.reply(question)
        if out["kind"] == "recall":
            resolved_first_try += 1
    return {
        "mode": "shared" if shared else "baseline-private",
        "store": store.name,
        "questions": len(FACTS),
        "resolved_first_try": resolved_first_try,
        "clarifying_questions": b.metrics["clarifying_questions"],
        "memory_hits": b.metrics["memory_hits"],
        "est_tokens_total": a.metrics["est_tokens"] + b.metrics["est_tokens"],
        "wall_seconds": round(time.time() - started, 3),
    }


if __name__ == "__main__":
    baseline = run(shared=False)
    live = make_store()
    shared = run(shared=True, store=live)
    report = {"synthetic_facts": len(FACTS), "baseline": baseline,
              "shared": shared,
              "note": "Deterministic agents; measures workflow steps and "
                      "context size, not LLM quality. Label mock-store "
                      "numbers as simulation."}
    out = Path(__file__).with_name("results.json")
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False))
    print(json.dumps(report, indent=2, ensure_ascii=False))
