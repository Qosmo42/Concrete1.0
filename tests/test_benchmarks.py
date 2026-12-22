"""Check evaluation methods independently from paid API requests."""

import json

import pytest

from benchmarks.run_benchmarks import (
    ROOT, grounding_pass, language_pass, normalize_words, percentile, summary_row,
    unknown_pass, word_error_rate, write_results,
)
from vpa.sample_faq import FACTS


def test_golden_suite_coverage():
    golden = json.loads((ROOT / "golden.json").read_text())
    assert len(golden["grounding"]) >= 12
    assert {case["id"] for case in golden["grounding"]} <= FACTS.keys()
    assert len(golden["hallucination"]) >= 5
    assert len(golden["web"]) >= 4
    assert len(golden["escalation"]) >= 4
    assert len(golden["normal_escalation_ids"]) >= 4
    assert len(golden["multilingual"]) >= 5
    assert len(golden["speech"]) >= 10
    fee = next(case for case in golden["grounding"] if case["id"] == "processing_fee")
    assert grounding_pass("Zero point five zero percent plus applicable taxes.", fee["patterns"])
    assert not grounding_pass("Zero point seven five percent plus applicable taxes.", fee["patterns"])


def test_all_grounding_patterns_are_required():
    patterns = [r"\b5\b", r"\b30\b"]
    assert grounding_pass("5 to 30 years", patterns)
    assert not grounding_pass("5 to 40 years", patterns)
    assert not grounding_pass("15 to 30 years", patterns)


def test_unknown_heuristic():
    assert unknown_pass("The PDF does not specify the late fee.")
    assert not unknown_pass("The PDF does not specify the late fee, but it is 500 rupees.")
    assert not unknown_pass("The late fee is high.")


@pytest.mark.parametrize("answer,language,expected", [
    ("लोन की अवधि पाँच साल है।", "Hindi", True),
    ("The loan tenure is five years.", "Hindi", False),
    ("Minimum tenure paanch saal hai.", "Hinglish", True),
    ("Minimum tenure is five years.", "Hinglish", False),
])
def test_language_scoring(answer, language, expected):
    assert language_pass(answer, language) is expected


def test_word_error_rate_and_normalization():
    assert normalize_words("Hello, WORLD!") == ["hello", "world"]
    assert normalize_words("मुझे लोन चाहिए।") == ["मुझे", "लोन", "चाहिए"]
    assert word_error_rate("मुझे लोन चाहिए।", "मुझे लोन चाहिए") == 0
    assert word_error_rate("one two three four", "one two four") == 0.25


def test_percentile_interpolation():
    assert percentile([10, 20, 30, 40], 0.5) == 25
    assert percentile([10, 20, 30, 40], 0.95) == 38.5
    assert percentile([], 0.95) is None


def test_blocked_cases_not_scored():
    row = summary_row("web", [{"status": "blocked"}] * 4)
    assert row["total"] == 0
    assert row["planned"] == 4
    assert row["pass_rate"] is None
    row = summary_row("mixed", [{"status": "pass"}, {"status": "error"}, {"status": "blocked"}])
    assert row["pass_rate"] == 0.5
    assert row["errors"] == 1


def test_output_files(tmp_path):
    data = {
        "run_at": "2026-12-20T00:00:00+00:00",
        "models": {"llm": "gemini-3.5-flash-lite"},
        "summary": [summary_row("Web search on", [{"status": "blocked"}])],
        "mean_wer": 0.1,
        "voice_turns_completed": 10,
        "voice_turns_planned": 10,
        "latency_ms": {"total": {"samples": 10, "p50": 100, "p95": 200}},
        "methodology": ["test"],
        "cases": [{"category": "Web search on", "id": "sample", "status": "blocked", "reason": "not configured"}],
    }
    write_results(data, tmp_path)
    assert json.loads((tmp_path / "latest.json").read_text()) == data
    assert "Blocked" in (tmp_path / "latest.md").read_text()


def test_retry_rescores_original_answer_and_only_retries_errors(monkeypatch):
    from unittest.mock import Mock
    from vpa.agent import AgentResult
    from benchmarks import run_benchmarks as bench

    client = Mock()
    client.reply.return_value = AgentResult(
        spoken_text="Escalation recorded.",
        display_text="Escalation recorded.",
        sources=[],
        tools_called=["escalate_to_human"],
        llm_ms=123,
        language="English",
        escalated=True,
    )
    monkeypatch.setattr(bench, "VoiceAgent", Mock(return_value=client))
    golden = json.loads((ROOT / "golden.json").read_text())
    previous = {
        "run_at": "2026-12-20T00:00:00+00:00",
        "summary": [],
        "cases": [
            {"id": "processing_fee", "category": "PDF grounding", "status": "fail",
             "answer": "Zero point five zero percent plus applicable taxes."},
            {"id": "human", "category": "Escalation (requested)", "status": "error",
             "error": "ClientError (HTTP 429)"},
        ],
    }
    result = bench.retry_errors(golden, previous, delay=0)
    assert [case["status"] for case in result["cases"]] == ["pass", "pass"]
    assert result["recovery"]["rescored_cases"] == 1
    assert result["recovery"]["retried_errors"] == 1
    assert result["recovery"]["recovered_errors"] == 1
    client.reply.assert_called_once()
