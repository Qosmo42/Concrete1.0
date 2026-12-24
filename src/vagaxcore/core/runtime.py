"""Shared source execution helpers and canonical identifiers."""
from __future__ import annotations

import hashlib
from collections.abc import Callable
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from vagaxcore.core.cache import SourceCache


class OptionalDependencyError(RuntimeError):
    """Raised when an enabled source requires an uninstalled optional extra."""


def canonical_url(url: str) -> str:
    """Normalize a URL by removing tracking parameters and trailing slashes."""
    parts = urlsplit(url or "")
    query = [
        (k, v)
        for k, v in parse_qsl(parts.query)
        if not k.startswith("utm_") and k not in {"trk", "trackingId", "refId"}
    ]
    return urlunsplit((
        parts.scheme.lower(),
        parts.netloc.lower(),
        parts.path.rstrip("/"),
        urlencode(sorted(query)),
        "",
    ))


def stable_id(job: dict[str, Any]) -> str:
    """Build a deterministic SHA-256 job identifier."""
    url = canonical_url(str(job.get("url", "")))
    value = url or "|".join(
        str(job.get(k, "")).casefold().strip()
        for k in ("source", "title", "company", "location")
    )
    return "job_" + hashlib.sha256(value.encode("utf-8")).hexdigest()[:24]


def collect_sources(
    config: dict[str, Any],
    sources: dict[str, Any],
    cache: SourceCache,
    refresh: bool = False,
    scope: Callable[[list[dict[str, Any]], dict[str, Any]], list[dict[str, Any]]] | None = None,
    cache_scope: Callable[[list[dict[str, Any]], dict[str, Any]], list[dict[str, Any]]] | None = None,
    decorate: bool = True,
) -> list[dict[str, Any]]:
    """Run all enabled sources, falling back to cache on transient failures."""
    jobs: list[dict[str, Any]] = []
    health: list[dict[str, Any]] = []
    config["_source_health"] = health

    for name, entry in sources.items():
        source, config_key = entry if isinstance(entry, tuple) else (entry, name)
        if not config.get("sources", {}).get(config_key, {}).get("enabled", False):
            continue
        rows = None if refresh else cache.load_cache(name, config.get("cache_hours", 8))
        status = "cached"
        if rows is None:
            try:
                rows = source.fetch(config)
                if not isinstance(rows, list) or not all(isinstance(job, dict) for job in rows):
                    raise ValueError("Invalid source response")
            except OptionalDependencyError as exc:
                print(f"-> {name}: pulado ({exc})")
                health.append({
                    "source": name,
                    "status": "skipped",
                    "count": 0,
                    "age": cache.cache_info(name),
                })
                continue
            except Exception as exc:
                # Avoid echoing request headers or credentials.
                print(f"  [{name}] falhou: {type(exc).__name__}")
                rows = []
            if rows:
                rows = cache_scope(rows, config) if cache_scope else rows
                cache.save_cache(name, rows)
                status = "fresh"
            else:
                rows = cache.load_cache(name, None) or []
                status = "stale" if rows else "unavailable"
        eligible = scope(rows, config) if scope else rows
        health.append({
            "source": name,
            "status": status,
            "count": len(eligible),
            "age": cache.cache_info(name),
        })
        print(f"-> {name}: {status} ({len(eligible)} vagas)")
        if decorate:
            jobs.extend(
                {**row, "application_id": stable_id(row), "source_stale": status == "stale"}
                for row in eligible
            )
        else:
            jobs.extend(eligible)
    return jobs
