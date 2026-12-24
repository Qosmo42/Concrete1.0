"""Request logging: tokens, latency and cache use for every answer and quiz, stored in SQLite.

One row per user-facing request in `requests`, plus one row per Gemini call in `llm_calls`
(rewrite, answer, quiz generation, verifier...). That is enough to answer the questions that
matter for cost: how many LLM calls does one doubt cost, how many tokens, how slow is the p95,
and how much does the cache save.
"""

from __future__ import annotations

import logging
import math
from typing import Any

from app.db import Database, utc_now
from app.llm import LLMUsage

log = logging.getLogger(__name__)


def log_request(
    db: Database,
    *,
    kind: str,
    chapter_key: str,
    question: str,
    status: str,
    cache: str,
    latency_ms: int,
    usage: list[LLMUsage],
    student_id: int | None = None,
    now: str | None = None,
) -> int:
    prompt = sum(u.prompt_tokens for u in usage)
    output = sum(u.output_tokens for u in usage)
    thinking = sum(u.thinking_tokens for u in usage)
    try:
        with db.connect() as conn:
            cur = conn.execute(
                "INSERT INTO requests (kind, chapter_key, student_id, question, status, cache, latency_ms, llm_calls, "
                "prompt_tokens, output_tokens, thinking_tokens, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (kind, chapter_key, student_id, question[:500], status, cache, latency_ms, len(usage),
                 prompt, output, thinking, now or utc_now()),
            )
            request_id = int(cur.lastrowid)
            conn.executemany(
                "INSERT INTO llm_calls (request_id, purpose, model, latency_ms, prompt_tokens, output_tokens, thinking_tokens) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                [(request_id, u.purpose, u.model, u.latency_ms, u.prompt_tokens, u.output_tokens, u.thinking_tokens)
                 for u in usage],
            )
    except Exception as exc:   # logging must never break answering
        log.warning("Could not log request: %s", exc)
        return -1
    log.info("request %s kind=%s status=%s cache=%s %dms calls=%d tokens=%d+%d", request_id, kind, status, cache,
             latency_ms, len(usage), prompt, output)
    return request_id


def percentile(values: list[int], p: float) -> int:
    """Nearest-rank percentile (no numpy needed for a handful of numbers)."""
    if not values:
        return 0
    ordered = sorted(values)
    rank = max(1, min(len(ordered), math.ceil(p / 100 * len(ordered))))
    return ordered[rank - 1]


def usage_summary(db: Database, since: str | None = None) -> dict[str, Any]:
    where, args = ("WHERE created_at >= ?", (since,)) if since else ("", ())
    with db.connect() as conn:
        rows = [dict(r) for r in conn.execute(f"SELECT * FROM requests {where} ORDER BY id", args)]
        calls = [dict(r) for r in conn.execute(
            f"SELECT c.* FROM llm_calls c JOIN requests r ON r.id = c.request_id {where.replace('created_at', 'r.created_at')}",
            args)]

    def group(items: list[dict]) -> dict[str, Any]:
        lat = [r["latency_ms"] for r in items]
        n = len(items)
        return {
            "requests": n,
            "latency_mean_ms": round(sum(lat) / n) if n else 0,
            "latency_p50_ms": percentile(lat, 50),
            "latency_p95_ms": percentile(lat, 95),
            "llm_calls_per_request": round(sum(r["llm_calls"] for r in items) / n, 2) if n else 0,
            "tokens_per_request": round(sum(r["prompt_tokens"] + r["output_tokens"] + r["thinking_tokens"]
                                            for r in items) / n) if n else 0,
        }

    answers = [r for r in rows if r["kind"] == "answer"]
    cache_on = [r for r in answers if r["cache"] != "off"]
    hits = [r for r in cache_on if r["cache"] in ("exact", "semantic")]
    by_purpose: dict[str, dict[str, int]] = {}
    for c in calls:
        b = by_purpose.setdefault(c["purpose"], {"calls": 0, "prompt_tokens": 0, "output_tokens": 0, "latency_ms": 0})
        b["calls"] += 1
        b["prompt_tokens"] += c["prompt_tokens"]
        b["output_tokens"] += c["output_tokens"]
        b["latency_ms"] += c["latency_ms"]
    return {
        "answers": group(answers),
        "answers_by_cache": {k: group([r for r in answers if r["cache"] == k])
                             for k in ("miss", "exact", "semantic", "off") if any(r["cache"] == k for r in answers)},
        "answers_by_status": {k: group([r for r in answers if r["status"] == k])
                              for k in ("answered", "refused", "error") if any(r["status"] == k for r in answers)},
        "quizzes": group([r for r in rows if r["kind"] == "quiz"]),
        "cache_hit_rate": round(len(hits) / len(cache_on), 3) if cache_on else None,
        "by_purpose": by_purpose,
        "total_tokens": sum(r["prompt_tokens"] + r["output_tokens"] + r["thinking_tokens"] for r in rows),
    }
