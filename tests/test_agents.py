"""Agent-level tests: reviewer checks, writer research, stub behaviour."""

import json

from conftest import BANK_RFP

from rfp_responder.agents import Reviewer, WriterAgent
from rfp_responder.models import (
    RequirementAnswer,
    ReviewIssueKind,
    SectionDraft,
    SectionTask,
    Stance,
    Statement,
)
from rfp_responder.parsing import parse_rfp
from rfp_responder.providers import LLMRequest
from rfp_responder.providers.stub import FLUFF
from rfp_responder.trace import Tracer


def _task(section_id="S5", index_=3):
    doc = parse_rfp(BANK_RFP)
    sec = next(s for s in doc.sections if s.id == section_id)
    return SectionTask(
        task_id=f"{section_id}-r0",
        section_id=section_id,
        section_title=sec.title,
        requirements=sec.requirements,
        section_index=index_,
    )


def _draft(task, answers):
    return SectionDraft(
        task_id=task.task_id, section_id=task.section_id, revision=0, writer="w", answers=answers
    )


async def test_reviewer_flags_each_problem_kind(index):
    task = _task()
    reqs = task.requirements
    answers = [
        RequirementAnswer(
            requirement_id=reqs[0].id,
            stance=Stance.COMPLY,
            statements=[
                Statement(
                    text="Nimbus Compute holds a SOC 2 Type II report covering security, "
                    "availability and confidentiality, renewed annually.",
                    citations=["compliance-certifications#1"],
                ),
                Statement(text=FLUFF, citations=[]),
            ],
        ),
        RequirementAnswer(
            requirement_id=reqs[1].id,
            stance=Stance.COMPLY,
            statements=[
                Statement(
                    text="Dedicated endpoints carry a 99.99% availability SLA.",
                    citations=["sla-support#1"],
                ),
            ],
        ),
        RequirementAnswer(
            requirement_id=reqs[2].id,
            stance=Stance.COMPLY,
            statements=[
                Statement(text="RPO is one hour.", citations=["made-up#9"]),
            ],
        ),
    ]
    review = await Reviewer(index, Tracer("t")).review_section(_draft(task, answers), task)
    kinds = {i.kind for i in review.issues}
    assert ReviewIssueKind.UNCITED in kinds
    assert ReviewIssueKind.UNSUPPORTED in kinds  # 99.99% is not in the chunk
    assert ReviewIssueKind.UNKNOWN_CITATION in kinds
    assert ReviewIssueKind.UNCOVERED in kinds
    missing = [i for i in review.issues if i.kind == ReviewIssueKind.MISSING_REQUIREMENT]
    assert {i.requirement_id for i in missing} == {r.id for r in reqs[3:]}
    assert not review.passed


def test_consistency_flags_the_less_authoritative_source(index):
    task = _task()
    answers = [
        RequirementAnswer(
            requirement_id="HB-CMP-02",
            stance=Stance.COMPLY,
            statements=[
                Statement(
                    text="Dedicated inference endpoints and dedicated GPU clusters carry a 99.95% "
                    "monthly availability SLA.",
                    citations=["sla-support#1"],
                ),
                Statement(
                    text="Nimbus commits to a 99.9% monthly availability SLA for dedicated "
                    "inference endpoints.",
                    citations=["2024-insurer-llm-platform#1"],
                ),
            ],
        )
    ]
    issues = Reviewer(index, Tracer("t")).consistency([_draft(task, answers)])
    assert len(issues) == 1
    assert issues[0].kind == ReviewIssueKind.INCONSISTENT
    assert issues[0].chunk_id == "2024-insurer-llm-platform#1"
    assert "99.95" in issues[0].message


def test_writer_research_maps_evidence_per_requirement(index, stub):
    task = _task("S4", 2)
    writer = WriterAgent("writer:S4", stub, index, Tracer("t"))
    evidence, by_req = writer.research(task)
    assert set(by_req) == {r.id for r in task.requirements}
    assert "security-overview#2" in by_req["HB-SEC-02"]
    ids = {e.chunk_id for e in evidence}
    assert all(set(v) <= ids for v in by_req.values())


def test_writer_research_honours_excluded_chunks(index, stub):
    task = _task().model_copy(update={"excluded_chunks": ["2024-insurer-llm-platform#1"]})
    evidence, _ = WriterAgent("w", stub, index, Tracer("t")).research(task)
    assert "2024-insurer-llm-platform#1" not in {e.chunk_id for e in evidence}


async def _stub_draft(stub, index, revision):
    task = _task("S3", 1).model_copy(update={"revision": revision})
    writer = WriterAgent("w", stub, index, Tracer("t"))
    return await writer.run(task)


async def test_stub_injects_flaws_only_on_first_draft(index, stub):
    first = await _stub_draft(stub, index, 0)
    texts = [s.text for a in first.answers for s in a.statements]
    assert FLUFF in texts
    revised = await _stub_draft(stub, index, 1)
    assert FLUFF not in [s.text for a in revised.answers for s in a.statements]
    assert all(s.citations for a in revised.answers for s in a.statements)


async def test_stub_is_deterministic(index, stub):
    a = await _stub_draft(stub, index, 1)
    b = await _stub_draft(stub, index, 1)
    assert a.answers == b.answers


async def test_stub_judge(stub):
    async def judge(claim, passage):
        req = LLMRequest(
            task="judge_support", system="", user="", payload={"claim": claim, "passage": passage}
        )
        return json.loads((await stub.complete(req)).text)["supported"]

    passage = "All customer data is encrypted at rest with AES-256."
    assert await judge("Customer data is encrypted at rest with AES-256.", passage)
    assert not await judge("Customer data is encrypted with AES-128.", passage)
    assert not await judge("Nimbus is certified to ISO 42001.", passage)
