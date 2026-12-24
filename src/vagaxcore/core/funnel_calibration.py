"""Empirical funnel calibration using frozen application-time evidence."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

BRT = ZoneInfo("America/Sao_Paulo")
AGE_BUCKETS = ("0-3d", "4-7d", "8+d", "unverified")


def _parse_brt_date(value: object):
    raw = str(value or "").strip()
    if not raw:
        return None
    try:
        if len(raw) == 10:
            return datetime.strptime(raw, "%Y-%m-%d").date()
        return datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(BRT).date()
    except (ValueError, TypeError):
        return None


def _is_application_event(event: dict[str, Any]) -> bool:
    action = event.get("action")
    if action == "status":
        return event.get("status") == "applied"
    return False


def _reached_positive_outcome(app: dict[str, Any]) -> bool:
    if app.get("status") in ("interview", "offer"):
        return True
    history = app.get("history")
    return isinstance(history, list) and any(
        isinstance(item, dict) and item.get("status") in ("interview", "offer")
        for item in history
    )


def _age_bucket(evidence: dict[str, Any], applied_at: str) -> str:
    fresh_day = _parse_brt_date(evidence.get("freshness_date"))
    applied_day = _parse_brt_date(applied_at)
    if fresh_day is None or applied_day is None:
        return "unverified"
    delta = (applied_day - fresh_day).days
    if delta < 0:
        return "unverified"
    if delta <= 3:
        return "0-3d"
    if delta <= 7:
        return "4-7d"
    return "8+d"


def _empty_bucket() -> dict[str, Any]:
    return {"applied": 0, "interviews": 0, "rejected": 0, "interview_rate": None, "small_sample": True}


def _finalize_bucket(bucket: dict[str, Any]) -> dict[str, Any]:
    applied = int(bucket["applied"])
    return {
        **bucket,
        "interview_rate": round(bucket["interviews"] / applied, 3) if applied >= 5 else None,
        "small_sample": applied < 10,
    }


def _record(buckets: dict[str, dict[str, Any]], key: str, *, interview: bool, rejected: bool) -> None:
    bucket = buckets.setdefault(key, _empty_bucket())
    bucket["applied"] += 1
    if interview:
        bucket["interviews"] += 1
    if rejected:
        bucket["rejected"] += 1


def _load_applications(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError, TypeError):
        return {}


def _iter_events(path: Path):
    try:
        lines = Path(path).read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        try:
            row = json.loads(stripped)
        except ValueError:
            continue
        if isinstance(row, dict):
            yield row


def summarize(activity_log_path: Path, applications_path: Path) -> dict[str, Any]:
    """Summarize empirical interview/rejection rates grouped by recency and confidence."""
    apps = _load_applications(applications_path)
    earliest_with_evidence: dict[str, dict[str, Any]] = {}
    logged_applied_ids: set[str] = set()

    for event in _iter_events(activity_log_path):
        if not _is_application_event(event):
            continue
        job_id = str(event.get("job_id") or "").strip()
        if not job_id:
            continue
        logged_applied_ids.add(job_id)
        evidence = event.get("priority_evidence")
        if not isinstance(evidence, dict) or not evidence:
            continue
        at = str(event.get("at") or "")
        existing = earliest_with_evidence.get(job_id)
        if existing is None or (at and (not existing["at"] or at < existing["at"])):
            earliest_with_evidence[job_id] = {"at": at, "evidence": evidence}

    by_age = {name: _empty_bucket() for name in AGE_BUCKETS}
    by_confidence: dict[str, dict[str, Any]] = {}
    by_band: dict[str, dict[str, Any]] = {}

    for job_id, record in earliest_with_evidence.items():
        app = apps.get(job_id) if isinstance(apps.get(job_id), dict) else {}
        interview = _reached_positive_outcome(app)
        rejected = app.get("status") == "rejected"
        evidence = record["evidence"]

        age_key = _age_bucket(evidence, record["at"])
        conf_key = str(evidence.get("publication_confidence") or "unverified")
        score = evidence.get("score")
        if isinstance(score, (int, float)):
            band_key = "75+" if score >= 75 else "60-74" if score >= 60 else "<60"
        else:
            band_key = "unknown"

        _record(by_age, age_key, interview=interview, rejected=rejected)
        _record(by_confidence, conf_key, interview=interview, rejected=rejected)
        _record(by_band, band_key, interview=interview, rejected=rejected)

    app_applied_ids = {
        str(job_id)
        for job_id, app in apps.items()
        if isinstance(app, dict)
        and (
            app.get("status") in ("applied", "interview", "offer", "rejected")
            or any(
                isinstance(h, dict) and h.get("status") == "applied"
                for h in (app.get("history") or [])
            )
        )
    }
    all_applied_ids = logged_applied_ids | app_applied_ids
    legacy_without_evidence = len(all_applied_ids - set(earliest_with_evidence))

    return {
        "with_frozen_evidence": len(earliest_with_evidence),
        "legacy_without_evidence": legacy_without_evidence,
        "by_age_bucket": {k: _finalize_bucket(v) for k, v in by_age.items()},
        "by_confidence": {k: _finalize_bucket(v) for k, v in sorted(by_confidence.items())},
        "by_fit_band": {k: _finalize_bucket(v) for k, v in sorted(by_band.items())},
    }
