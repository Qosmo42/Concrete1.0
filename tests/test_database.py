"""ROAD MEMORY SQLite database & EventManager tests."""

import sqlite3

from config.settings import RISK_ELEVATED, RISK_MODERATE
from modules.analytics.event_manager import EventManager
from modules.analytics.road_memory import (
    export_events_csv,
    get_events,
    get_overview_metrics,
    query_events,
    reset_database,
    save_analysis_run,
    save_event,
    update_review_status,
)
from modules.harp.risk_engine import RiskResult


def test_save_query_review_export_and_reset(tmp_path):
    db_file = tmp_path / "test_drishti.sqlite3"

    ev_id_1 = save_event(
        video_name="clip_a.mp4",
        frame_number=15,
        level=RISK_ELEVATED,
        score=0.72,
        explanation="Synthetic test event 1",
        db_path=db_file,
        camera_zone_id="zone_bus_01",
        event_category="HARP_OCCLUSION_CANDIDATE",
        confidence="Medium",
        timestamp_utc="2026-12-10T10:00:00+00:00",
    )
    save_event(
        video_name="clip_b.mp4",
        frame_number=40,
        level=RISK_MODERATE,
        score=0.48,
        explanation="Synthetic test event 2",
        db_path=db_file,
        camera_zone_id="zone_park_02",
        event_category="NEAR_MISS_INTERACTION",
        confidence="Low",
        timestamp_utc="2026-12-12T12:00:00+00:00",
    )

    save_analysis_run(
        video_name="clip_a.mp4",
        camera_zone_id="zone_bus_01",
        frames_processed=100,
        total_detections=420,
        candidate_events=1,
        mean_fps=14.5,
        model_name="yolo11n.pt",
        tracking_enabled=True,
        db_path=db_file,
        class_counts={"person": 120, "motorcycle": 80, "bus": 20, "car": 200},
        mean_inference_ms=68.9,
    )

    assert len(get_events(db_path=db_file)) == 2
    assert len(query_events(db_path=db_file, event_category="NEAR_MISS_INTERACTION")) == 1
    assert len(query_events(db_path=db_file, start_date="2026-12-11")) == 1

    assert update_review_status(ev_id_1, "Confirmed Candidate", db_path=db_file)
    reviewed_csv = export_events_csv(db_path=db_file, only_reviewed=True)
    assert "clip_a.mp4" in reviewed_csv
    assert "clip_b.mp4" not in reviewed_csv

    metrics = get_overview_metrics(db_path=db_file)
    assert metrics["videos_analyzed"] == 1
    assert metrics["total_detections"] == 420
    assert metrics["candidate_events"] == 2
    assert metrics["reviewed_events"] == 1
    assert metrics["class_counts"]["person"] == 120
    assert metrics["class_counts"]["motorcycle"] == 80
    assert metrics["class_counts"]["bus"] == 20
    assert metrics["class_counts"]["car"] == 200
    assert metrics["mean_inference_ms"] > 0

    reset_database(db_path=db_file)
    assert len(get_events(db_path=db_file)) == 0
    assert get_overview_metrics(db_path=db_file)["videos_analyzed"] == 0


def test_legacy_schema_migration(tmp_path):
    db_file = tmp_path / "legacy.sqlite3"
    with sqlite3.connect(db_file) as conn:
        conn.execute(
            """
            CREATE TABLE risk_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp_utc TEXT NOT NULL,
                video_name TEXT NOT NULL,
                frame_number INTEGER NOT NULL,
                risk_level TEXT NOT NULL,
                risk_score REAL NOT NULL,
                explanation TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "INSERT INTO risk_events VALUES (1, '2026-12-01T00:00:00+00:00', 'old.mp4', 5, 'ELEVATED CANDIDATE RISK', 0.6, 'old row')"
        )
        conn.commit()

    rows = query_events(db_path=db_file)
    assert len(rows) == 1
    assert rows[0]["video_name"] == "old.mp4"
    assert rows[0]["review_status"] == "Pending Review"
    assert rows[0]["camera_zone_id"] == "default_zone"


def test_event_manager_deduplication(tmp_path):
    db_file = tmp_path / "dedup.sqlite3"
    mgr = EventManager(video_name="demo.mp4", camera_zone_id="cam1", db_path=db_file)
    risk = RiskResult(
        level=RISK_ELEVATED,
        score=0.75,
        confidence="Medium",
        reasons=["Synthetic elevated candidate."],
        sufficient_evidence=True,
    )

    id1 = mgr.record_harp_risk(risk, frame_number=10)
    id2 = mgr.record_harp_risk(risk, frame_number=15)  # within cooldown
    id3 = mgr.record_harp_risk(risk, frame_number=35)  # after cooldown

    assert id1 is not None
    assert id2 is None
    assert id3 is not None
    assert mgr.saved_count == 2
