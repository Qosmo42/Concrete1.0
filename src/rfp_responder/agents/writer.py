"""Helper agent: researches the knowledge base and drafts one section."""

from __future__ import annotations

from .. import prompts
from ..knowledge import KnowledgeIndex
from ..models import (
    DraftPayload,
    Evidence,
    RequirementAnswer,
    SectionDraft,
    SectionTask,
    Stance,
)
from ..providers import LLMRequest, Provider
from ..trace import Tracer
from .common import call_json


class WriterAgent:
    """Owns one section: retrieval first, then a single structured drafting call."""

    def __init__(
        self,
        name: str,
        provider: Provider,
        index: KnowledgeIndex,
        tracer: Tracer,
        top_k: int = 3,
        max_evidence: int = 10,
        retries: int = 2,
        backoff_s: float = 0.5,
    ):
        self.name = name
        self.provider = provider
        self.index = index
        self.tracer = tracer
        self.top_k = top_k
        self.max_evidence = max_evidence
        self.retries = retries
        self.backoff_s = backoff_s

    def research(self, task: SectionTask) -> tuple[list[Evidence], dict[str, list[str]]]:
        """Run the lead's queries per requirement; return evidence and its mapping."""
        exclude = set(task.excluded_chunks)
        evidence: dict[str, Evidence] = {}
        by_req: dict[str, list[str]] = {}
        for req in task.requirements:
            queries = task.queries.get(req.id) or [req.text]
            ids: list[str] = []
            for q in queries:
                for ev in self.index.search(q, k=self.top_k, exclude=exclude):
                    if ev.chunk_id not in ids:
                        ids.append(ev.chunk_id)
                    best = evidence.get(ev.chunk_id)
                    if best is None or ev.score > best.score:
                        evidence[ev.chunk_id] = ev
            by_req[req.id] = ids
        ranked = sorted(evidence.values(), key=lambda e: (-e.score, e.chunk_id))
        keep = {e.chunk_id for e in ranked[: self.max_evidence]}
        # Never drop a requirement's top hit just because the section is busy.
        keep |= {ids[0] for ids in by_req.values() if ids}
        kept = [e for e in ranked if e.chunk_id in keep]
        return kept, {rid: [c for c in ids if c in keep] for rid, ids in by_req.items()}

    async def run(self, task: SectionTask) -> SectionDraft:
        async with self.tracer.span(
            self.name, "draft", section_id=task.section_id, revision=task.revision
        ):
            async with self.tracer.span(
                self.name, "research", section_id=task.section_id, revision=task.revision
            ):
                evidence, by_req = self.research(task)
            self.tracer.event(
                self.name,
                "retrieved",
                section_id=task.section_id,
                revision=task.revision,
                chunks=[e.chunk_id for e in evidence],
            )
            request = LLMRequest(
                task="draft_section",
                system=prompts.DRAFT_SYSTEM,
                user=prompts.draft_user(
                    task.section_title, task.guidance, task.requirements, evidence, task.feedback
                ),
                payload={
                    "section_id": task.section_id,
                    "section_index": task.section_index,
                    "revision": task.revision,
                    "requirements": [r.model_dump(mode="json") for r in task.requirements],
                    "evidence_by_requirement": by_req,
                    "evidence": {
                        e.chunk_id: {
                            "text": e.text,
                            "authority": e.authority,
                            "source_type": e.source_type,
                        }
                        for e in evidence
                    },
                    "feedback": [i.model_dump(mode="json") for i in task.feedback],
                },
            )
            payload = await call_json(
                self.provider,
                request,
                DraftPayload,
                self.tracer,
                self.name,
                retries=self.retries,
                backoff_s=self.backoff_s,
                section_id=task.section_id,
            )
            answers = _normalise(payload.answers, task)
            self.tracer.event(
                self.name,
                "draft_ready",
                section_id=task.section_id,
                revision=task.revision,
                statements=sum(len(a.statements) for a in answers),
            )
            return SectionDraft(
                task_id=task.task_id,
                section_id=task.section_id,
                revision=task.revision,
                writer=self.name,
                answers=answers,
                evidence=evidence,
            )


def _normalise(answers: list[RequirementAnswer], task: SectionTask) -> list[RequirementAnswer]:
    """Keep answers in RFP order, drop answers to requirements we did not ask about."""
    wanted = {r.id for r in task.requirements}
    by_id = {a.requirement_id: a for a in answers if a.requirement_id in wanted}
    out = []
    for req in task.requirements:
        ans = by_id.get(req.id)
        if ans is not None:
            for s in ans.statements:
                s.text = " ".join(s.text.split())
                s.citations = [c.strip().strip("[]") for c in s.citations if c.strip()]
            if not ans.statements and ans.stance != Stance.NO_EVIDENCE:
                ans.stance = Stance.NO_EVIDENCE
            out.append(ans)
    return out
