"""Pick RELEVANCE_THRESHOLD from data instead of guessing it.

Runs every question in data/eval/questions.json through retrieval (no answer generation),
records the confidence (best cosine similarity), then sweeps thresholds and reports which one
best separates in-chapter questions (should be answered) from off-syllabus ones (should be
refused).

    python scripts/calibrate.py
    python scripts/calibrate.py --file data/eval/questions.json --top-k 5
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import settings  # noqa: E402
from app.retriever import get_retriever  # noqa: E402


def section_hit(found: list[str], expected: list[str]) -> bool:
    """A hit if any retrieved section equals an expected one or sits under it (5.4.1 under 5.4)."""
    return any(f == e or f.startswith(e + ".") for f in found for e in expected)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--file", type=Path, default=settings.data_dir / "eval" / "questions.json")
    parser.add_argument("--top-k", type=int, default=settings.top_k)
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")

    data = json.loads(args.file.read_text(encoding="utf-8"))
    retriever = get_retriever(data["chapter_key"])

    rows = []
    print(f"{'id':<6} {'type':<15} {'conf':>5} {'hit':<4} {'sections':<26} search query")
    print("-" * 110)
    for q in data["questions"]:
        result = retriever.retrieve(q["question"], top_k=args.top_k)
        should_answer = q["type"] != "out_of_chapter"
        hit = section_hit(result.section_ids, q["expected_sections"]) if should_answer else None
        rows.append((q, result.confidence, should_answer))
        hit_s = "-" if hit is None else ("yes" if hit else "NO")
        tag = q["type"] + ("*" if q.get("near_domain") else "")
        print(f"{q['id']:<6} {tag:<15} {result.confidence:5.3f} {hit_s:<4} {','.join(result.section_ids)[:25]:<26} {result.query.search_query[:60]}")

    in_scores = sorted(c for _, c, ans in rows if ans)
    out_scores = sorted(c for _, c, ans in rows if not ans)
    print(f"\nin-chapter confidence:  min {in_scores[0]:.3f}  max {in_scores[-1]:.3f}")
    print(f"off-syllabus confidence: min {out_scores[0]:.3f}  max {out_scores[-1]:.3f}  (* = near-domain biology)")

    best_acc, best = -1.0, []
    for t100 in range(30, 91):
        t = t100 / 100
        correct = sum((c >= t) == ans for _, c, ans in rows)
        acc = correct / len(rows)
        if acc > best_acc + 1e-9:
            best_acc, best = acc, [t]
        elif abs(acc - best_acc) < 1e-9:
            best.append(t)
    mid = best[len(best) // 2]
    print(f"\nbest accuracy {best_acc:.0%} for thresholds {best[0]:.2f}-{best[-1]:.2f}; suggested RELEVANCE_THRESHOLD={mid:.2f}")
    current = sum((c >= settings.relevance_threshold) == ans for _, c, ans in rows)
    print(f"current RELEVANCE_THRESHOLD={settings.relevance_threshold:.2f} -> {current}/{len(rows)} correct")


if __name__ == "__main__":
    main()
