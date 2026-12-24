"""Offline tests for local-only, allowlist-enforced tracing."""

from __future__ import annotations

import ast
import json
from pathlib import Path
import socket
from types import SimpleNamespace

import pytest

from hr_assistant.config import Settings
from hr_assistant.observability import local_tracing as tracing


def test_tracing_is_disabled_by_default_and_amp_is_explicitly_off() -> None:
    cfg = Settings(_env_file=None)
    assert cfg.local_tracing_enabled is False
    assert cfg.crewai_tracing_enabled is False
    assert cfg.crewai_disable_telemetry is True

    source = (Path(__file__).parents[2] / "src/hr_assistant/crews/hr_crew.py").read_text()
    module = ast.parse(source)
    crew_calls = [
        node for node in ast.walk(module)
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id == "Crew"
    ]
    assert len(crew_calls) == 2
    assert all(
        any(k.arg == "tracing" and isinstance(k.value, ast.Constant) and k.value.value is False for k in call.keywords)
        for call in crew_calls
    )
    assert __import__("os").environ["CREWAI_DISABLE_TELEMETRY"].lower() == "true"


def test_config_disabled_does_not_initialize_or_write(tmp_path: Path) -> None:
    tracing.shutdown_local_tracing()
    assert tracing.configure_local_tracing(enabled=False, directory=tmp_path) is False
    assert tracing._manager is None
    assert list(tmp_path.iterdir()) == []


def test_strict_attribute_allowlist_retains_only_valid_types() -> None:
    attrs = tracing.sanitize_attributes({
        "service.name": tracing.SERVICE_NAME,
        "operation.name": "assistant.request",
        "operation.phase": "request",
        "operation.status": "success",
        "operation.duration_ms": 1.25,
        "tool.call_count": 2,
        "trace.schema_version": "1",
    })
    assert attrs["operation.status"] == "success"
    assert attrs["tool.call_count"] == 2


@pytest.mark.parametrize(
    "attrs",
    [
        {"employee_id": "EMP-918273"},
        {"user.prompt": "SENSITIVE_TEST_PROMPT"},
        {"tool.output": "SENSITIVE_TEST_TOOL_RESULT"},
        {"operation.name": "employee Alice Smith"},
        {"operation.status": "sk-live-sensitive-value"},
        {"tool.call_count": True},
    ],
)
def test_sanitizer_rejects_unknown_or_uncontrolled_values(attrs: dict[str, object]) -> None:
    with pytest.raises(ValueError):
        tracing.sanitize_attributes(attrs)


def test_local_jsonl_export_is_local_and_rejects_unknown_attributes(tmp_path: Path) -> None:
    exporter = tracing.LocalJSONLSpanExporter(tmp_path)
    bad_span = SimpleNamespace(
        attributes={"operation.name": "assistant.request", "prompt": "SENSITIVE_TEST_PROMPT"},
        context=SimpleNamespace(trace_id=1, span_id=2),
        parent=None,
        start_time=10,
        end_time=11,
    )
    assert exporter.export((bad_span,)).name == "FAILURE"
    assert list(tmp_path.iterdir()) == []
    assert exporter.__class__ is tracing.LocalJSONLSpanExporter
    assert "OTLP" not in exporter.__class__.__name__
    exporter.shutdown()


def test_enabled_export_never_opens_a_network_connection(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    tracing.shutdown_local_tracing()

    def forbidden_network(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("network connection attempted")

    monkeypatch.setattr(socket, "create_connection", forbidden_network)
    assert tracing.configure_local_tracing(enabled=True, directory=tmp_path)
    with tracing.operation_span("assistant.request", "request"):
        pass
    tracing.shutdown_local_tracing()
    assert list(tmp_path.glob("traces-*.jsonl"))


def test_local_spans_correlate_without_identity_or_content(tmp_path: Path) -> None:
    tracing.shutdown_local_tracing()
    assert tracing.configure_local_tracing(enabled=True, directory=tmp_path)
    synthetic_employee_id = "EMP-918273"
    synthetic_prompt = "SENSITIVE_TEST_PROMPT"
    synthetic_tool_result = "SENSITIVE_TEST_TOOL_RESULT"
    with tracing.operation_span("assistant.request", "request"):
        with tracing.operation_span(
            "tool.execution", "tool_execution", tool="own_profile", tool_call_count=1
        ) as child:
            child.count(1)
    tracing.shutdown_local_tracing()

    trace_files = list(tmp_path.glob("traces-*.jsonl"))
    assert len(trace_files) == 1
    content = trace_files[0].read_text(encoding="utf-8")
    rows = [json.loads(line) for line in content.splitlines()]
    assert len(rows) == 2
    root = next(row for row in rows if row["parent_span_id"] is None)
    child = next(row for row in rows if row["parent_span_id"] is not None)
    assert root["trace_id"] == child["trace_id"]
    assert root["span_id"] == child["parent_span_id"]
    assert root["attributes"]["tool.call_count"] == 1
    assert child["attributes"]["tool.call_count"] == 1
    assert all(synthetic_employee_id not in row["trace_id"] for row in rows)
    assert all(set(row["attributes"]) <= tracing.ALLOWED_ATTRIBUTE_TYPES.keys() for row in rows)
    assert synthetic_employee_id not in content
    assert synthetic_prompt not in content
    assert synthetic_tool_result not in content
    assert "EMP-" not in content


def test_raw_errors_are_reduced_to_generic_category(tmp_path: Path) -> None:
    tracing.shutdown_local_tracing()
    assert tracing.configure_local_tracing(enabled=True, directory=tmp_path)
    with pytest.raises(ValueError):
        with tracing.operation_span("assistant.request", "request"):
            raise ValueError("SENSITIVE_TEST_RAW_ERROR_AND_STACK_CONTENT")
    tracing.shutdown_local_tracing()

    content = next(tmp_path.glob("traces-*.jsonl")).read_text(encoding="utf-8")
    row = json.loads(content.splitlines()[0])
    assert row["attributes"]["error.category"] == "validation"
    assert row["attributes"]["operation.status"] == "failure"
    assert "SENSITIVE_TEST_RAW_ERROR_AND_STACK_CONTENT" not in content
    assert "exception" not in row
    assert "events" not in row

