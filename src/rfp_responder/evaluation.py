"""Evaluation: coverage, citation precision, unsupported claims, status accuracy.

The judge that scores citations is separate from the reviewer inside the run.
Offline it is the stub provider's strict lexical judge (stricter than the
reviewer's threshold, and it checks negation). Live, it is an LLM judge, which
is the number to trust for quality; the offline number is a regression check.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from pathlib import Path

from pydantic import BaseModel

from . import prompts
from .agents.common import AgentError, call_json
from .agents.reviewer import JudgeVerdict
from .knowledge import KnowledgeIndex
from .models import ComplianceStatus, RunResult, SectionDraft, Statement
from .providers import LLMRequest, Provider, StubProvider
from .trace import Tracer

Judge = Callable[[str, str], Awaitable[bool]]


def make_judge(mode: str, provider: Provider | None = None) -> Judge:
    if mode == "stub":
        judge_provider: Provider = StubProvider()
    elif mode == "llm":
        if provider is None or provider.name == "stub":
            raise ValueError("The LLM judge needs a live provider (set LLM_PROVIDER and a key)")
        judge_provider = provider
    else:
        raise ValueError("judge must be 'stub' or 'llm'")
    tracer = Tracer("judge")
    cache: dict[tuple[str, str], bool] = {}

    async def judge(claim: str, passage: str) -> bool:
        key = (claim, passage)
        if key not in cache:
            try:
                verdict = await call_json(
                    judge_provider,
                    LLMRequest(
                        task="judge_support",
                        system=prompts.JUDGE_SYSTEM,
                        user=prompts.judge_user(claim, passage),
                        payload={"claim": claim, "passage": passage},
                        temperature=0.0,
                        max_tokens=200,
                    ),
                    JudgeVerdict,
                    tracer,
                    "judge",
                    retries=1,
                )
                cache[key] = verdict.supported
            except AgentError:
                cache[key] = False
        return cache[key]

    return judge


class Metrics(BaseModel):
    requirements: int
    statements: int
    citations: int
    requirement_coverage: float
    must_coverage: float
    citation_precision: float
    unsupported_claim_rate: float
    first_draft_coverage: float
    first_draft_unsupported_rate: float
    status_accuracy: float | None = None
    false_compliance: int | None = None
    revision_rounds: int
    status_counts: dict[str, int]
    mismatches: list[str] = []


async def _score_statements(
    statements: list[tuple[str, Statement]], index: KnowledgeIndex, judge: Judge
) -> tuple[int, int, set[str], int]:
    """Return (supported citation pairs, total pairs, requirement ids covered, unsupported)."""
    good_pairs = total_pairs = unsupported = 0
    covered: set[str] = set()
    for rid, st in statements:
        any_ok = False
        for cid in st.citations:
            total_pairs += 1
            chunk = index.get(cid)
            if chunk is not None and await judge(st.text, chunk.text):
                good_pairs += 1
                any_ok = True
        if any_ok:
            covered.add(rid)
        else:
            unsupported += 1
    return good_pairs, total_pairs, covered, unsupported


def _draft_statements(drafts: list[SectionDraft]) -> list[tuple[str, Statement]]:
    return [(a.requirement_id, s) for d in drafts for a in d.answers for s in a.statements]


async def evaluate_run(
    result: RunResult, index: KnowledgeIndex, judge: Judge, gold: dict[str, str] | None = None
) -> Metrics:
    resp = result.response
    req_ids = [r.requirement_id for r in resp.matrix]
    must_ids = {r.requirement_id for r in resp.matrix if r.priority.value == "must"}

    final = [
        (a.requirement.id, s) for sec in resp.sections for a in sec.answers for s in a.statements
    ]
    final += [("__summary__", h) for h in resp.executive_summary.highlights]
    good, total, covered, unsupported = await _score_statements(final, index, judge)

    first = _draft_statements(result.first_drafts)
    _, _, first_cov, first_unsup = await _score_statements(first, index, judge)

    status_accuracy = false_compliance = None
    mismatches: list[str] = []
    if gold:
        hits = 0
        false_compliance = 0
        for row in resp.matrix:
            expected = gold.get(row.requirement_id)
            if expected is None:
                continue
            if row.status.value == expected:
                hits += 1
            else:
                mismatches.append(
                    f"{row.requirement_id}: expected {expected}, got {row.status.value}"
                )
                if row.status == ComplianceStatus.COMPLY:
                    false_compliance += 1
        status_accuracy = hits / max(1, len([r for r in resp.matrix if r.requirement_id in gold]))

    counts: dict[str, int] = {}
    for row in resp.matrix:
        counts[row.status.value] = counts.get(row.status.value, 0) + 1

    n = max(1, len(req_ids))
    return Metrics(
        requirements=len(req_ids),
        statements=len(final),
        citations=total,
        requirement_coverage=len(covered & set(req_ids)) / n,
        must_coverage=len(covered & must_ids) / max(1, len(must_ids)),
        citation_precision=good / total if total else 0.0,
        unsupported_claim_rate=unsupported / len(final) if final else 0.0,
        first_draft_coverage=len(first_cov & set(req_ids)) / n,
        first_draft_unsupported_rate=first_unsup / len(first) if first else 0.0,
        status_accuracy=status_accuracy,
        false_compliance=false_compliance,
        revision_rounds=len(resp.rounds) - 1,
        status_counts=counts,
        mismatches=mismatches,
    )


def load_gold(gold_dir: str | Path, rfp_path: str | Path) -> dict[str, str] | None:
    path = Path(gold_dir) / f"{Path(rfp_path).stem}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text())["expected_status"]


def report_markdown(rows: list[tuple[str, Metrics]], provider: str, judge: str) -> str:
    def pct(x: float | None) -> str:
        return "–" if x is None else f"{x:.0%}"

    lines = [
        f"# Eval results (provider: `{provider}`, judge: `{judge}`)",
        "",
        "| RFP | Reqs | Coverage | MUST coverage | Citation precision | Unsupported claims | "
        "Status accuracy | False compliance | First-draft unsupported | Revision rounds |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for name, m in rows:
        lines.append(
            f"| {name} | {m.requirements} | {pct(m.requirement_coverage)} | "
            f"{pct(m.must_coverage)} | {pct(m.citation_precision)} | "
            f"{pct(m.unsupported_claim_rate)} | {pct(m.status_accuracy)} | "
            f"{'–' if m.false_compliance is None else m.false_compliance} | "
            f"{pct(m.first_draft_unsupported_rate)} | {m.revision_rounds} |"
        )
    mism = [f"- {name}: {x}" for name, m in rows for x in m.mismatches]
    if mism:
        lines += ["", "Status disagreements with the hand-labelled gold set:", "", *mism]
    return "\n".join(lines) + "\n"
