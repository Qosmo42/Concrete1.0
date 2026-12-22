"""Per-run JSONL trace and a timeline renderer.

Every agent action is an event. Work that takes time is a *span*: a
``span_start`` and ``span_end`` pair sharing a ``span_id``. The timeline view
draws one bar per span so you can see helpers running in parallel, the lead
waiting on them, and revision rounds.
"""

from __future__ import annotations

import itertools
import json
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any


class Tracer:
    def __init__(self, run_id: str, path: str | Path | None = None):
        self.run_id = run_id
        self.path = Path(path) if path else None
        self.events: list[dict[str, Any]] = []
        self._t0 = time.perf_counter()
        self._ids = itertools.count(1)
        if self.path:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.path.write_text("", encoding="utf-8")

    def event(self, agent: str, event: str, **data: Any) -> dict[str, Any]:
        record = {
            "run_id": self.run_id,
            "t_ms": round((time.perf_counter() - self._t0) * 1000, 1),
            "agent": agent,
            "event": event,
            **data,
        }
        self.events.append(record)
        if self.path:
            with self.path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(record, ensure_ascii=False, default=str) + "\n")
        return record

    @asynccontextmanager
    async def span(self, agent: str, name: str, **data: Any):
        span_id = next(self._ids)
        start = self.event(agent, "span_start", span=name, span_id=span_id, **data)
        status = "ok"
        try:
            yield span_id
        except BaseException as exc:
            status = f"error: {type(exc).__name__}"
            raise
        finally:
            self.event(
                agent,
                "span_end",
                span=name,
                span_id=span_id,
                status=status,
                duration_ms=round((time.perf_counter() - self._t0) * 1000 - start["t_ms"], 1),
            )


def load_trace(path: str | Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in Path(path).read_text().splitlines() if line.strip()]


def spans(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    starts = {e["span_id"]: e for e in events if e["event"] == "span_start"}
    out = []
    for end in (e for e in events if e["event"] == "span_end"):
        start = starts.get(end["span_id"])
        if start:
            label = start["span"]
            if start.get("section_id"):
                label += f" {start['section_id']}"
            if start.get("revision"):
                label += f" r{start['revision']}"
            out.append(
                {
                    "agent": start["agent"],
                    "label": label,
                    "start": start["t_ms"],
                    "end": end["t_ms"],
                    "status": end.get("status", "ok"),
                }
            )
    return sorted(out, key=lambda s: (s["start"], -s["end"], s["agent"]))


def render_timeline(events: list[dict[str, Any]], width: int = 60) -> str:
    """ASCII Gantt chart of spans, one row per span."""
    rows = [s for s in spans(events) if s["label"].split()[0] != "llm"]
    if not rows:
        return "(no spans in trace)"
    total = max(s["end"] for s in rows) or 1.0
    names = [s["agent"] + ": " + s["label"] for s in rows]
    name_w = max(len(n) for n in names)
    lines = [f"{'span'.ljust(name_w)}  0 ms{f'{total:.0f} ms'.rjust(width - 2)}"]
    for name, s in zip(names, rows):
        a = int(s["start"] / total * width)
        b = max(a + 1, int(s["end"] / total * width))
        bar = " " * a + ("#" if s["status"] == "ok" else "x") * (b - a)
        lines.append(f"{name.ljust(name_w)}  |{bar.ljust(width)}|")
    return "\n".join(lines)


def render_mermaid(events: list[dict[str, Any]]) -> str:
    """Mermaid gantt chart (milliseconds since run start)."""
    lines = [
        "gantt",
        "    title RFP run timeline (ms)",
        "    dateFormat x",
        "    axisFormat %S.%L s",
    ]
    by_agent: dict[str, list[dict[str, Any]]] = {}
    for s in spans(events):
        if s["label"].split()[0] == "llm":
            continue
        by_agent.setdefault(s["agent"], []).append(s)
    for agent, items in by_agent.items():
        lines.append(f"    section {agent}")
        for s in items:
            tag = "crit, " if s["status"] != "ok" else ""
            start = int(s["start"])
            end = max(int(s["end"]), start + 1)
            lines.append(f"    {s['label']} :{tag}{start}, {end}")
    return "\n".join(lines)
