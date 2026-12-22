"""Chronological incident timeline builder and Markdown executive summary generator."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

from defenderskills.models import TimelineEntry
from defenderskills.timeutil import normalize_utc_timestamp


def _cell(value: str) -> str:
    return value.replace("\r", " ").replace("\n", " ").replace("|", "\\|")


def _code_cell(value: str) -> str:
    return _cell(value).replace("\x60", "'")


def load_timeline_entries(paths: list[Path]) -> list[TimelineEntry]:
    staged: list[tuple[datetime, TimelineEntry]] = []
    for p in paths:
        if not p.is_file():
            continue
        with p.open("r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                s = line.strip()
                if not s:
                    continue
                try:
                    obj = json.loads(s)
                except json.JSONDecodeError:
                    continue
                if not isinstance(obj, dict):
                    continue
                ts = str(
                    obj.get("timestamp")
                    or obj.get("ts")
                    or obj.get("time")
                    or obj.get("eventTime")
                    or ""
                )
                src = str(obj.get("source") or obj.get("service") or p.name)
                sev = str(obj.get("severity") or obj.get("level") or "INFO").upper()
                msg = str(
                    obj.get("message")
                    or obj.get("summary")
                    or obj.get("action")
                    or obj.get("eventName")
                    or s[:120]
                )
                norm = normalize_utc_timestamp(ts)
                if norm is None:
                    continue
                utc_dt, utc_ts = norm
                staged.append((utc_dt, TimelineEntry(utc_ts, src, sev, msg[:180])))
    staged.sort(key=lambda item: (item[0], item[1].source, item[1].summary))
    return [entry for _, entry in staged]


def render_timeline_markdown(
    entries: list[TimelineEntry],
    *,
    title: str = "Incident Triage Timeline",
) -> str:
    safe_title = title.replace("\r", " ").replace("\n", " ")
    lines = [
        f"# {safe_title}",
        "",
        f"- **Events Captured:** {len(entries)}",
        f"- **Window:** \x60{entries[0].timestamp if entries else 'n/a'}\x60 -> \x60{entries[-1].timestamp if entries else 'n/a'}\x60",
        "",
        "| Timestamp (UTC) | Source | Severity | Event Summary |",
        "| :--- | :--- | :--- | :--- |",
    ]
    for e in entries:
        sev = _cell(e.severity).replace("*", "")
        lines.append(
            f"| \x60{_code_cell(e.timestamp)}\x60 | \x60{_code_cell(e.source)}\x60 | **{sev}** | {_cell(e.summary)} |"
        )
    return "\n".join(lines) + "\n"
