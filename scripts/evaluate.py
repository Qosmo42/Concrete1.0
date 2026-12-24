"""End-to-end evaluation: the numbers to quote about this system.

Part 1, answering (data/eval/questions.json; in-chapter, Hinglish/Hindi and off-syllabus):
  * retrieval hit rate   - an expected NCERT section is among the top-k retrieved chunks
  * decision accuracy    - in-chapter answered, off-syllabus refused (and by which layer)
  * citation accuracy    - the answer cites an expected section
  * latency              - mean / p50 / p95, split into answered and refused
  * cost                 - LLM calls and tokens per answer
Part 2, cache (data/eval/cache_pairs.json + re-asked questions):
  * exact repeats        - same question re-typed differently ("WHAT IS ATP??") -> served from cache?
  * similar questions    - paraphrases reused, near-misses (xylem vs phloem) NOT reused

Runs against a throw-away database, so the app's cache and logs are untouched, and Part 1 never
uses the cache (every question really goes to the LLM).

    python scripts/evaluate.py                  # everything (~5 min, ~100 LLM calls)
    python scripts/evaluate.py --skip-cache     # Part 1 only
    python scripts/evaluate.py --limit 5        # quick smoke run
    python scripts/evaluate.py --report-only    # rebuild latest.md from latest.json (no API calls)
Writes data/eval/results/latest.md and latest.json.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.answer import AnswerResult, answer_question  # noqa: E402
from app.cache import AnswerCache  # noqa: E402
from app.config import settings  # noqa: E402
from app.db import Database  # noqa: E402
from app.retriever import get_retriever  # noqa: E402
from app.telemetry import percentile  # noqa: E402

EVAL_DIR = settings.data_dir / "eval"
SHOULD_ANSWER = {"in_chapter", "hinglish"}


def section_hit(found: list[str], expected: list[str]) -> bool:
    """A hit if a found section equals an expected one or sits under it (5.4.1 under 5.4)."""
    return any(f == e or f.startswith(e + ".") for f in found for e in expected)


def tokens(result: AnswerResult) -> int:
    return sum(u.prompt_tokens + u.output_tokens + u.thinking_tokens for u in result.usage)


def pct(n: int, d: int) -> str:
    return f"{n}/{d} ({100 * n / d:.0f}%)" if d else "n/a"


def lat(values: list[int]) -> dict[str, int]:
    return {"mean": round(sum(values) / len(values)) if values else 0, "p50": percentile(values, 50),
            "p95": percentile(values, 95), "max": max(values) if values else 0}


# --------------------------------------------------------------------------------------------
# Part 1
# --------------------------------------------------------------------------------------------
def run_answers(questions: list[dict], chapter_key: str) -> tuple[list[dict], dict]:
    rows = []
    for i, q in enumerate(questions, start=1):
        result = answer_question(q["question"], chapter_key)          # no cache: real LLM calls
        retrieved = result.retrieval.section_ids if result.retrieval else []
        cited = [c.section_id for c in result.citations]
        expected = q.get("expected_sections", [])
        should_answer = q["type"] in SHOULD_ANSWER
        row = {
            "id": q["id"], "type": q["type"], "question": q["question"], "status": result.status,
            "refusal_reason": result.refusal_reason, "should_answer": should_answer,
            "near_domain": bool(q.get("near_domain")),
            "correct_decision": result.answered == should_answer,
            "retrieval_hit": section_hit(retrieved, expected) if should_answer else None,
            "citation_ok": section_hit(cited, expected) if should_answer and result.answered else None,
            "confidence": round(result.retrieval.confidence, 3) if result.retrieval else None,
            "latency_ms": result.latency_ms, "llm_calls": len(result.usage), "tokens": tokens(result),
            "retrieved": retrieved, "cited": cited,
        }
        rows.append(row)
        mark = "ok " if row["correct_decision"] else "XX "
        print(f"  [{i:>2}/{len(questions)}] {mark}{q['id']:<6} {result.status:<8} {result.latency_ms:>6} ms  {q['question'][:60]}")

    inside = [r for r in rows if r["should_answer"]]
    outside = [r for r in rows if not r["should_answer"]]
    answered = [r for r in rows if r["status"] == "answered"]
    refused = [r for r in rows if r["status"] == "refused"]
    summary = {
        "questions": len(rows),
        "retrieval_hits": sum(bool(r["retrieval_hit"]) for r in inside), "in_chapter": len(inside),
        "hinglish_hits": sum(bool(r["retrieval_hit"]) for r in inside if r["type"] == "hinglish"),
        "hinglish": sum(r["type"] == "hinglish" for r in inside),
        "answered_in_chapter": sum(r["status"] == "answered" for r in inside),
        "refused_off_syllabus": sum(r["status"] == "refused" for r in outside), "off_syllabus": len(outside),
        "refused_by_layer1": sum(r["refusal_reason"] == "low_relevance" for r in outside),
        "refused_by_layer2": sum(r["refusal_reason"] in ("not_in_chapter", "inappropriate") for r in outside),
        "near_domain_refused": sum(r["status"] == "refused" for r in outside if r["near_domain"]),
        "near_domain": sum(r["near_domain"] for r in outside),
        "citations_ok": sum(bool(r["citation_ok"]) for r in inside if r["status"] == "answered"),
        "decisions_ok": sum(r["correct_decision"] for r in rows),
        "errors": sum(r["status"] == "error" for r in rows),
        "latency_all": lat([r["latency_ms"] for r in rows]),
        "latency_answered": lat([r["latency_ms"] for r in answered]),
        "latency_refused": lat([r["latency_ms"] for r in refused]),
        "tokens_per_answer": round(sum(r["tokens"] for r in answered) / len(answered)) if answered else 0,
        "llm_calls_per_answer": round(sum(r["llm_calls"] for r in answered) / len(answered), 2) if answered else 0,
        "llm_calls_per_refusal": round(sum(r["llm_calls"] for r in refused) / len(refused), 2) if refused else 0,
    }
    return rows, summary


# --------------------------------------------------------------------------------------------
# Part 2
# --------------------------------------------------------------------------------------------
def variant(question: str) -> str:
    """Same question, typed differently: case and punctuation changed."""
    return question.upper().rstrip("?").strip() + " ??"


def run_cache(questions: list[dict], pairs: list[dict], chapter_key: str, db_path: Path) -> tuple[list[dict], dict]:
    cache = AnswerCache(Database(db_path), enabled=True)
    rows = []

    # Exact repeats: first ask fills the cache, a re-typed copy should be served from it.
    repeat = [q for q in questions if q["type"] in SHOULD_ANSWER][:5]
    for q in repeat:
        cache.clear()
        first = answer_question(q["question"], chapter_key, cache=cache)
        second = answer_question(variant(q["question"]), chapter_key, cache=cache)
        rows.append({"test": "exact", "a": q["question"], "b": variant(q["question"]), "expected_reuse": True,
                     "cache": second.cache, "first_ms": first.latency_ms, "second_ms": second.latency_ms,
                     "second_calls": len(second.usage)})
        print(f"  exact    {second.cache:<8} {first.latency_ms:>6} ms -> {second.latency_ms:>4} ms  {q['question'][:55]}")

    # Similar questions: paraphrases should be reused, near-misses must not.
    for p in pairs:
        cache.clear()
        first = answer_question(p["a"], chapter_key, cache=cache)
        second = answer_question(p["b"], chapter_key, cache=cache)
        reused = second.cache in ("exact", "semantic")
        rows.append({"test": "similar", "a": p["a"], "b": p["b"], "expected_reuse": p["same"], "cache": second.cache,
                     "first_status": first.status, "first_ms": first.latency_ms, "second_ms": second.latency_ms,
                     "second_calls": len(second.usage)})
        mark = "ok " if reused == p["same"] else ("MISS" if p["same"] else "WRONG")
        print(f"  similar  {mark:<5} {second.cache:<8} {p['a'][:40]:<40} | {p['b'][:40]}")

    exact = [r for r in rows if r["test"] == "exact"]
    similar = [r for r in rows if r["test"] == "similar"]
    same = [r for r in similar if r["expected_reuse"]]
    diff = [r for r in similar if not r["expected_reuse"]]
    hit = lambda r: r["cache"] in ("exact", "semantic")  # noqa: E731
    hits = [r for r in rows if hit(r)]
    misses = [r for r in rows if not hit(r)]
    summary = {
        "exact_hits": sum(hit(r) for r in exact), "exact_total": len(exact),
        "paraphrases_reused": sum(hit(r) for r in same), "paraphrases": len(same),
        "near_misses_wrongly_reused": sum(hit(r) for r in diff), "near_misses": len(diff),
        "latency_exact_hit": lat([r["second_ms"] for r in hits if r["cache"] == "exact"]),
        "latency_similar_hit": lat([r["second_ms"] for r in hits if r["cache"] == "semantic"]),
        "latency_miss": lat([r["second_ms"] for r in misses]),
        "llm_calls_on_exact_hit": round(sum(r["second_calls"] for r in exact if hit(r)) / max(1, sum(hit(r) for r in exact)), 2),
    }
    return rows, summary


# --------------------------------------------------------------------------------------------
# Report
# --------------------------------------------------------------------------------------------
def report(a: dict, c: dict | None, meta: dict) -> str:
    L = a["latency_all"]
    lines = [
        "# Evaluation results", "",
        f"Run {meta['date']} · chapter `{meta['chapter_key']}` · answer model `{meta['gen_model']}` · "
        f"top-k {meta['top_k']} · refusal threshold {meta['threshold']}", "",
        "## Answering", "",
        "| Metric | Result |", "|---|---|",
        f"| Retrieval hit rate (expected section in top-{meta['top_k']}) | {pct(a['retrieval_hits'], a['in_chapter'])} |",
        f"| ... of which Hinglish/Hindi | {pct(a['hinglish_hits'], a['hinglish'])} |",
        f"| In-chapter questions answered | {pct(a['answered_in_chapter'], a['in_chapter'])} |",
        f"| **Off-syllabus questions refused** | **{pct(a['refused_off_syllabus'], a['off_syllabus'])}** "
        f"(layer 1 retrieval: {a['refused_by_layer1']}, layer 2 LLM: {a['refused_by_layer2']}) |",
        f"| ... of which other-biology-chapter questions (hardest) | {pct(a['near_domain_refused'], a['near_domain'])} |",
        f"| Correct answer/refuse decisions overall | {pct(a['decisions_ok'], a['questions'])} |",
        f"| Answers citing an expected section | {pct(a['citations_ok'], a['answered_in_chapter'])} |",
        f"| Service errors | {a['errors']} |",
        f"| Latency, all questions | mean {L['mean']} ms · p50 {L['p50']} ms · p95 {L['p95']} ms |",
        f"| Latency, answered | mean {a['latency_answered']['mean']} ms · p95 {a['latency_answered']['p95']} ms |",
        f"| Latency, refused | mean {a['latency_refused']['mean']} ms · p95 {a['latency_refused']['p95']} ms |",
        f"| Cost per answer | {a['llm_calls_per_answer']} API calls · {a['tokens_per_answer']} tokens |",
        f"| Cost per refusal | {a['llm_calls_per_refusal']} API calls |",
    ]
    if c:
        lines += [
            "", "## Answer cache", "",
            "| Metric | Result |", "|---|---|",
            f"| Re-typed repeats served from cache | {pct(c['exact_hits'], c['exact_total'])} · "
            f"{c['llm_calls_on_exact_hit']} API calls each |",
            f"| Paraphrases reused | {pct(c['paraphrases_reused'], c['paraphrases'])} |",
            f"| **Near-misses wrongly reused** (xylem vs phloem...) | **{pct(c['near_misses_wrongly_reused'], c['near_misses'])}** |",
            f"| Latency, exact hit (no API call) | mean {c['latency_exact_hit']['mean']} ms · p95 {c['latency_exact_hit']['p95']} ms |",
            f"| Latency, similar-question hit (retrieval only) | mean {c['latency_similar_hit']['mean']} ms · p95 {c['latency_similar_hit']['p95']} ms |",
            f"| Latency, cache miss | mean {c['latency_miss']['mean']} ms · p95 {c['latency_miss']['p95']} ms |",
        ]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--questions", type=Path, default=EVAL_DIR / "questions.json")
    parser.add_argument("--pairs", type=Path, default=EVAL_DIR / "cache_pairs.json")
    parser.add_argument("--out", type=Path, default=EVAL_DIR / "results")
    parser.add_argument("--skip-cache", action="store_true", help="skip Part 2 (cache)")
    parser.add_argument("--limit", type=int, default=0, help="only the first N questions/pairs")
    parser.add_argument("--report-only", action="store_true", help="recompute stats + report from latest.json")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")

    if args.report_only:
        saved = json.loads((args.out / "latest.json").read_text(encoding="utf-8"))
        a, c = saved["answering"], saved["cache"]
        rows = saved["answer_rows"]
        a["latency_all"] = lat([r["latency_ms"] for r in rows])
        a["latency_answered"] = lat([r["latency_ms"] for r in rows if r["status"] == "answered"])
        a["latency_refused"] = lat([r["latency_ms"] for r in rows if r["status"] == "refused"])
        if c:
            crows = saved["cache_rows"]
            c["latency_exact_hit"] = lat([r["second_ms"] for r in crows if r["cache"] == "exact"])
            c["latency_similar_hit"] = lat([r["second_ms"] for r in crows if r["cache"] == "semantic"])
            c["latency_miss"] = lat([r["second_ms"] for r in crows if r["cache"] not in ("exact", "semantic")])
        (args.out / "latest.json").write_text(json.dumps(saved, indent=2, ensure_ascii=False), encoding="utf-8")
        text = report(a, c, saved["meta"])
        (args.out / "latest.md").write_text(text, encoding="utf-8")
        print(text)
        return

    data = json.loads(args.questions.read_text(encoding="utf-8"))
    chapter_key = data["chapter_key"]
    questions = data["questions"][: args.limit or None]
    retriever = get_retriever(chapter_key)
    meta = {"date": time.strftime("%Y-%m-%d %H:%M"), "chapter_key": chapter_key, "gen_model": settings.gen_model,
            "top_k": settings.top_k, "threshold": retriever.relevance_threshold}

    print(f"Part 1: answering {len(questions)} questions (no cache)")
    answer_rows, a = run_answers(questions, chapter_key)

    cache_rows, c = [], None
    if not args.skip_cache:
        pairs = json.loads(args.pairs.read_text(encoding="utf-8"))["pairs"][: args.limit or None]
        print(f"\nPart 2: cache ({len(pairs)} pairs + re-typed repeats)")
        with tempfile.TemporaryDirectory() as tmp:
            cache_rows, c = run_cache(questions, pairs, chapter_key, Path(tmp) / "eval.db")

    text = report(a, c, meta)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "latest.md").write_text(text, encoding="utf-8")
    (args.out / "latest.json").write_text(json.dumps(
        {"meta": meta, "answering": a, "cache": c, "answer_rows": answer_rows, "cache_rows": cache_rows},
        indent=2, ensure_ascii=False), encoding="utf-8")
    print("\n" + text)
    print(f"Saved {args.out / 'latest.md'} and latest.json")


if __name__ == "__main__":
    main()
