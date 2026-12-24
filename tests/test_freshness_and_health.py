from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

from vagaxcore.core import freshness, funnel_calibration, source_health
from vagaxcore.core.cache import SourceCache
from vagaxcore.core.runtime import OptionalDependencyError, collect_sources


def test_freshness_preserves_trusted_date_against_unverified_update(tmp_path: Path) -> None:
    obs_path = tmp_path / "first_seen.observations.json"
    now = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)

    trusted_job = [
        {
            "id": "gupy_100",
            "source": "Gupy",
            "title": "Dev Backend Jr",
            "company": "Acme",
            "location": "São Paulo, SP",
            "modality": "remoto",
            "requisition_id": "100",
            "requisition_source": "Gupy",
            "url": "https://acme.gupy.io/job/100",
            "posted_at": "2026-12-18",
            "publication_evidence": {
                "value": "2026-12-18",
                "basis": "employer_publication",
                "confidence": "medium",
                "source": "Gupy API: publishedDate",
                "url": "https://acme.gupy.io/job/100",
            },
        }
    ]
    freshness.annotate(trusted_job, obs_path, now=now)
    assert trusted_job[0]["freshness_date"] == "2026-12-18"
    assert trusted_job[0]["publication_confidence"] == "medium"

    # Subsequent unverified listing must NOT overwrite trusted date.
    unverified_update = [
        {
            "id": "gupy_100",
            "source": "Gupy",
            "title": "Dev Backend Jr",
            "company": "Acme",
            "location": "São Paulo, SP",
            "modality": "remoto",
            "requisition_id": "100",
            "requisition_source": "Gupy",
            "url": "https://acme.gupy.io/job/100",
            "posted_at": "2026-12-20",
        }
    ]
    freshness.annotate(unverified_update, obs_path, now=now)
    assert unverified_update[0]["freshness_date"] == "2026-12-18"
    assert unverified_update[0]["publication_confidence"] == "medium"


def test_source_health_detects_rate_limit_and_modality_drop() -> None:
    prev = {
        "sources": {
            "gupy": {"count": 10, "coverage": {"modality_pct": 90.0}},
        }
    }
    jobs = [
        {"source": "Gupy", "modality": "", "description": "x" * 250}
        for _ in range(6)
    ]
    report = source_health.build_source_health(
        jobs,
        [{"source": "gupy", "status": "fresh"}],
        site_stats={"linkedin_public": {"planned": 10, "blocks": 2}},
        previous=prev,
    )
    kinds = {alert["kind"] for alert in report["alerts"]}
    assert "field_drop" in kinds
    assert "rate_limit" in kinds


def test_funnel_calibration_summarizes_frozen_evidence(tmp_path: Path) -> None:
    activity = tmp_path / "activity_log.jsonl"
    apps = tmp_path / "applications.json"
    rows = [
        {
            "action": "status",
            "job_id": "j1",
            "status": "applied",
            "at": "2026-12-19T10:00:00-03:00",
            "priority_evidence": {"freshness_date": "2026-12-18", "publication_confidence": "medium", "score": 80},
        },
        {
            "action": "status",
            "job_id": "j2",
            "status": "applied",
            "at": "2026-12-19T10:00:00-03:00",
            "priority_evidence": {"freshness_date": "2026-12-01", "publication_confidence": "low", "score": 65},
        },
    ]
    activity.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    apps.write_text(
        json.dumps({
            "j1": {"status": "interview", "history": [{"status": "applied"}, {"status": "interview"}]},
            "j2": {"status": "rejected", "history": [{"status": "applied"}, {"status": "rejected"}]},
            "j3": {"status": "applied", "history": [{"status": "applied"}]},
        }),
        encoding="utf-8",
    )
    summary = funnel_calibration.summarize(activity, apps)
    assert summary["with_frozen_evidence"] == 2
    assert summary["legacy_without_evidence"] == 1
    assert summary["by_age_bucket"]["0-3d"]["interviews"] == 1
    assert summary["by_age_bucket"]["8+d"]["rejected"] == 1


def test_collect_sources_marks_missing_optional_dependency_as_skipped_without_alerts(tmp_path: Path) -> None:
    def missing_fetch(_config):
        raise OptionalDependencyError("Indeed BR requer python-jobspy (uv sync --extra boards)")

    cfg = {"sources": {"indeed": {"enabled": True}}}
    rows = collect_sources(cfg, {"indeed": SimpleNamespace(fetch=missing_fetch)}, SourceCache(tmp_path / "cache"))
    assert rows == []
    assert cfg["_source_health"][0]["status"] == "skipped"

    report = source_health.build_source_health([], cfg["_source_health"])
    assert report["sources"]["indeed"]["status"] == "skipped"
    assert report["alerts"] == []
