"""First Codex rollout export reader: normalized transcript slice -> RunTrace."""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

from .dsh import _iter_text_lines
from .models import RunTrace, TraceCoverage, TraceEvent


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def _message_text(payload: dict[str, Any]) -> str:
    content = payload.get("content") or []
    parts: list[str] = []
    for item in content:
        if isinstance(item, dict) and isinstance(item.get("text"), str):
            parts.append(item["text"])
        elif isinstance(item, str):
            parts.append(item)
    return "\n".join(parts)


def _output_text(payload: dict[str, Any]) -> str:
    output = payload.get("output")
    if isinstance(output, str):
        return output
    if isinstance(output, list):
        parts: list[str] = []
        for item in output:
            if isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
            elif isinstance(item, str):
                parts.append(item)
            else:
                parts.append(json.dumps(item, ensure_ascii=False))
        return "\n".join(parts)
    return json.dumps(output, ensure_ascii=False)


def _strip_image_data(text: str) -> tuple[str, int]:
    """Replace inline data:image URIs with a short placeholder; return (text, count)."""
    marker = "data:image/"
    parts: list[str] = []
    i = 0
    count = 0
    while True:
        j = text.find(marker, i)
        if j < 0:
            parts.append(text[i:])
            break
        end = text.find('"', j)
        if end < 0:
            end = len(text)
        parts.append(text[i:j])
        parts.append(f"data:image/<inline image omitted: {end - j} chars>")
        count += 1
        i = end
    return "".join(parts), count


def _exit_codes(text: str) -> list[int]:
    return [int(m) for m in re.findall(r'"exit_code"\s*:\s*(-?\d+)', text)]


def _turn_id(payload: dict[str, Any]) -> str | None:
    if isinstance(payload.get("turn_id"), str):
        return payload["turn_id"]
    meta = payload.get("internal_chat_message_metadata_passthrough")
    if isinstance(meta, dict) and isinstance(meta.get("turn_id"), str):
        return meta["turn_id"]
    return None


def _tool_arguments(value: Any) -> Any:
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return {"raw": value}
    return value


def _iter_codex_records(path: Path):
    """Yield (original source line, record) for a JSONL or zstd JSONL codex rollout."""
    for source_line, line in enumerate(_iter_text_lines(path), 1):
        if not line.strip():
            continue
        try:
            record = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path}:{source_line}: invalid JSON: {exc}") from exc
        if not isinstance(record, dict):
            raise ValueError(f"{path}:{source_line}: expected a JSON object")
        yield source_line, record


def _preview(text: str) -> str:
    return " ".join(text.split())[:160]


def list_codex_turns(session_path: str | Path) -> list[dict[str, Any]]:
    """List the turns in a raw Codex rollout; indexes are zero-based."""
    path = Path(session_path)
    turns: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    last_line = 0
    for source_line, record in _iter_codex_records(path):
        last_line = source_line
        payload = record.get("payload") or {}
        kind = record.get("type")
        payload_type = payload.get("type")
        if kind == "event_msg" and payload_type == "task_started":
            if current is not None:
                current["end_line"] = source_line - 1
            current = {
                "index": len(turns),
                "turn_id": _turn_id(payload) or f"unknown-{source_line}",
                "start_line": source_line,
                "end_line": source_line,
                "user_preview": "",
            }
            turns.append(current)
        elif (
            current is not None
            and kind == "response_item"
            and payload_type == "message"
            and payload.get("role") == "user"
        ):
            text = _message_text(payload).strip()
            if text:
                current["user_preview"] = _preview(text)
        elif kind == "event_msg" and payload_type == "task_complete":
            if current is not None:
                current["end_line"] = source_line
                current = None
    if current is not None and last_line:
        current["end_line"] = last_line
    return turns


def _normalize_codex_records(
    records: list[dict[str, Any]],
    source_lines: list[int],
    *,
    source_path: Path,
    source_sha256: str,
    source_format: str,
    session_id: str | None,
    trace_id: str,
    notes: list[str],
) -> RunTrace:
    if len(records) != len(source_lines):
        raise ValueError("records and source lines have different lengths")

    turn_map: dict[str, int] = {}
    current_turn: int | None = None
    events: list[dict[str, Any]] = []
    omitted: Counter[str] = Counter()
    image_data_omitted = [0]

    def next_turn() -> int:
        nonlocal current_turn
        current_turn = (current_turn or 0) + 1
        return current_turn

    for export_line, (record, source_line) in enumerate(zip(records, source_lines), 1):
        payload = record.get("payload") or {}
        kind = record.get("type")
        payload_type = payload.get("type")
        turn_id = _turn_id(payload)

        if kind == "event_msg" and payload_type == "task_started":
            if turn_id and turn_id not in turn_map:
                turn_map[turn_id] = next_turn()
            events.append({
                "id": f"codex:{source_line}", "seq": source_line, "time": record.get("timestamp"),
                "kind": "turn_start", "actor": "system", "turn": turn_map.get(turn_id or ""),
                "source_type": "event_msg.task_started",
                "metadata": {"export_line": export_line, "ordinal": record.get("ordinal"), "turn_id": turn_id},
            })
            continue
        if kind == "event_msg" and payload_type == "task_complete":
            events.append({
                "id": f"codex:{source_line}", "seq": source_line, "time": record.get("timestamp"),
                "kind": "turn_end", "actor": "system", "turn": turn_map.get(turn_id or ""),
                "source_type": "event_msg.task_complete",
                "metadata": {"export_line": export_line, "ordinal": record.get("ordinal"), "turn_id": turn_id},
            })
            continue

        if kind == "response_item" and payload_type == "message":
            role = payload.get("role")
            text = _message_text(payload)
            if role not in ("user", "assistant") or not text.strip():
                omitted[f"response_item.message.{role}"] += 1
                continue
            events.append({
                "id": f"codex:{source_line}", "seq": source_line, "time": record.get("timestamp"),
                "kind": "user_message" if role == "user" else "assistant_message",
                "actor": role, "turn": turn_map.get(turn_id or ""), "text": text,
                "source_type": "response_item.message",
                "metadata": {"export_line": export_line, "ordinal": record.get("ordinal"),
                             "message_id": payload.get("id"), "phase": payload.get("phase"), "turn_id": turn_id},
            })
            continue

        if kind == "response_item" and payload_type in ("custom_tool_call", "function_call"):
            if payload_type == "custom_tool_call":
                arguments = {"input": payload.get("input")}
            else:
                arguments = _tool_arguments(payload.get("arguments"))
            events.append({
                "id": f"codex:{source_line}", "seq": source_line, "time": record.get("timestamp"),
                "kind": "tool_call", "actor": "assistant", "turn": turn_map.get(turn_id or ""),
                "tool_name": payload.get("name"), "tool_call_id": payload.get("call_id"),
                "arguments": arguments,
                "source_type": f"response_item.{payload_type}",
                "metadata": {"export_line": export_line, "ordinal": record.get("ordinal"),
                             "tool_call_record_id": payload.get("id"), "status": payload.get("status"), "turn_id": turn_id},
            })
            continue

        if kind == "response_item" and payload_type in ("custom_tool_call_output", "function_call_output"):
            text = _output_text(payload)
            text, image_count = _strip_image_data(text)
            if image_count:
                image_data_omitted[0] += image_count
            codes = _exit_codes(text)
            is_error = any(code != 0 for code in codes) if codes else None
            events.append({
                "id": f"codex:{source_line}", "seq": source_line, "time": record.get("timestamp"),
                "kind": "tool_result", "actor": "tool", "turn": turn_map.get(turn_id or ""),
                "tool_call_id": payload.get("call_id"), "result": text, "is_error": is_error,
                "source_type": f"response_item.{payload_type}",
                "metadata": {"export_line": export_line, "ordinal": record.get("ordinal"),
                             "tool_result_record_id": payload.get("id"), "exit_codes": codes, "turn_id": turn_id},
            })
            continue

        if kind == "event_msg" and payload_type == "item_completed":
            item_type = (payload.get("item") or {}).get("type") or "unknown"
            omitted[f"event_msg.item_completed.{item_type}"] += 1
            continue
        omitted[f"{kind}.{payload_type}" if payload_type else str(kind)] += 1

    events.sort(key=lambda e: e["seq"])
    seqs = [e["seq"] for e in events]
    if not seqs:
        raise ValueError("selected Codex records produced no normalized events")
    coverage = {
        "source_format": source_format,
        "source_file": str(source_path),
        "source_sha256": source_sha256,
        "seq_from": min(seqs),
        "seq_to": max(seqs),
        "raw_events_in_range": len(records),
        "normalized_events": len(events),
        "omitted_event_counts": dict(sorted(omitted.items())),
        "reasoning_blocks_included": 0,
        "reasoning_blocks_omitted": omitted.get("response_item.reasoning", 0),
        "tool_results_truncated": image_data_omitted[0],
        "notes": [*notes, *([f"Inline data:image URIs in {image_data_omitted[0]} tool-result occurrence(s) were replaced with placeholders; text portions were preserved."] if image_data_omitted[0] else [])],
    }
    return RunTrace.model_validate({
        "id": trace_id, "harness": "codex", "session_id": session_id,
        "events": events, "coverage": coverage,
    })


def build_codex_trace(raw_trace_path: str | Path, manifest_path: str | Path, *, trace_id: str | None = None) -> RunTrace:
    """Normalize a filtered Codex turn export plus its manifest and source-line index."""
    raw_path = Path(raw_trace_path)
    manifest = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
    index_path = Path(manifest_path).parent / "source-line-index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    export_to_source = {int(row["export_line"]): int(row["source_line"]) for row in index}
    records = _read_jsonl(raw_path)
    if len(records) != len(index):
        raise ValueError(f"raw trace has {len(records)} records but source index has {len(index)}")
    source_lines = [export_to_source[i] for i in range(1, len(records) + 1)]
    raw_sha = hashlib.sha256(raw_path.read_bytes()).hexdigest()
    notes = [
        "Records are the provided filtered Codex export, with original source line numbers preserved by source-line-index.json; seq and ids use codex:<source_line>.",
        "Canonical response_item messages/tool calls/tool outputs are included; duplicate event_msg item_completed records, command execution/MCP echoes, and turn_context records are omitted and counted.",
        "Reasoning and system/developer instructions were already omitted by the supplied export and are not present in this trace.",
        "Source archive reported by manifest: " + str(manifest.get("source_archive_path") or manifest.get("archive")) + " (sha256 " + str(manifest.get("source_archive_sha256") or manifest.get("archive_sha256")) + ").",
    ]
    default_id = ("c03-codex-1150-1228" if manifest.get("thread_id") == "01a24c28-f0e4-7e00-9190-12af13fe02ee" else f"codex-{min(source_lines)}-{max(source_lines)}")
    return _normalize_codex_records(
        records, source_lines, source_path=raw_path, source_sha256=raw_sha,
        source_format="codex-rollout-filtered-turn-export",
        session_id=manifest.get("thread_id"), trace_id=trace_id or default_id, notes=notes,
    )


def build_codex_trace_from_session(
    session_path: str | Path,
    *,
    turn_indexes: list[int] | None = None,
    turn_ids: list[str] | None = None,
    trace_id: str | None = None,
) -> RunTrace:
    """Normalize selected turns from a raw Codex rollout (JSONL or .zst)."""
    path = Path(session_path)
    turns = list_codex_turns(path)
    by_id = {turn["turn_id"]: turn for turn in turns}
    selected: dict[int, dict[str, Any]] = {}
    for index in turn_indexes or []:
        if index < 0 or index >= len(turns):
            raise ValueError(f"turn index {index} is outside 0..{len(turns) - 1}")
        selected[index] = turns[index]
    for turn_id in turn_ids or []:
        turn = by_id.get(turn_id)
        if turn is None:
            raise ValueError(f"unknown Codex turn_id: {turn_id}")
        selected[turn["index"]] = turn
    if not selected:
        raise ValueError("select at least one turn with --turns or --turn-id")
    chosen = [selected[index] for index in sorted(selected)]
    chosen_ids = {turn["turn_id"] for turn in chosen}
    chosen_ranges = [(turn["start_line"], turn["end_line"]) for turn in chosen]

    records: list[dict[str, Any]] = []
    source_lines: list[int] = []
    session_id: str | None = None
    for source_line, record in _iter_codex_records(path):
        if record.get("type") == "session_meta" and session_id is None:
            meta = record.get("payload") or {}
            session_id = meta.get("session_id") or meta.get("id")
        if any(start <= source_line <= end for start, end in chosen_ranges):
            records.append(record)
            source_lines.append(source_line)
    raw_sha = hashlib.sha256(path.read_bytes()).hexdigest()
    ranged = ", ".join(f"{turn['start_line']}-{turn['end_line']}" for turn in chosen)
    notes = [
        f"Native Codex rollout slice. Selected turn indexes: {', '.join(str(turn['index']) for turn in chosen)}; source lines {ranged}; turn ids: {', '.join(turn['turn_id'] for turn in chosen)}.",
        "Records outside the selected turn boundaries are excluded before normalization. Records inside use their original rollout line numbers as codex:<source_line> ids and seq.",
        "Canonical response_item messages/tool calls/tool outputs are included; duplicate event_msg item_completed records, token counts, turn contexts, reasoning blocks, and other non-semantic records are omitted and counted.",
    ]
    trace_id = trace_id or f"codex-{chosen[0]['start_line']}-{chosen[-1]['end_line']}"
    return _normalize_codex_records(
        records, source_lines, source_path=path, source_sha256=raw_sha,
        source_format="codex-rollout-turn-slice", session_id=session_id,
        trace_id=trace_id, notes=notes,
    )
