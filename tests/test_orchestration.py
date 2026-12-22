"""End-to-end tests of the lead agent: loop, concurrency, failure handling."""

import asyncio
import json

import pytest
from conftest import BANK_RFP, RFI

from rfp_responder.agents import LeadAgent
from rfp_responder.models import ComplianceStatus
from rfp_responder.parsing import parse_rfp
from rfp_responder.pipeline import respond
from rfp_responder.providers import LLMResponse, Provider, StubProvider
from rfp_responder.providers.stub import FLUFF
from rfp_responder.trace import Tracer, render_mermaid, render_timeline, spans


def _lead(provider, index, **kw):
    kw.setdefault("backoff_s", 0.0)
    return LeadAgent(provider, index, Tracer("test"), **kw)


async def test_full_run_bank_rfp(index, stub):
    result = await _lead(stub, index).run(parse_rfp(BANK_RFP))
    resp = result.response
    status = {r.requirement_id: r.status for r in resp.matrix}
    assert len(status) == 23
    assert status["HB-SEC-02"] == ComplianceStatus.COMPLY
    assert status["HB-DEP-04"] == ComplianceStatus.NON_COMPLY  # no on-prem offering
    assert status["HB-CMP-06"] == ComplianceStatus.PARTIAL  # ISO 42001 only planned
    # every final statement is cited and listed in the sources
    source_ids = {s.chunk_id for s in resp.sources}
    for sec in resp.sections:
        for ans in sec.answers:
            for st in ans.statements:
                assert st.citations and set(st.citations) <= source_ids
                assert st.text != FLUFF
    assert resp.executive_summary.highlights


async def test_critique_loop_fixes_first_draft_problems(index, stub):
    result = await _lead(stub, index).run(parse_rfp(BANK_RFP))
    rounds = result.response.rounds
    assert rounds[0].issues_by_kind.get("uncited", 0) >= 1
    assert rounds[0].issues_by_kind.get("unsupported", 0) >= 1
    assert rounds[0].issues_by_kind.get("missing_requirement", 0) >= 1
    # the stale 99.9% SLA from a 2024 past response is caught and revised away
    assert rounds[0].issues_by_kind.get("inconsistent", 0) == 1
    assert rounds[0].sent_back
    assert rounds[-1].issues_by_kind == {}
    cmp02 = next(r for r in result.response.matrix if r.requirement_id == "HB-CMP-02")
    assert "2024-insurer-llm-platform#1" not in cmp02.citations


async def test_without_revisions_the_lead_strips_bad_statements(index, stub):
    result = await _lead(stub, index, max_revisions=0).run(parse_rfp(BANK_RFP))
    resp = result.response
    assert len(resp.rounds) == 1 and resp.rounds[0].sent_back == []
    texts = [s.text for sec in resp.sections for a in sec.answers for s in a.statements]
    assert FLUFF not in texts
    assert any("failed review" in item for item in resp.open_items)
    # the requirement the first draft skipped is reported, not silently passed
    skipped = next(r for r in resp.matrix if r.requirement_id == "HB-SEC-06")
    assert skipped.status == ComplianceStatus.NO_EVIDENCE


async def test_runs_are_deterministic(index):
    a = await _lead(StubProvider(), index).run(parse_rfp(RFI))
    b = await _lead(StubProvider(), index).run(parse_rfp(RFI))
    assert a.response.matrix == b.response.matrix


async def test_concurrency_is_bounded(index):
    lead = _lead(StubProvider(latency_scale=0.3), index, max_concurrency=2)
    await lead.run(parse_rfp(BANK_RFP))
    drafts = [
        s
        for s in spans(lead.tracer.events)
        if s["agent"].startswith("writer:") and s["label"].startswith("draft")
    ]
    assert len(drafts) >= 5
    peak = max(sum(1 for o in drafts if o["start"] <= d["start"] < o["end"]) for d in drafts)
    assert 2 <= peak <= 2


class FlakyProvider(Provider):
    """Wraps the stub and misbehaves on chosen calls."""

    name = "flaky"

    def __init__(self, fail_sections=(), transient=0, bad_json=0, fail_plan=False):
        super().__init__("flaky")
        self.inner = StubProvider()
        self.fail_sections = set(fail_sections)
        self.transient = transient
        self.bad_json = bad_json
        self.fail_plan = fail_plan
        self.calls = 0

    async def complete(self, request):
        self.calls += 1
        if request.task == "plan" and self.fail_plan:
            raise ConnectionError("planner down")
        if request.task == "draft_section":
            if request.payload["section_id"] in self.fail_sections:
                raise TimeoutError("upstream timeout")
            if self.transient > 0:
                self.transient -= 1
                raise ConnectionError("rate limited")
            if self.bad_json > 0:
                self.bad_json -= 1
                return LLMResponse(
                    text="Sure! Here is the draft: {not json",
                    provider="flaky",
                    model="flaky",
                    latency_ms=1,
                )
        return await self.inner.complete(request)


async def test_failed_writer_degrades_gracefully(index):
    lead = _lead(FlakyProvider(fail_sections={"S3"}), index, judge="lexical", retries=1)
    resp = (await lead.run(parse_rfp(BANK_RFP))).response
    s3 = [r for r in resp.matrix if r.section_id == "S3"]
    assert s3 and all(r.status == ComplianceStatus.NO_EVIDENCE for r in s3)
    assert all("Writer failed" in r.note for r in s3)
    others = [r for r in resp.matrix if r.section_id != "S3"]
    assert any(r.status == ComplianceStatus.COMPLY for r in others)
    assert any(e["event"] == "writer_failed" for e in lead.tracer.events)


async def test_transient_errors_and_bad_json_are_retried(index):
    provider = FlakyProvider(transient=2, bad_json=1)
    lead = _lead(provider, index, judge="lexical", retries=2)
    resp = (await lead.run(parse_rfp(RFI))).response
    assert all(
        r.status != ComplianceStatus.NO_EVIDENCE or r.requirement_id == "RS-COM-03"
        for r in resp.matrix
        if r.requirement_id != "RS-COM-03"
    )
    events = [e["event"] for e in lead.tracer.events]
    assert events.count("llm_error") == 2
    assert events.count("llm_invalid_output") == 1


async def test_plan_failure_falls_back_to_requirement_queries(index):
    lead = _lead(FlakyProvider(fail_plan=True), index, judge="lexical", retries=0)
    resp = (await lead.run(parse_rfp(RFI))).response
    assert any(e["event"] == "plan_fallback" for e in lead.tracer.events)
    assert sum(r.status == ComplianceStatus.COMPLY for r in resp.matrix) >= 8


async def test_writer_timeout(index):
    class Slow(StubProvider):
        async def complete(self, request):
            if request.task == "draft_section":
                await asyncio.sleep(5)
            return await super().complete(request)

    lead = _lead(Slow(), index, writer_timeout_s=0.05, max_revisions=0)
    resp = (await lead.run(parse_rfp(RFI))).response
    assert all(r.status == ComplianceStatus.NO_EVIDENCE for r in resp.matrix)
    assert any(e.get("error") == "timeout" for e in lead.tracer.events)


async def test_pipeline_writes_outputs_and_trace(tmp_path, index, stub):
    art = await respond(BANK_RFP, index, stub, tmp_path)
    for key in ("markdown", "matrix", "json", "trace", "timeline"):
        assert art.paths[key].exists()
    md = art.paths["markdown"].read_text()
    assert "## Compliance matrix" in md and "## Sources" in md
    data = json.loads(art.paths["json"].read_text())
    assert len(data["matrix"]) == 23
    events = [json.loads(line) for line in art.paths["trace"].read_text().splitlines()]
    assert {e["agent"] for e in events} >= {"lead", "writer:S2"}
    assert "writer:S2" in render_timeline(events)
    assert render_mermaid(events).startswith("gantt")


@pytest.mark.parametrize("rfp", [BANK_RFP, RFI])
async def test_matrix_covers_every_parsed_requirement(index, stub, rfp):
    doc = parse_rfp(rfp)
    resp = (await _lead(stub, index).run(doc)).response
    assert [r.requirement_id for r in resp.matrix] == [r.id for r in doc.requirements]
