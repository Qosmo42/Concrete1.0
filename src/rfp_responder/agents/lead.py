"""Lead (orchestrator) agent.

The lead owns the whole response. It plans, fans sections out to writer
agents with bounded concurrency, reviews every draft, sends weak sections back
with specific feedback, and finally assembles the response. Writers never talk
to each other; every hand-off goes through the lead as a typed message.
"""

from __future__ import annotations

import asyncio
import uuid
from collections import Counter

from pydantic import BaseModel, Field

from .. import prompts
from ..knowledge import KnowledgeIndex
from ..models import (
    ComplianceRow,
    ComplianceStatus,
    ExecutiveSummary,
    FinalAnswer,
    FinalResponse,
    FinalSection,
    Plan,
    ReviewIssue,
    ReviewIssueKind,
    RfpDocument,
    RoundStats,
    RunResult,
    SectionDraft,
    SectionReview,
    SectionTask,
    SourceRef,
    Stance,
    Statement,
    SummaryPayload,
)
from ..providers import LLMRequest, Provider
from ..trace import Tracer
from .common import AgentError, call_json
from .reviewer import Reviewer
from .writer import WriterAgent

LEAD = "lead"

# Issues the lead drops from the final text if revision did not fix them.
_STATEMENT_ISSUES = {
    ReviewIssueKind.UNCITED,
    ReviewIssueKind.UNKNOWN_CITATION,
    ReviewIssueKind.UNSUPPORTED,
    ReviewIssueKind.INCONSISTENT,
}


class _PlanSection(BaseModel):
    section_id: str
    guidance: str = ""
    queries: dict[str, list[str]] = Field(default_factory=dict)


class _PlanPayload(BaseModel):
    sections: list[_PlanSection]


class LeadAgent:
    def __init__(
        self,
        provider: Provider,
        index: KnowledgeIndex,
        tracer: Tracer | None = None,
        *,
        max_concurrency: int = 4,
        max_revisions: int = 2,
        writer_timeout_s: float = 180.0,
        judge: str | None = None,
        retries: int = 2,
        backoff_s: float = 0.5,
    ):
        self.provider = provider
        self.index = index
        self.tracer = tracer or Tracer(run_id=uuid.uuid4().hex[:12])
        self.max_concurrency = max_concurrency
        self.max_revisions = max_revisions
        self.writer_timeout_s = writer_timeout_s
        self.retries = retries
        self.backoff_s = backoff_s
        if judge is None:
            judge = "lexical" if provider.name == "stub" else "llm"
        self.reviewer = Reviewer(index, self.tracer, provider, judge=judge)
        self._semaphore = asyncio.Semaphore(max_concurrency)

    # ------------------------------------------------------------------ plan

    async def plan(self, rfp: RfpDocument) -> Plan:
        sections = rfp.answerable_sections
        spec = [
            {
                "section_id": s.id,
                "title": s.title,
                "requirements": [
                    {"id": r.id, "priority": r.priority.value, "text": r.text}
                    for r in s.requirements
                ],
            }
            for s in sections
        ]
        fallback = False
        async with self.tracer.span(LEAD, "plan", sections=len(sections)):
            try:
                payload = await call_json(
                    self.provider,
                    LLMRequest(
                        task="plan",
                        system=prompts.PLAN_SYSTEM,
                        user=prompts.plan_user(rfp.title, spec),
                        payload={"sections": spec},
                    ),
                    _PlanPayload,
                    self.tracer,
                    LEAD,
                    retries=self.retries,
                    backoff_s=self.backoff_s,
                )
                planned = {p.section_id: p for p in payload.sections}
            except AgentError as exc:
                # Planning is an optimisation. Without it, writers search with the
                # requirement text, which still works.
                self.tracer.event(LEAD, "plan_fallback", error=str(exc))
                planned, fallback = {}, True
        tasks = []
        for i, s in enumerate(sections):
            p = planned.get(s.id)
            queries = {}
            for r in s.requirements:
                q = [x for x in (p.queries.get(r.id, []) if p else []) if x.strip()]
                queries[r.id] = (q + [r.text])[:3]  # always keep the literal requirement
            tasks.append(
                SectionTask(
                    task_id=f"{s.id}-r0",
                    section_id=s.id,
                    section_title=s.title,
                    requirements=s.requirements,
                    queries=queries,
                    guidance=(
                        p.guidance
                        if p and p.guidance
                        else "Answer each requirement directly and cite evidence."
                    ),
                    section_index=i,
                )
            )
        plan = Plan(rfp_title=rfp.title, tasks=tasks, fallback=fallback)
        self.tracer.event(
            LEAD,
            "plan_ready",
            tasks=[t.task_id for t in tasks],
            fallback=fallback,
            requirements=sum(len(t.requirements) for t in tasks),
        )
        return plan

    # -------------------------------------------------------------- dispatch

    async def _run_writer(self, task: SectionTask) -> SectionDraft:
        writer = WriterAgent(
            f"writer:{task.section_id}",
            self.provider,
            self.index,
            self.tracer,
            retries=self.retries,
            backoff_s=self.backoff_s,
        )
        async with self._semaphore:
            self.tracer.event(
                LEAD,
                "dispatch",
                task_id=task.task_id,
                section_id=task.section_id,
                revision=task.revision,
                to=writer.name,
            )
            try:
                return await asyncio.wait_for(writer.run(task), timeout=self.writer_timeout_s)
            except (TimeoutError, AgentError) as exc:
                reason = "timeout" if isinstance(exc, asyncio.TimeoutError) else str(exc)
                self.tracer.event(
                    LEAD,
                    "writer_failed",
                    section_id=task.section_id,
                    revision=task.revision,
                    error=reason,
                )
                return SectionDraft(
                    task_id=task.task_id,
                    section_id=task.section_id,
                    revision=task.revision,
                    writer=writer.name,
                    status="failed",
                    error=reason,
                )

    async def dispatch(self, tasks: list[SectionTask]) -> list[SectionDraft]:
        return list(await asyncio.gather(*(self._run_writer(t) for t in tasks)))

    # ---------------------------------------------------------------- review

    async def review(
        self, drafts: dict[str, SectionDraft], tasks: dict[str, SectionTask], round_no: int
    ) -> list[SectionReview]:
        async with self.tracer.span(LEAD, "review", round=round_no):
            reviews = list(
                await asyncio.gather(
                    *(self.reviewer.review_section(drafts[sid], tasks[sid]) for sid in tasks)
                )
            )
            ok = [d for d in drafts.values() if d.status == "ok"]
            by_section = {r.section_id: r for r in reviews}
            for issue in self.reviewer.consistency(ok):
                by_section[issue.section_id].issues.append(issue)
        for r in reviews:
            self.tracer.event(
                LEAD,
                "section_reviewed",
                section_id=r.section_id,
                round=round_no,
                passed=r.passed,
                issues=[i.kind.value for i in r.issues],
            )
        return reviews

    # ------------------------------------------------------------------- run

    async def run(self, rfp: RfpDocument) -> RunResult:
        async with self.tracer.span(LEAD, "run", rfp=rfp.title):
            plan = await self.plan(rfp)
            tasks = {t.section_id: t for t in plan.tasks}
            drafts = {d.section_id: d for d in await self.dispatch(plan.tasks)}
            first_drafts = [d.model_copy(deep=True) for d in drafts.values()]

            all_reviews: list[list[SectionReview]] = []
            rounds: list[RoundStats] = []
            for round_no in range(self.max_revisions + 1):
                reviews = await self.review(drafts, tasks, round_no)
                all_reviews.append(reviews)
                failing = [r for r in reviews if not r.passed]
                last_round = round_no == self.max_revisions
                rounds.append(
                    RoundStats(
                        round=round_no,
                        sections_reviewed=[r.section_id for r in reviews],
                        issues_by_kind=dict(
                            Counter(i.kind.value for r in reviews for i in r.issues)
                        ),
                        sent_back=[] if last_round else [r.section_id for r in failing],
                    )
                )
                if not failing or last_round:
                    break
                revised = [
                    self._revision_task(tasks[r.section_id], r, round_no + 1) for r in failing
                ]
                for t in revised:
                    tasks[t.section_id] = t
                    self.tracer.event(
                        LEAD,
                        "revision_requested",
                        section_id=t.section_id,
                        revision=t.revision,
                        issues=len(t.feedback),
                        excluded_chunks=t.excluded_chunks,
                    )
                for new in await self.dispatch(revised):
                    old = drafts[new.section_id]
                    if new.status == "failed" and old.status == "ok":
                        # Keep the earlier draft; its issues are handled at assembly.
                        self.tracer.event(LEAD, "kept_previous_draft", section_id=new.section_id)
                        continue
                    drafts[new.section_id] = new

            final_reviews = {r.section_id: r for r in all_reviews[-1]}
            ordered = [drafts[t.section_id] for t in plan.tasks]
            response = await self._assemble(rfp, plan, ordered, final_reviews, rounds)
        return RunResult(
            response=response, first_drafts=first_drafts, final_drafts=ordered, reviews=all_reviews
        )

    def _revision_task(
        self, task: SectionTask, review: SectionReview, revision: int
    ) -> SectionTask:
        excluded = list(task.excluded_chunks)
        for issue in review.issues:
            if issue.kind == ReviewIssueKind.INCONSISTENT and issue.chunk_id:
                if issue.chunk_id not in excluded:
                    excluded.append(issue.chunk_id)
        return task.model_copy(
            update={
                "task_id": f"{task.section_id}-r{revision}",
                "revision": revision,
                "feedback": review.issues,
                "excluded_chunks": excluded,
            }
        )

    # -------------------------------------------------------------- assemble

    async def _assemble(
        self,
        rfp: RfpDocument,
        plan: Plan,
        drafts: list[SectionDraft],
        reviews: dict[str, SectionReview],
        rounds: list[RoundStats],
    ) -> FinalResponse:
        async with self.tracer.span(LEAD, "assemble"):
            open_items: list[str] = []
            sections: list[FinalSection] = []
            matrix: list[ComplianceRow] = []
            for task, draft in zip(plan.tasks, drafts):
                review = reviews[task.section_id]
                bad = {
                    (i.requirement_id, i.statement)
                    for i in review.issues
                    if i.kind in _STATEMENT_ISSUES
                }
                for i in review.issues:
                    if i.kind in _STATEMENT_ISSUES and i.statement:
                        open_items.append(
                            f"{i.requirement_id}: removed a statement that failed "
                            f'review ({i.kind.value}): "{i.statement}"'
                        )
                answers = []
                for req in task.requirements:
                    ans = draft.answer_for(req.id) if draft.status == "ok" else None
                    kept = [
                        s for s in (ans.statements if ans else []) if (req.id, s.text) not in bad
                    ]
                    status, note = _status(ans, kept, draft)
                    if status == ComplianceStatus.COMPLY and self._only_past_responses(kept):
                        status = ComplianceStatus.PARTIAL
                        note = (
                            "Only a past response supports this; confirm it is still "
                            "current before submission."
                        )
                    if status in (
                        ComplianceStatus.NO_EVIDENCE,
                        ComplianceStatus.NON_COMPLY,
                        ComplianceStatus.PARTIAL,
                    ):
                        open_items.append(
                            f"{req.id} ({req.priority.value.upper()}): "
                            f"{status.label}. {note}".strip()
                        )
                    answers.append(FinalAnswer(requirement=req, status=status, statements=kept))
                    matrix.append(
                        ComplianceRow(
                            requirement_id=req.id,
                            section_id=req.section_id,
                            priority=req.priority,
                            requirement=req.text,
                            status=status,
                            note=note,
                            citations=sorted({c for s in kept for c in s.citations}),
                        )
                    )
                sections.append(
                    FinalSection(
                        section_id=task.section_id, title=task.section_title, answers=answers
                    )
                )

            summary = await self._executive_summary(rfp, sections, matrix)
            sources = self._sources(summary, sections)
        self.tracer.event(
            LEAD,
            "assembled",
            requirements=len(matrix),
            status=dict(Counter(r.status.value for r in matrix)),
            open_items=len(open_items),
        )
        return FinalResponse(
            run_id=self.tracer.run_id,
            rfp_title=rfp.title,
            rfp_path=rfp.source_path,
            provider=self.provider.name,
            model=self.provider.model,
            executive_summary=summary,
            sections=sections,
            matrix=matrix,
            sources=sources,
            open_items=open_items,
            rounds=rounds,
        )

    async def _executive_summary(
        self, rfp: RfpDocument, sections: list[FinalSection], matrix: list[ComplianceRow]
    ) -> ExecutiveSummary:
        counts = Counter(r.status for r in matrix)
        must = [r for r in matrix if r.priority.value == "must"]
        must_ok = sum(r.status == ComplianceStatus.COMPLY for r in must)
        overview = (
            f'Nimbus Compute responds to {len(matrix)} requirements in "{rfp.title}". '
            f"We comply with {counts[ComplianceStatus.COMPLY]}, partially comply with "
            f"{counts[ComplianceStatus.PARTIAL]}, do not comply with "
            f"{counts[ComplianceStatus.NON_COMPLY]}, and {counts[ComplianceStatus.NO_EVIDENCE]} "
            f"need confirmation from a subject-matter expert. {must_ok} of {len(must)} mandatory "
            "requirements are fully met."
        )
        spec = [
            {
                "title": s.title,
                "answers": [
                    {
                        "requirement_id": a.requirement.id,
                        "priority": a.requirement.priority.value,
                        "status": a.status.value,
                        "statements": [st.model_dump() for st in a.statements],
                    }
                    for a in s.answers
                ],
            }
            for s in sections
        ]
        highlights: list[Statement] = []
        try:
            payload = await call_json(
                self.provider,
                LLMRequest(
                    task="executive_summary",
                    system=prompts.SUMMARY_SYSTEM,
                    user=prompts.summary_user(rfp.title, spec),
                    payload={"sections": spec},
                ),
                SummaryPayload,
                self.tracer,
                LEAD,
                retries=self.retries,
                backoff_s=self.backoff_s,
            )
            for h in payload.highlights[:5]:
                cites = [c for c in h.citations if self.index.get(c)]
                if cites and any(
                    [(await self.reviewer.supports(h.text, c)).supported for c in cites]
                ):
                    highlights.append(Statement(text=h.text, citations=cites))
                else:
                    self.tracer.event(LEAD, "summary_highlight_dropped", text=h.text)
        except AgentError as exc:
            self.tracer.event(LEAD, "summary_failed", error=str(exc))
        return ExecutiveSummary(overview=overview, highlights=highlights)

    def _only_past_responses(self, statements: list[Statement]) -> bool:
        cited = [self.index.get(c) for s in statements for c in s.citations]
        return bool(cited) and all(c is not None and c.authority < 2 for c in cited)

    def _sources(self, summary: ExecutiveSummary, sections: list[FinalSection]) -> list[SourceRef]:
        order: list[str] = []
        for st in summary.highlights + [
            s for sec in sections for a in sec.answers for s in a.statements
        ]:
            for c in st.citations:
                if c not in order:
                    order.append(c)
        refs = []
        for n, cid in enumerate(order, start=1):
            chunk = self.index.get(cid)
            assert chunk is not None
            refs.append(
                SourceRef(
                    number=n,
                    chunk_id=cid,
                    doc_title=chunk.doc_title,
                    heading=chunk.heading,
                    source_path=chunk.source_path,
                    source_type=chunk.source_type,
                )
            )
        return refs


def _status(ans, kept: list[Statement], draft: SectionDraft) -> tuple[ComplianceStatus, str]:
    if draft.status == "failed":
        return ComplianceStatus.NO_EVIDENCE, f"Writer failed ({draft.error}); answer manually."
    if ans is None:
        return ComplianceStatus.NO_EVIDENCE, "Not answered by the writer after revisions."
    if ans.stance == Stance.NO_EVIDENCE:
        return ComplianceStatus.NO_EVIDENCE, "The knowledge base has no evidence for this."
    if not kept:
        return ComplianceStatus.NO_EVIDENCE, "All supporting statements failed review."
    if ans.stance == Stance.PARTIAL:
        return ComplianceStatus.PARTIAL, "Evidence shows a limitation or a roadmap item."
    if ans.stance == Stance.NON_COMPLY:
        return ComplianceStatus.NON_COMPLY, "Evidence states this is not offered."
    return ComplianceStatus.COMPLY, ""


__all__ = ["LeadAgent", "ReviewIssue"]
