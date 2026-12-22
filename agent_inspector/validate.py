"""Cross-object checks for findings and trace evidence."""

from __future__ import annotations

import json
import re

from .models import Finding, RunTrace, TraceEvent


class FindingValidationError(ValueError):
    """A finding cites something that is not in the trace."""


_LINE_NUMBER_PREFIX = re.compile(r"^\d+: ?", re.MULTILINE)


def _strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key, item in value.items():
            yield str(key)
            yield from _strings(item)
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _strings(item)
    elif value is not None:
        yield str(value)


def searchable_text(event: TraceEvent) -> str:
    """The text a cited quote may come from, including strings inside structured arguments."""
    parts = [event.text or "", event.reasoning or "", event.result or ""]
    if event.arguments is not None:
        parts.append(json.dumps(event.arguments, ensure_ascii=False, sort_keys=True))
        parts.extend(_strings(event.arguments))
    if event.metadata:
        parts.append(json.dumps(event.metadata, ensure_ascii=False, sort_keys=True))
        parts.extend(_strings(event.metadata))
    return "\n".join(parts)


def _json_embedded_strings(text: str) -> list[str]:
    """Decode string values from JSON objects embedded in a trace text field."""
    decoder = json.JSONDecoder()
    values: list[str] = []
    cursor = 0
    while cursor < len(text):
        start = text.find("{", cursor)
        if start < 0:
            break
        try:
            value, end = decoder.raw_decode(text, start)
        except json.JSONDecodeError:
            cursor = start + 1
            continue
        values.extend(_strings(value))
        cursor = end
    return values


def quote_occurs_in_event(event: TraceEvent, quote: str) -> bool:
    """True for an exact quote or its two documented text-view equivalents.

    DSH file reads prefix each line with its line number, and tool results may
    carry JSON-escaped strings. The displayed content is the evidence, so a
    quote from that content is accepted without its line numbers or JSON escape
    layer. Any substantive wording difference is still rejected.
    """
    if quote in searchable_text(event):
        return True
    texts = [event.text or "", event.reasoning or "", event.result or ""]
    if event.arguments is not None:
        texts.append(json.dumps(event.arguments, ensure_ascii=False, sort_keys=True))
    for text in texts:
        if quote in _LINE_NUMBER_PREFIX.sub("", text):
            return True
        embedded = _json_embedded_strings(text)
        if embedded and quote in "\n".join(embedded):
            return True
    return False


def validate_finding_evidence(finding: Finding, trace: RunTrace) -> None:
    """Fail if a referenced event is absent or a quoted substring is not in it."""
    index = trace.event_index()
    errors: list[str] = []
    for i, ref in enumerate(finding.evidence):
        event = index.get(ref.event_id)
        if event is None:
            errors.append(f"evidence[{i}] cites missing event {ref.event_id}")
            continue
        if ref.quote is not None and not quote_occurs_in_event(event, ref.quote):
            errors.append(f"evidence[{i}] quote does not occur in {ref.event_id}")
    for field_name in ("first_divergence_event_id", "first_state_change_event_id"):
        event_id = getattr(finding, field_name)
        if event_id and event_id not in index:
            errors.append(f"{field_name} cites missing event {event_id}")
    if errors:
        raise FindingValidationError("; ".join(errors))
