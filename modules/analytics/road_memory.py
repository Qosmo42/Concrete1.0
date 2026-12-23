"""ROAD MEMORY – Historical Road Risk Intelligence (SQLite).

Stores candidate road-risk events and actual video analysis runs.
Stored events are *candidate screening records* pending or completed human
review — NEVER described as confirmed accidents.
"""

from __future__ import annotations

import csv
import io
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from config.settings import DEFAULT_DB_PATH, REVIEW_STATUSES

DEFAULT_DB = DEFAULT_DB_PATH

EVENT_COLUMNS: tuple[str, ...] = (
    "id",
    "timestamp_utc",
    "video_name",
    "camera_zone_id",
    "frame_number",
    "event_category",
    "risk_score",
    "risk_level",
    "confidence",
    "explanation",
    "review_status",
)

_EXPECTED_COLUMNS_SQL: dict[str, str] = {
    "camera_zone_id": "TEXT NOT NULL DEFAULT 'default_zone'",
    "event_category": "TEXT NOT NULL DEFAULT 'HARP_OCCLUSION_CANDIDATE'",
    "confidence": "TEXT NOT NULL DEFAULT 'Low (unspecified)'",
    "review_status": "TEXT NOT NULL DEFAULT 'Pending Review'",
}


def _ensure_schema(conn: sqlite3.Connection) -> None:
    """Create tables if missing and migrate older starter databases safely."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS risk_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp_utc TEXT NOT NULL,
            video_name TEXT NOT NULL,
            camera_zone_id TEXT NOT NULL DEFAULT 'default_zone',
            frame_number INTEGER NOT NULL,
            event_category TEXT NOT NULL DEFAULT 'HARP_OCCLUSION_CANDIDATE',
            risk_score REAL NOT NULL,
            risk_level TEXT NOT NULL,
            confidence TEXT NOT NULL DEFAULT 'Low (unspecified)',
            explanation TEXT NOT NULL,
            review_status TEXT NOT NULL DEFAULT 'Pending Review'
        )
        """
    )

    # Migrate legacy starter DB schemas missing newly required fields.
    existing = {
        row[1] for row in conn.execute("PRAGMA table_info(risk_events)").fetchall()
    }
    for col_name, col_def in _EXPECTED_COLUMNS_SQL.items():
        if col_name not in existing:
            conn.execute(f"ALTER TABLE risk_events ADD COLUMN {col_name} {col_def}")

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS analysis_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at_utc TEXT NOT NULL,
            video_name TEXT NOT NULL,
            camera_zone_id TEXT NOT NULL,
            frames_processed INTEGER NOT NULL,
            total_detections INTEGER NOT NULL,
            candidate_events INTEGER NOT NULL,
            mean_fps REAL NOT NULL,
            model_name TEXT NOT NULL,
            tracking_enabled INTEGER NOT NULL DEFAULT 1,
            class_counts_json TEXT NOT NULL DEFAULT '{}',
            mean_inference_ms REAL NOT NULL DEFAULT 0.0
        )
        """
    )

    # Migrate legacy analysis_runs schemas missing per-class counts / inference latency.
    existing_runs = {
        row[1] for row in conn.execute("PRAGMA table_info(analysis_runs)").fetchall()
    }
    if "class_counts_json" not in existing_runs:
        conn.execute("ALTER TABLE analysis_runs ADD COLUMN class_counts_json TEXT NOT NULL DEFAULT '{}'")
    if "mean_inference_ms" not in existing_runs:
        conn.execute("ALTER TABLE analysis_runs ADD COLUMN mean_inference_ms REAL NOT NULL DEFAULT 0.0")
    conn.commit()


def connect(db_path: str | Path = DEFAULT_DB) -> sqlite3.Connection:
    """Open (and initialize/migrate) the ROAD MEMORY SQLite database."""
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    _ensure_schema(conn)
    return conn


def save_event(
    video_name: str,
    frame_number: int,
    level: str,
    score: float,
    explanation: str,
    db_path: str | Path = DEFAULT_DB,
    camera_zone_id: str = "default_zone",
    event_category: str = "HARP_OCCLUSION_CANDIDATE",
    confidence: str = "Low (rule-based)",
    review_status: str = "Pending Review",
    timestamp_utc: str | None = None,
) -> int:
    """Insert a candidate risk event and return its assigned event ID."""
    if not video_name:
        raise ValueError("video_name cannot be empty.")
    if review_status not in REVIEW_STATUSES:
        raise ValueError(f"Invalid review_status '{review_status}'. Allowed: {REVIEW_STATUSES}")

    ts = timestamp_utc or datetime.now(timezone.utc).isoformat()
    clamped_score = round(max(0.0, min(1.0, float(score))), 4)

    with connect(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO risk_events (
                timestamp_utc, video_name, camera_zone_id, frame_number,
                event_category, risk_score, risk_level, confidence,
                explanation, review_status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ts,
                video_name,
                camera_zone_id,
                int(frame_number),
                event_category,
                clamped_score,
                level,
                confidence,
                explanation,
                review_status,
            ),
        )
        conn.commit()
        return int(cursor.lastrowid)


def get_events(db_path: str | Path = DEFAULT_DB, limit: int = 500) -> list[tuple[Any, ...]]:
    """Retrieve recent candidate risk events as tuples matching ``EVENT_COLUMNS``."""
    cols = ", ".join(EVENT_COLUMNS)
    with connect(db_path) as conn:
        return conn.execute(
            f"SELECT {cols} FROM risk_events ORDER BY id DESC LIMIT ?",
            (int(limit),),
        ).fetchall()


def query_events(
    db_path: str | Path = DEFAULT_DB,
    event_category: str | None = None,
    risk_level: str | None = None,
    review_status: str | None = None,
    video_name: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    limit: int = 1000,
) -> list[dict[str, Any]]:
    """Filter candidate events and return them as dicts."""
    clauses: list[str] = []
    params: list[Any] = []

    if event_category and event_category != "All":
        clauses.append("event_category = ?")
        params.append(event_category)
    if risk_level and risk_level != "All":
        clauses.append("risk_level = ?")
        params.append(risk_level)
    if review_status and review_status != "All":
        clauses.append("review_status = ?")
        params.append(review_status)
    if video_name and video_name != "All":
        clauses.append("video_name = ?")
        params.append(video_name)
    if start_date:
        clauses.append("substr(timestamp_utc, 1, 10) >= ?")
        params.append(start_date)
    if end_date:
        clauses.append("substr(timestamp_utc, 1, 10) <= ?")
        params.append(end_date)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    cols = ", ".join(EVENT_COLUMNS)
    params.append(int(limit))

    with connect(db_path) as conn:
        rows = conn.execute(
            f"SELECT {cols} FROM risk_events {where_sql} ORDER BY id DESC LIMIT ?",
            tuple(params),
        ).fetchall()
    return [dict(zip(EVENT_COLUMNS, row)) for row in rows]


def update_review_status(
    event_id: int,
    new_status: str,
    db_path: str | Path = DEFAULT_DB,
) -> bool:
    """Update the human review status of a stored event. Returns True if updated."""
    if new_status not in REVIEW_STATUSES:
        raise ValueError(f"Invalid review status '{new_status}'. Allowed: {REVIEW_STATUSES}")
    with connect(db_path) as conn:
        cursor = conn.execute(
            "UPDATE risk_events SET review_status = ? WHERE id = ?",
            (new_status, int(event_id)),
        )
        conn.commit()
        return cursor.rowcount > 0


def save_analysis_run(
    video_name: str,
    camera_zone_id: str,
    frames_processed: int,
    total_detections: int,
    candidate_events: int,
    mean_fps: float,
    model_name: str,
    tracking_enabled: bool = True,
    db_path: str | Path = DEFAULT_DB,
    class_counts: dict[str, int] | None = None,
    mean_inference_ms: float = 0.0,
) -> int:
    """Record summary metadata from an actual video analysis run."""
    counts_json = json.dumps(
        {str(k): int(v) for k, v in (class_counts or {}).items()}
    )
    inf_ms = (
        float(mean_inference_ms)
        if mean_inference_ms and mean_inference_ms > 0
        else ((1000.0 / float(mean_fps)) if mean_fps and mean_fps > 0 else 0.0)
    )
    with connect(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO analysis_runs (
                created_at_utc, video_name, camera_zone_id, frames_processed,
                total_detections, candidate_events, mean_fps, model_name,
                tracking_enabled, class_counts_json, mean_inference_ms
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                datetime.now(timezone.utc).isoformat(),
                video_name,
                camera_zone_id,
                int(frames_processed),
                int(total_detections),
                int(candidate_events),
                round(float(mean_fps), 3),
                model_name,
                1 if tracking_enabled else 0,
                counts_json,
                round(inf_ms, 2),
            ),
        )
        conn.commit()
        return int(cursor.lastrowid)


def get_analysis_runs(
    db_path: str | Path = DEFAULT_DB,
    limit: int = 200,
) -> list[dict[str, Any]]:
    """Retrieve recorded video analysis runs."""
    cols = (
        "id",
        "created_at_utc",
        "video_name",
        "camera_zone_id",
        "frames_processed",
        "total_detections",
        "candidate_events",
        "mean_fps",
        "model_name",
        "tracking_enabled",
        "class_counts_json",
        "mean_inference_ms",
    )
    with connect(db_path) as conn:
        rows = conn.execute(
            f"SELECT {', '.join(cols)} FROM analysis_runs ORDER BY id DESC LIMIT ?",
            (int(limit),),
        ).fetchall()
    parsed_rows: list[dict[str, Any]] = []
    for row in rows:
        item = dict(zip(cols, row))
        try:
            item["class_counts"] = json.loads(item.get("class_counts_json") or "{}")
        except (TypeError, json.JSONDecodeError):
            item["class_counts"] = {}
        parsed_rows.append(item)
    return parsed_rows


def get_overview_metrics(db_path: str | Path = DEFAULT_DB) -> dict[str, Any]:
    """Compute real overview metrics strictly from stored SQLite records."""
    with connect(db_path) as conn:
        run_row = conn.execute(
            """
            SELECT COUNT(*), COALESCE(SUM(total_detections), 0),
                   COALESCE(AVG(NULLIF(mean_fps, 0)), 0.0),
                   COALESCE(AVG(NULLIF(mean_inference_ms, 0)), 0.0)
            FROM analysis_runs
            """
        ).fetchone()
        raw_class_rows = conn.execute("SELECT class_counts_json FROM analysis_runs").fetchall()
        event_count = conn.execute("SELECT COUNT(*) FROM risk_events").fetchone()[0]
        reviewed_count = conn.execute(
            "SELECT COUNT(*) FROM risk_events WHERE review_status != 'Pending Review'"
        ).fetchone()[0]
        category_counts = dict(
            conn.execute(
                "SELECT event_category, COUNT(*) FROM risk_events GROUP BY event_category"
            ).fetchall()
        )
        zone_counts = dict(
            conn.execute(
                "SELECT camera_zone_id, COUNT(*) FROM risk_events GROUP BY camera_zone_id"
            ).fetchall()
        )

    class_totals: dict[str, int] = {}
    for (raw_json,) in raw_class_rows:
        try:
            parsed = json.loads(raw_json or "{}")
        except (TypeError, json.JSONDecodeError):
            continue
        if isinstance(parsed, dict):
            for cls_name, cnt in parsed.items():
                class_totals[str(cls_name)] = class_totals.get(str(cls_name), 0) + int(cnt or 0)

    return {
        "videos_analyzed": int(run_row[0] or 0),
        "total_detections": int(run_row[1] or 0),
        "mean_fps": round(float(run_row[2] or 0.0), 2),
        "mean_inference_ms": round(float(run_row[3] or 0.0), 1),
        "candidate_events": int(event_count),
        "reviewed_events": int(reviewed_count),
        "category_counts": category_counts,
        "zone_counts": zone_counts,
        "class_counts": class_totals,
    }


def export_events_csv(
    db_path: str | Path = DEFAULT_DB,
    only_reviewed: bool = False,
    events: list[dict[str, Any]] | None = None,
) -> str:
    """Serialize candidate event records to CSV string."""
    records = events if events is not None else query_events(db_path=db_path, limit=10000)
    if only_reviewed:
        records = [r for r in records if r.get("review_status") != "Pending Review"]

    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=list(EVENT_COLUMNS))
    writer.writeheader()
    for row in records:
        writer.writerow({k: row.get(k, "") for k in EVENT_COLUMNS})
    return buf.getvalue()


def reset_database(db_path: str | Path = DEFAULT_DB) -> None:
    """Clear all stored candidate events and analysis runs."""
    with connect(db_path) as conn:
        conn.execute("DELETE FROM risk_events")
        conn.execute("DELETE FROM analysis_runs")
        conn.commit()
