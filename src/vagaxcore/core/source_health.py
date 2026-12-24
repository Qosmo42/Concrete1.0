"""Per-source coverage, failure, rate-limit, and field-drop health reporting."""
from __future__ import annotations

import re
import unicodedata
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from vagaxcore.core.storage import read_json, write_json

SOURCE_KEY_BY_LABEL: dict[str, str] = {
    "Gupy": "gupy",
    "Sólides": "solides",
    "Solides": "solides",
    "Quickin": "quickin",
    "Indeed BR": "indeed",
    "Glassdoor": "glassdoor",
    "Catho": "catho",
    "LinkedIn": "linkedin_public",
    "LinkedIn Posts": "linkedin_posts",
    "ProgramaThor": "programathor",
    "Trampos.co": "trampos",
    "MeuHome": "meuhome",
}


def _slug_label(label: str) -> str:
    folded = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "_", folded).strip("_")


def _pct(part: int, total: int) -> float:
    return round((part / total) * 100, 1) if total > 0 else 0.0


def build_source_health(
    jobs: list[dict[str, Any]],
    raw_health: list[dict[str, Any]] | None,
    *,
    site_stats: dict[str, dict[str, Any]] | None = None,
    previous: dict[str, Any] | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Compute per-source field coverage and emit actionable alerts."""
    now = now or datetime.now(UTC)
    grouped: dict[str, list[dict[str, Any]]] = {}
    for job in jobs:
        label = str(job.get("source") or "").strip()
        if not label:
            continue
        key = SOURCE_KEY_BY_LABEL.get(label) or _slug_label(label)
        if key:
            grouped.setdefault(key, []).append(job)

    raw_by_key = {
        str(entry.get("source")): dict(entry)
        for entry in (raw_health or [])
        if isinstance(entry, dict) and entry.get("source")
    }
    stats_by_key = dict(site_stats or {})
    prev_sources = (previous or {}).get("sources") if isinstance(previous, dict) else {}
    if not isinstance(prev_sources, dict):
        prev_sources = {}

    keys = sorted(set(grouped) | set(raw_by_key) | set(stats_by_key))
    sources: dict[str, dict[str, Any]] = {}
    alerts: list[dict[str, Any]] = []

    for key in keys:
        items = grouped.get(key, [])
        count = len(items)
        raw_entry = raw_by_key.get(key, {})
        stats = stats_by_key.get(key) or {}
        coverage = {
            "modality_pct": _pct(sum(1 for j in items if str(j.get("modality") or "").strip()), count),
            "verified_date_pct": _pct(sum(1 for j in items if j.get("freshness_date")), count),
            "deadline_pct": _pct(sum(1 for j in items if str(j.get("deadline") or "").strip()), count),
            "description_pct": _pct(
                sum(1 for j in items if len(str(j.get("description") or "").strip()) >= 200),
                count,
            ),
        }
        status = str(raw_entry.get("status") or "ok")
        searches = int(stats.get("searches") or stats.get("planned") or 0)
        failed = int(stats.get("failed") or 0)
        rate_limited = int(stats.get("rate_limited") or stats.get("blocks") or 0)

        if rate_limited > 0:
            if status in ("fresh", "ok"):
                status = "partial"
            alerts.append({
                "source": key,
                "kind": "rate_limit",
                "message": f"{key}: {rate_limited} bloqueio(s) ou limite de taxa (HTTP 429/403).",
            })
        elif searches > 0 and failed / searches >= 0.5:
            if status in ("fresh", "ok"):
                status = "partial"
            alerts.append({
                "source": key,
                "kind": "partial_failure",
                "message": f"{key}: {failed}/{searches} buscas falharam.",
            })

        if status in ("stale", "unavailable", "error"):
            alerts.append({
                "source": key,
                "kind": "unavailable",
                "message": f"{key}: fonte indisponível ou usando cache antigo ({status}).",
            })

        prev = prev_sources.get(key) or {}
        prev_count = int(prev.get("count") or 0)
        prev_mod = float((prev.get("coverage") or {}).get("modality_pct") or 0.0)
        if prev_count >= 5 and count >= 5 and prev_mod >= 50.0 and coverage["modality_pct"] <= 15.0:
            alerts.append({
                "source": key,
                "kind": "field_drop",
                "field": "modality",
                "message": f"{key}: cobertura de modalidade caiu de {prev_mod}% para {coverage['modality_pct']}%.",
            })

        entry: dict[str, Any] = {
            "status": status,
            "count": count,
            "coverage": coverage,
        }
        if stats:
            entry["stats"] = dict(stats)
        sources[key] = entry

    return {
        "checked_at": now.isoformat(timespec="seconds"),
        "sources": sources,
        "alerts": alerts,
    }


def last_collection(report: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    """Status and request counts of each source in a saved report."""
    sources = report.get("sources")
    known = {key: entry for key, entry in sources.items() if isinstance(entry, dict)} if isinstance(sources, dict) else {}
    return (
        [{"source": key, "status": entry.get("status")} for key, entry in known.items()],
        {key: entry["stats"] for key, entry in known.items() if isinstance(entry.get("stats"), dict)},
    )


def load_source_health(path: Path) -> dict[str, Any]:
    """Load a persisted source health report or return an empty structure."""
    try:
        data = read_json(path, {})
        if isinstance(data, dict) and isinstance(data.get("sources"), dict) and isinstance(data.get("alerts"), list):
            return data
    except (OSError, ValueError, TypeError):
        pass
    return {"sources": {}, "alerts": []}


def save_source_health(report: dict[str, Any], path: Path) -> None:
    """Atomically save a source health report."""
    write_json(path, report)
