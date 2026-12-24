"""Indeed and Glassdoor adapter backed by optional ``python-jobspy`` (MIT)."""
from __future__ import annotations

import contextlib
import logging
import re
import time
from datetime import UTC, datetime
from typing import Any

from vagaxcore.core.query_catalog import or_groups, queries_for_source
from vagaxcore.core.runtime import OptionalDependencyError
from vagaxcore.sources.modality import detect_modality

SOURCE_LABELS = {"indeed": "Indeed BR", "glassdoor": "Glassdoor"}
ID_PREFIXES = {"indeed": ("in-", "indeed_"), "glassdoor": ("gd-", "glassdoor_")}
INDEED_TAGS = {"SWG7T": "presencial", "PAXZC": "hibrido", "DSQF7": "remoto", "N83EH": "remoto"}
LAST_STATS: dict[str, Any] = {}
LAST_STATS_BY_SITE: dict[str, dict[str, Any]] = {}
_RATE_LIMIT_RE = re.compile(r"\b(?:429|403|too many requests|rate.?limit|blocked|captcha)\b", re.I)


def _is_rate_limit_error(message: str) -> bool:
    return bool(_RATE_LIMIT_RE.search(str(message or "")))


def _clean_markdown(text: str) -> str:
    cleaned = re.sub(r"\\([\\`*_{}\[\]()#+\-.!>|])", r"\1", text or "")
    cleaned = re.sub(r"(\*\*|__)(.+?)\1", r"\2", cleaned)
    cleaned = re.sub(r"^\s*#{1,6}\s*", "", cleaned, flags=re.M)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _value(row: dict[str, Any], key: str) -> str:
    value = row.get(key)
    if value is None or (isinstance(value, float) and value != value):
        return ""
    return str(value).strip()


@contextlib.contextmanager
def indeed_tags():
    """Capture Indeed's native work-model attributes during JobSpy parsing."""
    tags: dict[str, set[str]] = {}
    try:
        from jobspy.indeed import Indeed

        original = Indeed._process_job
    except (ImportError, AttributeError):
        yield tags
        return

    def process(self, raw):
        with contextlib.suppress(Exception):
            keys = {(attr or {}).get("key") for attr in raw.get("attributes") or []}
            tags[f"in-{raw['key']}"] = {INDEED_TAGS[key] for key in keys & INDEED_TAGS.keys()}
        return original(self, raw)

    Indeed._process_job = process
    try:
        yield tags
    finally:
        Indeed._process_job = original


def _from_tags(tags: set[str]) -> str:
    if "hibrido" in tags:
        return "hibrido"
    return next(iter(tags)) if len(tags) == 1 else ""


def to_job(row: dict[str, Any], site: str, tags: dict[str, set[str]] | None = None) -> dict[str, Any] | None:
    """Normalize a single JobSpy row into a VagaXcore job record."""
    raw_prefix, prefix = ID_PREFIXES[site]
    raw_id = _value(row, "id")
    title = _value(row, "title")
    if not raw_id or not title:
        return None
    location = _value(row, "location").removesuffix(", Brazil").removesuffix(", Brasil")
    description = _clean_markdown(_value(row, "description"))
    job_tags = (tags or {}).get(raw_id)
    if job_tags:
        modality = _from_tags(job_tags)
    else:
        # Never trust JobSpy's `is_remote` blindly: rely only on explicit text.
        modality = detect_modality(f"{title} {location}")
    posted = _value(row, "date_posted")[:10]
    url = _value(row, "job_url")
    job: dict[str, Any] = {
        "id": prefix + raw_id.removeprefix(raw_prefix),
        "source": SOURCE_LABELS[site],
        "title": title,
        "company": _value(row, "company"),
        "location": location,
        "modality": modality,
        "description": description or " ".join(p for p in (title, _value(row, "company"), location) if p),
        "url": url,
        "posted_at": posted,
        "last_checked_at": datetime.now(UTC).isoformat(),
        "check_source": f"{SOURCE_LABELS[site]} (JobSpy)",
    }
    direct = _value(row, "job_url_direct")
    if direct:
        job["apply_url"] = direct
    if posted:
        job["publication_evidence"] = {
            "value": posted,
            "basis": "board_listing",
            "confidence": "low",
            "source": f"{SOURCE_LABELS[site]} (JobSpy): date_posted",
            "url": url,
        }
    return job


def fetch_site(
    config: dict[str, Any],
    site: str,
    scrape=None,
    sleep=time.sleep,
) -> list[dict[str, Any]]:
    """Run all configured searches for ``indeed`` or ``glassdoor``."""
    with indeed_tags() if site == "indeed" else contextlib.nullcontext({}) as tags:
        return _fetch_site(config, site, tags, scrape, sleep)


def _fetch_site(
    config: dict[str, Any],
    site: str,
    tags: dict[str, set[str]],
    scrape,
    sleep,
) -> list[dict[str, Any]]:
    global LAST_STATS
    if scrape is None:
        try:
            from jobspy import scrape_jobs as scrape
        except ImportError as exc:
            raise OptionalDependencyError(
                f"{SOURCE_LABELS[site]} requer python-jobspy (uv sync --extra boards)"
            ) from exc
    logging.getLogger("jobspy").setLevel(logging.ERROR)
    source_config = config.get("sources", {}).get(site, {})
    searches = or_groups(queries_for_source(config, site), int(source_config.get("group_size", 1)))
    locations = source_config.get("locations", [""])
    days = int(source_config.get("posted_within_days", 7))
    wanted = int(source_config.get("results_wanted", 100))
    delay = float(source_config.get("delay_seconds", 1))

    jobs: dict[str, dict[str, Any]] = {}
    stats: dict[str, Any] = {
        "searches": 0,
        "succeeded": 0,
        "failed": 0,
        "rate_limited": 0,
        "empty_searches": 0,
        "rows": 0,
        "unique_jobs": 0,
        "sample_errors": [],
        "status": "ok",
    }
    LAST_STATS = stats
    LAST_STATS_BY_SITE[site] = stats

    def _record_error(message: str) -> None:
        stats["failed"] += 1
        if _is_rate_limit_error(message):
            stats["rate_limited"] += 1
        if len(stats["sample_errors"]) < 3:
            stats["sample_errors"].append(str(message)[:160])

    first = True
    for term in searches:
        for location in locations:
            if not first:
                sleep(delay)
            first = False
            stats["searches"] += 1
            try:
                frame = scrape(
                    site_name=[site],
                    search_term=term,
                    location=location or None,
                    country_indeed="Brazil",
                    hours_old=days * 24,
                    results_wanted=wanted,
                    description_format="markdown",
                    fetch_description=(site == "glassdoor"),
                    verbose=0,
                )
            except Exception as exc:
                _record_error(str(exc))
                print(f"  [{SOURCE_LABELS[site]}] erro em '{term[:40]}': {type(exc).__name__}")
                continue
            errors = (getattr(frame, "attrs", {}) or {}).get("errors") or {}
            if errors:
                err_msg = str(errors.get(site) or errors)
                _record_error(err_msg)
            else:
                stats["succeeded"] += 1
            rows = frame.to_dict("records")
            if not rows and not errors:
                stats["empty_searches"] += 1
            for row in rows:
                stats["rows"] += 1
                job = to_job(row, site, tags)
                if job and job["id"] not in jobs:
                    jobs[job["id"]] = job

    stats["unique_jobs"] = len(jobs)
    if stats["searches"] and stats["failed"] == stats["searches"]:
        stats["status"] = "error"
    elif stats["failed"] > 0:
        stats["status"] = "partial"
    else:
        stats["status"] = "ok"
    LAST_STATS = stats
    LAST_STATS_BY_SITE[site] = stats
    print(
        f"  [{SOURCE_LABELS[site]}] {stats['searches']} buscas ({stats['failed']} com erro), "
        f"{len(jobs)} vagas únicas"
    )
    if stats["status"] == "error":
        raise RuntimeError(f"{SOURCE_LABELS[site]}: todas as buscas falharam")
    return list(jobs.values())
