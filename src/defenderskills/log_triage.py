"""Read-only JSONL and plaintext security log summarizer and IOC harvester."""
from __future__ import annotations

import json
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

from defenderskills.iocs import extract_iocs
from defenderskills.models import LogSummary
from defenderskills.timeutil import normalize_utc_timestamp


def _pick(obj: dict[str, Any], *keys: str) -> str:
    for k in keys:
        v = obj.get(k)
        if isinstance(v, str) and v.strip():
            return v.strip()
    return ""


def summarize_log_file(path: Path, *, max_lines: int = 50_000) -> LogSummary:
    levels: Counter[str] = Counter()
    actors: Counter[str] = Counter()
    sources: Counter[str] = Counter()
    timestamps: list[tuple[datetime, str]] = []
    raw_chunks: list[str] = []
    total = 0

    with path.open("r", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            if total >= max_lines:
                break
            s = line.strip()
            if not s:
                continue
            total += 1
            raw_chunks.append(s)
            try:
                obj = json.loads(s)
            except json.JSONDecodeError:
                levels["RAW"] += 1
                continue
            if not isinstance(obj, dict):
                continue
            ts = _pick(obj, "timestamp", "ts", "time", "eventTime", "@timestamp")
            if ts:
                norm = normalize_utc_timestamp(ts)
                if norm is not None:
                    timestamps.append(norm)
            levels[(_pick(obj, "severity", "level", "outcome") or "INFO").upper()] += 1
            actor = _pick(obj, "user", "actor", "principal", "username", "account")
            if actor:
                actors[actor] += 1
            src = _pick(obj, "source", "service", "host", "eventSource", "channel")
            if src:
                sources[src] += 1

    timestamps.sort(key=lambda item: item[0])
    iocs = extract_iocs("\n".join(raw_chunks), include_private_ips=False, defang_output=True)
    return LogSummary(
        str(path),
        total,
        timestamps[0][1] if timestamps else "",
        timestamps[-1][1] if timestamps else "",
        dict(levels),
        tuple(actors.most_common(8)),
        tuple(sources.most_common(8)),
        iocs,
    )
