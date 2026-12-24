"""Privacy-first, local-only OpenTelemetry tracing for safe lifecycle metadata."""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import threading
from time import perf_counter_ns
from types import MappingProxyType
from typing import Any, Iterator, Mapping

try:
    from opentelemetry.sdk.trace import ReadableSpan, TracerProvider
    from opentelemetry.sdk.trace.export import SpanExporter, SpanExportResult, SimpleSpanProcessor
except ImportError:  # The application remains usable if its optional tracer is unavailable.
    ReadableSpan = Any  # type: ignore[misc,assignment]
    TracerProvider = None  # type: ignore[assignment]
    SpanExporter = object  # type: ignore[assignment,misc]
    SpanExportResult = None  # type: ignore[assignment]
    SimpleSpanProcessor = None  # type: ignore[assignment]


SERVICE_NAME = "deccan-hr-assistant-crewai"
SCHEMA_VERSION = "1"
ALLOWED_ATTRIBUTE_TYPES: Mapping[str, type] = MappingProxyType({
    "service.name": str,
    "operation.name": str,
    "operation.phase": str,
    "agent.name": str,
    "task.name": str,
    "operation.status": str,
    "operation.duration_ms": float,
    "error.category": str,
    "tool.name": str,
    "tool.call_count": int,
    "result.record_count": int,
    "trace.schema_version": str,
})
ALLOWED_VALUES: Mapping[str, frozenset[str]] = MappingProxyType({
    "service.name": frozenset({SERVICE_NAME}),
    "operation.name": frozenset({
        "assistant.request", "assistant.preflight", "assistant.validation",
        "crew.classification", "crew.execution", "tool.execution",
    }),
    "operation.phase": frozenset({
        "request", "preflight", "classification", "execution", "validation", "tool_execution",
    }),
    "agent.name": frozenset({
        "HR Request Classifier", "HR Policy Researcher", "HR Data Analyst",
        "HR Response Coordinator", "HR Response Validator",
    }),
    "task.name": frozenset({
        "classification", "policy_research", "data_analysis",
        "response_coordination", "response_validation",
    }),
    "operation.status": frozenset({"success", "failure", "blocked"}),
    "error.category": frozenset({"authorization", "validation", "dependency", "internal"}),
    "tool.name": frozenset({
        "handbook_search", "policy_id_lookup", "own_profile", "own_latest_payslip",
        "own_leave_balance", "leave_balance", "own_leave_history", "leave_application_history",
        "employee_directory", "expense_claim_status", "employee_profile",
        "manager_direct_report_directory", "manager_pending_leave", "manager_training_status",
        "hr_admin_training_records", "hr_admin_performance_ratings",
    }),
    "trace.schema_version": frozenset({SCHEMA_VERSION}),
})


def sanitize_attributes(attributes: Mapping[str, object]) -> dict[str, str | int | float]:
    """Validate a strict allowlist. Unknown keys and values are rejected, never redacted."""
    unknown = set(attributes) - set(ALLOWED_ATTRIBUTE_TYPES)
    if unknown:
        raise ValueError("Unknown trace attribute")
    clean: dict[str, str | int | float] = {}
    for key, value in attributes.items():
        expected = ALLOWED_ATTRIBUTE_TYPES[key]
        if type(value) is not expected:
            raise ValueError("Invalid trace attribute type")
        if expected is str and value not in ALLOWED_VALUES.get(key, frozenset()):
            raise ValueError("Invalid trace attribute value")
        if key == "operation.duration_ms" and (value < 0 or value > 86_400_000):
            raise ValueError("Invalid trace duration")
        if key in {"tool.call_count", "result.record_count"} and (value < 0 or value > 1_000_000):
            raise ValueError("Invalid trace count")
        clean[key] = value  # type: ignore[assignment]
    return clean


class LocalJSONLSpanExporter(SpanExporter):
    """Append strictly allowlisted span envelopes to a local JSONL file."""

    def __init__(self, directory: Path) -> None:
        self._directory = directory
        self._lock = threading.Lock()
        self._closed = False

    def export(self, spans: tuple[ReadableSpan, ...]) -> Any:
        if SpanExportResult is None or self._closed:
            return SpanExportResult.FAILURE if SpanExportResult is not None else None
        rows: list[str] = []
        had_rejected_span = False
        for span in spans:
            try:
                attributes = sanitize_attributes(dict(span.attributes or {}))
                operation_name = attributes.get("operation.name")
                if not isinstance(operation_name, str):
                    raise ValueError("Missing operation name")
                context = span.context
                parent = span.parent
                row = {
                    "trace_id": f"{context.trace_id:032x}",
                    "span_id": f"{context.span_id:016x}",
                    "parent_span_id": f"{parent.span_id:016x}" if parent else None,
                    "name": operation_name,
                    "start_time_unix_nano": span.start_time,
                    "end_time_unix_nano": span.end_time,
                    "attributes": attributes,
                }
                rows.append(json.dumps(row, separators=(",", ":"), ensure_ascii=True))
            except Exception:
                # Drop invalid spans without exposing the offending attribute or exception.
                had_rejected_span = True
        try:
            if rows:
                self._directory.mkdir(parents=True, exist_ok=True)
                filename = datetime.now(timezone.utc).strftime("traces-%Y%m%d.jsonl")
                with self._lock, (self._directory / filename).open("a", encoding="utf-8") as output:
                    output.write("\n".join(rows) + "\n")
        except Exception:
            return SpanExportResult.FAILURE
        return SpanExportResult.FAILURE if had_rejected_span else SpanExportResult.SUCCESS

    def force_flush(self, timeout_millis: int = 30_000) -> bool:
        return not self._closed

    def shutdown(self) -> None:
        self._closed = True


class _SpanRecorder:
    def __init__(self, span: Any = None) -> None:
        self._span = span
        self._has_status = False

    def status(self, value: str, error_category: str | None = None) -> None:
        if self._span is None:
            return
        values: dict[str, object] = {"operation.status": value}
        if error_category is not None:
            values["error.category"] = error_category
        try:
            for key, item in sanitize_attributes(values).items():
                self._span.set_attribute(key, item)
            self._has_status = True
        except Exception:
            return

    def count(self, value: int) -> None:
        if self._span is None:
            return
        try:
            self._span.set_attribute(
                "result.record_count",
                sanitize_attributes({"result.record_count": value})["result.record_count"],
            )
        except Exception:
            return

    def tool_count(self, value: int) -> None:
        if self._span is None:
            return
        try:
            self._span.set_attribute("tool.call_count", sanitize_attributes({"tool.call_count": value})["tool.call_count"])
        except Exception:
            return


class LocalTracer:
    """Own a private provider; never register it as the process-global provider."""

    def __init__(self, directory: Path) -> None:
        if TracerProvider is None or SimpleSpanProcessor is None:
            raise RuntimeError("OpenTelemetry SDK unavailable")
        self.exporter = LocalJSONLSpanExporter(directory)
        self.provider = TracerProvider()
        self.provider.add_span_processor(SimpleSpanProcessor(self.exporter))
        self.tracer = self.provider.get_tracer("hr_assistant.local", "1")
        self._shutdown = False

    def shutdown(self) -> None:
        if self._shutdown:
            return
        self._shutdown = True
        try:
            self.provider.force_flush(timeout_millis=5_000)
        finally:
            self.provider.shutdown()


_manager: LocalTracer | None = None
_manager_lock = threading.Lock()
_tool_call_counter: ContextVar[int | None] = ContextVar("hr_assistant_tool_call_count", default=None)


def configure_local_tracing(*, enabled: bool, directory: Path) -> bool:
    """Initialize the local provider explicitly during app startup, if enabled."""
    global _manager
    if not enabled:
        shutdown_local_tracing()
        return False
    if TracerProvider is None:
        return False
    with _manager_lock:
        if _manager is not None:
            return True
        try:
            _manager = LocalTracer(directory)
            return True
        except Exception:
            _manager = None
            return False


def shutdown_local_tracing() -> None:
    global _manager
    with _manager_lock:
        manager, _manager = _manager, None
    if manager is not None:
        try:
            manager.shutdown()
        except Exception:
            return


def _error_category(error: BaseException) -> str:
    from hr_assistant.security import AuthorizationError

    if isinstance(error, AuthorizationError):
        return "authorization"
    if isinstance(error, (ValueError, TypeError)):
        return "validation"
    if isinstance(error, (TimeoutError, ConnectionError, OSError)):
        return "dependency"
    return "internal"


@contextmanager
def operation_span(
    operation: str,
    phase: str,
    *,
    agent: str | None = None,
    task: str | None = None,
    tool: str | None = None,
    tool_call_count: int | None = None,
) -> Iterator[_SpanRecorder]:
    """Create a span with controlled metadata; instrumentation errors never affect work."""
    global _manager
    with _manager_lock:
        manager = _manager
    attributes: dict[str, object] = {
        "service.name": SERVICE_NAME,
        "operation.name": operation,
        "operation.phase": phase,
        "trace.schema_version": SCHEMA_VERSION,
    }
    if agent is not None:
        attributes["agent.name"] = agent
    if task is not None:
        attributes["task.name"] = task
    if tool is not None:
        attributes["tool.name"] = tool
    if tool_call_count is not None:
        attributes["tool.call_count"] = tool_call_count
    try:
        safe_attributes = sanitize_attributes(attributes)
    except Exception:
        yield _SpanRecorder()
        return
    if manager is None:
        yield _SpanRecorder()
        return
    try:
        scope = manager.tracer.start_as_current_span(
            operation, record_exception=False, set_status_on_exception=False
        )
        span = scope.__enter__()
    except Exception:
        yield _SpanRecorder()
        return
    started = perf_counter_ns()
    is_request_root = operation == "assistant.request"
    counter_token = _tool_call_counter.set(0) if is_request_root else None
    current_count = _tool_call_counter.get()
    if current_count is not None and tool_call_count is not None:
        _tool_call_counter.set(min(current_count + tool_call_count, 1_000_000))
    try:
        try:
            span.set_attributes(safe_attributes)
        except Exception:
            span = None
        recorder = _SpanRecorder(span)
        try:
            yield recorder
        except BaseException as error:
            recorder.status("failure", _error_category(error))
            raise
        else:
            if not recorder._has_status:
                recorder.status("success")
        finally:
            if span is not None:
                if is_request_root:
                    recorder.tool_count(_tool_call_counter.get() or 0)
                duration = min((perf_counter_ns() - started) / 1_000_000, 86_400_000.0)
                try:
                    span.set_attribute("operation.duration_ms", duration)
                except Exception:
                    pass
    finally:
        if counter_token is not None:
            _tool_call_counter.reset(counter_token)
        try:
            # Exception events are intentionally disabled; only generic category
            # metadata is recorded above.
            scope.__exit__(None, None, None)
        except Exception:
            pass

