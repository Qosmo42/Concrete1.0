"""Prompt templates for the live providers.

The stub provider ignores these and reads the structured payload instead, but
both receive the same request, so the multi-agent flow is identical online and
offline.
"""

from __future__ import annotations

import json

from .models import Evidence, Requirement, ReviewIssue

VENDOR = "Nimbus Compute"
_STALE = ", may be stale"

PLAN_SYSTEM = f"""You are the lead bid manager at {VENDOR}, a GPU cloud and managed inference
platform. You plan the response to an RFP. For each section, write short guidance for the
writer and 1 to 3 keyword search queries per requirement that will find evidence in the
internal knowledge base (product docs, security facts, past responses). Return JSON only."""

PLAN_SCHEMA = """{"sections": [{"section_id": "S2", "guidance": "...",
  "queries": {"<requirement id>": ["query", "..."]}}]}"""

DRAFT_SYSTEM = f"""You are a bid writer at {VENDOR}. You draft one section of an RFP response.
Rules:
- Use ONLY the evidence passages provided. Do not rely on outside knowledge.
- Each statement is one factual sentence and cites at least one evidence chunk ID that
  directly supports it. Copy chunk IDs exactly as given.
- Never invent capabilities, numbers, certifications or dates.
- Prefer authoritative sources (product, security) over past responses, which may be stale.
- Choose the stance honestly: "comply", "partial", "non_comply", or "no_evidence" when the
  evidence does not address the requirement. A clear "non_comply" beats an unsupported claim.
Return JSON only."""

DRAFT_SCHEMA = """{"answers": [{"requirement_id": "...",
  "stance": "comply|partial|non_comply|no_evidence",
  "statements": [{"text": "One sentence.", "citations": ["chunk-id"]}]}]}"""

SUMMARY_SYSTEM = f"""You are the lead bid manager at {VENDOR}. Write up to five executive
summary highlights for the response below. Each highlight is one sentence that restates a
statement already in the response and keeps its citations. Do not add new facts.
Return JSON only."""

SUMMARY_SCHEMA = """{"highlights": [{"text": "...", "citations": ["chunk-id"]}]}"""

JUDGE_SYSTEM = """You check citations in a bid document. Decide whether the source passage,
on its own, supports every factual detail of the claim (numbers, scope, certifications).
Answer JSON only: {"supported": true|false, "reason": "one short sentence"}."""


def plan_user(rfp_title: str, sections: list[dict]) -> str:
    return (
        f"RFP: {rfp_title}\n\nSections and requirements:\n"
        f"{json.dumps(sections, indent=2)}\n\nReturn JSON in this shape:\n{PLAN_SCHEMA}"
    )


def draft_user(
    section_title: str,
    guidance: str,
    requirements: list[Requirement],
    evidence: list[Evidence],
    feedback: list[ReviewIssue],
) -> str:
    reqs = "\n".join(f"- {r.id} ({r.priority.value.upper()}): {r.text}" for r in requirements)
    ev = (
        "\n".join(
            f"[{e.chunk_id}] ({e.source_type}{_STALE if e.authority < 2 else ''}) {e.text}"
            for e in evidence
        )
        or "(no evidence found)"
    )
    parts = [
        f"Section: {section_title}",
        f"Guidance from the lead: {guidance}",
        f"Requirements:\n{reqs}",
        f"Evidence passages:\n{ev}",
    ]
    if feedback:
        fb = "\n".join(f"- [{i.kind.value}] {i.requirement_id or ''} {i.message}" for i in feedback)
        parts.append(
            f"The lead reviewed your previous draft and found these problems. Fix all "
            f"of them:\n{fb}"
        )
    parts.append(f"Answer every requirement. Return JSON in this shape:\n{DRAFT_SCHEMA}")
    return "\n\n".join(parts)


def summary_user(rfp_title: str, sections: list[dict]) -> str:
    return (
        f"RFP: {rfp_title}\n\nFinal response content:\n{json.dumps(sections, indent=2)}\n\n"
        f"Return JSON in this shape:\n{SUMMARY_SCHEMA}"
    )


def judge_user(claim: str, passage: str) -> str:
    return f"Claim: {claim}\n\nSource passage: {passage}"
