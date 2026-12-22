"""The lead's checker: citations, support, coverage and cross-section consistency.

Checks are mostly deterministic so they are cheap, explainable and identical
offline and online. Only the support check can escalate to an LLM judge, and
only for statements that fail the lexical test (paraphrases).
"""

from __future__ import annotations

import re

from pydantic import BaseModel

from .. import prompts
from ..knowledge import KnowledgeIndex
from ..models import (
    ReviewIssue,
    ReviewIssueKind,
    SectionDraft,
    SectionReview,
    SectionTask,
    Stance,
)
from ..providers import LLMRequest, Provider
from ..text import lexical_support
from ..trace import Tracer
from .common import AgentError, call_json

LEXICAL_SUPPORT_THRESHOLD = 0.5

# (metric, trigger) pairs for numeric facts that must agree across the response.
_FACTS = [
    ("availability SLA", re.compile(r"availab", re.I), re.compile(r"(\d+(?:\.\d+)?)\s*%")),
    ("RPO", re.compile(r"\bRPO\b|recovery point", re.I), re.compile(r"(\d+)\s*hours?")),
    ("RTO", re.compile(r"\bRTO\b|recovery time", re.I), re.compile(r"(\d+)\s*hours?")),
    ("incident notification", re.compile(r"notif", re.I), re.compile(r"(\d+)\s*hours?")),
    ("P1 response", re.compile(r"priority 1|\bP1\b", re.I), re.compile(r"(\d+)\s*minutes?")),
    ("retention", re.compile(r"retain|retention", re.I), re.compile(r"(\d+)\s*days?")),
]


class _Judgement:
    __slots__ = ("supported", "score", "method")

    def __init__(self, supported: bool, score: float, method: str):
        self.supported, self.score, self.method = supported, score, method


class JudgeVerdict(BaseModel):
    supported: bool
    reason: str = ""


class Reviewer:
    def __init__(
        self,
        index: KnowledgeIndex,
        tracer: Tracer,
        provider: Provider | None = None,
        judge: str = "lexical",
        agent_name: str = "lead",
    ):
        if judge not in {"lexical", "llm"}:
            raise ValueError("judge must be 'lexical' or 'llm'")
        self.index = index
        self.tracer = tracer
        self.provider = provider
        self.judge = judge
        self.agent = agent_name
        self._cache: dict[tuple[str, str], _Judgement] = {}

    async def supports(self, claim: str, chunk_id: str) -> _Judgement:
        key = (claim, chunk_id)
        if key in self._cache:
            return self._cache[key]
        chunk = self.index.get(chunk_id)
        assert chunk is not None
        score = lexical_support(claim, chunk.text)
        verdict = _Judgement(score >= LEXICAL_SUPPORT_THRESHOLD, score, "lexical")
        if not verdict.supported and self.judge == "llm" and self.provider is not None:
            try:
                result = await call_json(
                    self.provider,
                    LLMRequest(
                        task="judge_support",
                        system=prompts.JUDGE_SYSTEM,
                        user=prompts.judge_user(claim, chunk.text),
                        payload={"claim": claim, "passage": chunk.text},
                        max_tokens=200,
                        temperature=0.0,
                    ),
                    JudgeVerdict,
                    self.tracer,
                    self.agent,
                    retries=1,
                )
                verdict = _Judgement(result.supported, score, "llm")
            except AgentError:
                pass  # keep the conservative lexical verdict
        self._cache[key] = verdict
        return verdict

    async def review_section(self, draft: SectionDraft, task: SectionTask) -> SectionReview:
        issues: list[ReviewIssue] = []
        sid = draft.section_id
        if draft.status == "failed":
            issues.append(
                ReviewIssue(
                    kind=ReviewIssueKind.WRITER_FAILED,
                    section_id=sid,
                    message=f"Writer failed: {draft.error}",
                )
            )
            return SectionReview(section_id=sid, revision=draft.revision, issues=issues)

        for req in task.requirements:
            ans = draft.answer_for(req.id)
            if ans is None:
                issues.append(
                    ReviewIssue(
                        kind=ReviewIssueKind.MISSING_REQUIREMENT,
                        section_id=sid,
                        requirement_id=req.id,
                        message=f"{req.id} is not answered. Every requirement needs a stance.",
                    )
                )
                continue
            supported_any = False
            for st in ans.statements:
                if not st.citations:
                    issues.append(
                        ReviewIssue(
                            kind=ReviewIssueKind.UNCITED,
                            section_id=sid,
                            requirement_id=req.id,
                            statement=st.text,
                            message=f'Uncited statement: "{st.text}". Cite evidence or remove it.',
                        )
                    )
                    continue
                ok_cites = 0
                for cid in st.citations:
                    if self.index.get(cid) is None:
                        issues.append(
                            ReviewIssue(
                                kind=ReviewIssueKind.UNKNOWN_CITATION,
                                section_id=sid,
                                requirement_id=req.id,
                                statement=st.text,
                                chunk_id=cid,
                                message=f"Citation {cid} does not exist in the knowledge base.",
                            )
                        )
                        continue
                    if (await self.supports(st.text, cid)).supported:
                        ok_cites += 1
                if ok_cites:
                    supported_any = True
                elif all(self.index.get(c) is not None for c in st.citations):
                    issues.append(
                        ReviewIssue(
                            kind=ReviewIssueKind.UNSUPPORTED,
                            section_id=sid,
                            requirement_id=req.id,
                            statement=st.text,
                            chunk_id=st.citations[0],
                            message=f'"{st.text}" is not supported by {", ".join(st.citations)}. '
                            "Cite the chunk that states this, or drop the claim.",
                        )
                    )
            if ans.stance != Stance.NO_EVIDENCE and not supported_any:
                issues.append(
                    ReviewIssue(
                        kind=ReviewIssueKind.UNCOVERED,
                        section_id=sid,
                        requirement_id=req.id,
                        message=f"{req.id} claims '{ans.stance.value}' but no statement is "
                        "supported by evidence.",
                    )
                )
        return SectionReview(section_id=sid, revision=draft.revision, issues=issues)

    def consistency(self, drafts: list[SectionDraft]) -> list[ReviewIssue]:
        """Flag numeric facts that disagree across the whole response.

        When two statements disagree, the one citing the less authoritative
        source (a past response) is flagged; if authority is equal, both are.
        """
        facts: dict[tuple[str, str], list[tuple[str, SectionDraft, str, str, int]]] = {}
        for d in drafts:
            for ans in d.answers:
                for st in ans.statements:
                    for metric, trigger, value_re in _FACTS:
                        if not trigger.search(st.text):
                            continue
                        m = value_re.search(st.text)
                        if not m:
                            continue
                        subject = _subject(st.text)
                        authority = min(
                            (
                                self.index.get(c).authority
                                for c in st.citations
                                if self.index.get(c)
                            ),
                            default=0,
                        )
                        facts.setdefault((metric, subject), []).append(
                            (m.group(1), d, ans.requirement_id, st.text, authority)
                        )
        issues: list[ReviewIssue] = []
        for (metric, subject), rows in facts.items():
            values = {r[0] for r in rows}
            if len(values) < 2:
                continue
            top = max(r[4] for r in rows)
            authoritative = sorted({r[0] for r in rows if r[4] == top})
            for value, d, rid, text, authority in rows:
                if authority == top and len(authoritative) == 1:
                    continue
                stmt = next(s for a in d.answers for s in a.statements if s.text == text)
                issues.append(
                    ReviewIssue(
                        kind=ReviewIssueKind.INCONSISTENT,
                        section_id=d.section_id,
                        requirement_id=rid,
                        statement=text,
                        chunk_id=stmt.citations[0] if stmt.citations else None,
                        message=f"{metric} ({subject}) is stated as {value} here but as "
                        f"{', '.join(v for v in sorted(values) if v != value)} elsewhere. "
                        f"Use the authoritative figure ({', '.join(authoritative)}).",
                    )
                )
        return issues


def _subject(text: str) -> str:
    low = text.lower()
    if "dedicated" in low:
        return "dedicated"
    if "shared" in low or "serverless" in low:
        return "shared"
    return "general"
