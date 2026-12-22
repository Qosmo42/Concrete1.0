"""DeepSeek Harness v4 session reader and semantic normalizer."""

from __future__ import annotations

import hashlib
import io
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from .models import RunTrace, TraceCoverage, TraceEvent

DEFAULT_EVENT_PREFIX = "dsh"


def _iter_text_lines(path: Path) -> Iterator[str]:
    if path.name.endswith((".zst", ".zstd")):
        import zstandard as zstd

        with path.open("rb") as raw:
            reader = zstd.ZstdDecompressor().stream_reader(raw, read_across_frames=True)
            with reader:
                text = io.TextIOWrapper(reader, encoding="utf-8")
                yield from text
    else:
        with path.open("r", encoding="utf-8") as text:
            yield from text


def iter_session_events(path: str | Path) -> Iterator[dict[str, Any]]:
    path = Path(path)
    for line_number, line in enumerate(_iter_text_lines(path), start=1):
        if not line.strip():
            continue
        try:
            value = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path}:{line_number}: invalid JSON: {exc}") from exc
        if not isinstance(value, dict):
            raise ValueError(f"{path}:{line_number}: expected a JSON object")
        yield value


def read_session_range(path: str | Path, seq_from: int, seq_to: int) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    """Read an inclusive seq range from a DSH v4 session without loading the whole file."""
    if seq_from > seq_to:
        raise ValueError("seq_from must be <= seq_to")
    header: dict[str, Any] | None = None
    selected: list[dict[str, Any]] = []
    for event in iter_session_events(path):
        if "seq" not in event:
            if header is None:
                header = event
            continue
        seq = int(event["seq"])
        if seq < seq_from:
            continue
        if seq > seq_to:
            break
        selected.append(event)
    return header, selected


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _dt(ms: int | float | None) -> datetime | None:
    if ms is None:
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc)


def _content_text(content: Any, block_type: str = "text") -> str:
    if not isinstance(content, list):
        return ""
    chunks: list[str] = []
    for block in content:
        if isinstance(block, dict) and block.get("type") == block_type and isinstance(block.get("text"), str):
            chunks.append(block["text"])
    return "\n".join(chunks)


def _normalize_event(raw: dict[str, Any], include_reasoning: bool, max_tool_result_chars: int | None) -> tuple[TraceEvent | None, int, int, bool]:
    """Return event, reasoning_included_count, reasoning_omitted_count, result_truncated."""
    raw_type = str(raw.get("type", ""))
    seq = int(raw["seq"])
    data = raw.get("data") or {}
    common = dict(
        id=f"dsh:{seq}",
        seq=seq,
        time=_dt(raw.get("time")),
        turn=data.get("turn") if isinstance(data.get("turn"), int) else None,
        step=data.get("step") if isinstance(data.get("step"), int) else None,
        source_type=raw_type,
    )
    reasoning_included = 0
    reasoning_omitted = 0
    truncated = False

    if raw_type == "user/message":
        source = data.get("source") or {}
        source_kind = source.get("kind") or "unknown"
        is_user = source_kind == "user"
        event = TraceEvent(
            **common,
            kind="user_message" if is_user else "context_message",
            actor="user" if is_user else "system",
            text=_content_text(data.get("content")),
            context_kind=None if is_user else source_kind,
            metadata={"source_kind": source_kind, "message_id": data.get("id")},
        )
        return event, 0, 0, False

    if raw_type == "assistant/message":
        message = data.get("message") or {}
        content = message.get("content") or []
        text = _content_text(content, "text")
        reasoning = _content_text(content, "reasoning")
        blocks = sum(1 for block in content if isinstance(block, dict) and block.get("type") == "reasoning")
        if include_reasoning:
            reasoning_included = blocks
        else:
            reasoning = None
            reasoning_omitted = blocks
        content_types = [block.get("type") for block in content if isinstance(block, dict) and block.get("type")]
        source = message.get("source") or {}
        event = TraceEvent(
            **common,
            kind="assistant_message",
            actor="assistant",
            text=text if text.strip() else None,
            reasoning=reasoning if reasoning and reasoning.strip() else None,
            metadata={
                "model": source.get("model"),
                "provider": source.get("provider"),
                "message_id": message.get("id"),
                "content_types": content_types,
                "usage": data.get("usage"),
            },
        )
        return event, reasoning_included, reasoning_omitted, False

    if raw_type == "tool/call":
        raw_arguments = data.get("arguments")
        arguments: Any = raw_arguments
        parse_error = False
        if isinstance(raw_arguments, str):
            try:
                arguments = json.loads(raw_arguments)
            except json.JSONDecodeError:
                parse_error = True
        event = TraceEvent(
            **common,
            kind="tool_call",
            actor="assistant",
            tool_name=str(data.get("name") or ""),
            tool_call_id=str(data.get("callId") or ""),
            arguments=arguments,
            metadata={"arguments_parse_error": parse_error},
        )
        return event, 0, 0, False

    if raw_type == "tool/result":
        message = data.get("message") or {}
        result = _content_text(message.get("content"))
        original_length = len(result)
        if max_tool_result_chars is not None and original_length > max_tool_result_chars:
            result = result[:max_tool_result_chars] + f"\n[result truncated; {original_length} characters original]"
            truncated = True
        meta: dict[str, Any] = {
            "source_event_seqs": data.get("sourceEventSeqs"),
            "message_id": message.get("id"),
        }
        if data.get("error") is not None:
            meta["error"] = data.get("error")
        event = TraceEvent(
            **common,
            kind="tool_result",
            actor="tool",
            tool_call_id=str(message.get("toolCallId") or data.get("callId") or ""),
            result=result,
            is_error=bool(message.get("isError")),
            metadata=meta,
        )
        return event, 0, 0, truncated

    if raw_type == "turn/start":
        event = TraceEvent(**common, kind="turn_start", actor="system")
        return event, 0, 0, False

    if raw_type == "turn/end":
        event = TraceEvent(**common, kind="turn_end", actor="system", metadata={"reason": data.get("reason")})
        return event, 0, 0, False

    if raw_type == "compaction/prune":
        seqs = data.get("shadowedSeqs") or []
        meta = {
            "shadowed_range": data.get("shadowedRange"),
            "shadowed_seq_count": len(seqs) if isinstance(seqs, list) else None,
            "shadowed_token_count": data.get("shadowedTokenCount"),
        }
        event = TraceEvent(**common, kind="compaction", actor="system", metadata=meta)
        return event, 0, 0, False

    return None, 0, 0, False


def build_dsh_trace(
    session_file: str | Path,
    seq_from: int,
    seq_to: int,
    *,
    trace_id: str | None = None,
    include_reasoning: bool = False,
    max_tool_result_chars: int | None = None,
) -> RunTrace:
    """Build a semantic, citation-preserving RunTrace slice from a DSH v4 session."""
    path = Path(session_file)
    header, raw_events = read_session_range(path, seq_from, seq_to)
    session_id = str((header or {}).get("id") or path.parent.name)
    events: list[TraceEvent] = []
    omitted: Counter[str] = Counter()
    reasoning_included = 0
    reasoning_omitted = 0
    truncated_count = 0

    for raw in raw_events:
        event, inc, omit, truncated = _normalize_event(raw, include_reasoning, max_tool_result_chars)
        if event is None:
            omitted[str(raw.get("type", "(missing)"))] += 1
            continue
        events.append(event)
        reasoning_included += inc
        reasoning_omitted += omit
        if truncated:
            truncated_count += 1

    notes = [
        "Semantic slice: harness bookkeeping records are omitted and counted in omitted_event_counts (for example delivery receipts, step boundaries, job notifications, and request headers).",
        "Original DSH seq values are preserved as seq and as the suffix of each event id (dsh:<seq>).",
        "Model reasoning blocks are omitted from this view." if not include_reasoning else "Model reasoning blocks are included when the source records them.",
        "Slice boundaries are inclusive; seq_to is the turn/end boundary when available.",
    ]
    if max_tool_result_chars is not None:
        notes.append(f"Tool results longer than {max_tool_result_chars} characters were truncated; see tool_results_truncated.")
    coverage = TraceCoverage(
        source_format="dsh-session-v4",
        source_file=str(path),
        source_sha256=_sha256_file(path),
        seq_from=seq_from,
        seq_to=seq_to,
        raw_events_in_range=len(raw_events),
        normalized_events=len(events),
        omitted_event_counts=dict(sorted(omitted.items())),
        reasoning_blocks_included=reasoning_included,
        reasoning_blocks_omitted=reasoning_omitted,
        tool_results_truncated=truncated_count,
        notes=notes,
    )
    return RunTrace(
        id=trace_id or f"dsh-{session_id}-{seq_from}-{seq_to}",
        harness="deepseek-harness",
        session_id=session_id,
        events=events,
        coverage=coverage,
    )
