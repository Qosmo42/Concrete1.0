import json

from conftest import BANK_RFP, ROOT
from typer.testing import CliRunner

from rfp_responder.agents import LeadAgent
from rfp_responder.cli import app
from rfp_responder.evaluation import evaluate_run, load_gold, make_judge
from rfp_responder.parsing import parse_rfp
from rfp_responder.providers import RecordingProvider, ReplayProvider, StubProvider, get_provider
from rfp_responder.trace import Tracer

runner = CliRunner()


async def test_eval_metrics_on_bank_rfp(index, stub):
    result = await LeadAgent(stub, index, Tracer("t")).run(parse_rfp(BANK_RFP))
    m = await evaluate_run(
        result, index, make_judge("stub"), load_gold(ROOT / "evals" / "gold", BANK_RFP)
    )
    assert m.requirement_coverage >= 0.9
    assert m.citation_precision >= 0.9
    assert m.unsupported_claim_rate <= 0.05
    assert m.false_compliance == 0
    # the critique loop is what removes the first-draft problems
    assert m.first_draft_unsupported_rate > m.unsupported_claim_rate


def test_llm_judge_needs_live_provider():
    import pytest

    with pytest.raises(ValueError):
        make_judge("llm", StubProvider())


def test_missing_key_falls_back_to_stub(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    assert get_provider().name == "stub"
    monkeypatch.setenv("RFP_STRICT_PROVIDER", "1")
    import pytest

    from rfp_responder.providers import ProviderError

    with pytest.raises(ProviderError):
        get_provider()


async def test_record_and_replay_round_trip(tmp_path, index):
    cassette = tmp_path / "cassette.jsonl"
    recorder = RecordingProvider(StubProvider(), cassette)
    first = await LeadAgent(recorder, index, Tracer("a")).run(parse_rfp(BANK_RFP))
    replay = ReplayProvider(cassette)
    second = await LeadAgent(replay, index, Tracer("b"), judge="lexical").run(parse_rfp(BANK_RFP))
    assert first.response.matrix == second.response.matrix


def test_cli_parse():
    res = runner.invoke(app, ["parse", str(BANK_RFP), "--json"])
    assert res.exit_code == 0, res.output
    assert len(json.loads(res.output)["sections"]) == 6


def test_cli_respond_and_trace(tmp_path, monkeypatch):
    monkeypatch.chdir(ROOT)
    out = tmp_path / "bank"
    res = runner.invoke(
        app,
        ["respond", str(BANK_RFP), "--provider", "stub", "--out", str(out), "--stub-latency", "0"],
    )
    assert res.exit_code == 0, res.output
    assert (out / "response.md").exists()
    res = runner.invoke(app, ["trace", str(out / "trace.jsonl")])
    assert res.exit_code == 0 and "writer:S2" in res.output


def test_cli_eval_passes_offline(tmp_path, monkeypatch):
    monkeypatch.chdir(ROOT)
    monkeypatch.setenv("LLM_PROVIDER", "stub")
    report = tmp_path / "report.md"
    res = runner.invoke(app, ["eval", "--report", str(report)])
    assert res.exit_code == 0, res.output
    assert "PASS" in res.output
    assert "harbourline-bank-private-llm-rfp" in report.read_text()


def test_cli_eval_fails_below_threshold(tmp_path, monkeypatch):
    monkeypatch.chdir(ROOT)
    monkeypatch.setenv("LLM_PROVIDER", "stub")
    res = runner.invoke(app, ["eval", "--report", str(tmp_path / "r.md"), "--min-coverage", "1.01"])
    assert res.exit_code == 1
