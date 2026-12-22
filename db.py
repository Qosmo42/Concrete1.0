import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional
from config import DB_PATH


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS internships (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source TEXT NOT NULL,
                title TEXT NOT NULL,
                company TEXT NOT NULL,
                location TEXT DEFAULT '',
                stipend TEXT DEFAULT '',
                stipend_inr INTEGER DEFAULT 0,
                duration TEXT DEFAULT '',
                url TEXT UNIQUE NOT NULL,
                summary TEXT DEFAULT '',
                match_score INTEGER DEFAULT 0,
                status TEXT DEFAULT 'pending',
                cover_note TEXT DEFAULT '',
                applied_at TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                screenshot_path TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS activity_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                internship_id INTEGER,
                event TEXT NOT NULL,
                details TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )


def log_event(event: str, details: str = "", internship_id: Optional[int] = None) -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO activity_log (internship_id, event, details, created_at) VALUES (?, ?, ?, ?)",
            (internship_id, event, details, datetime.now().isoformat(timespec="seconds")),
        )


def upsert_internship(item: Dict[str, Any]) -> bool:
    """Insert a new internship if its URL hasn't been seen yet. Returns True if inserted."""
    with get_conn() as conn:
        cur = conn.execute(
            """
            INSERT OR IGNORE INTO internships
            (source, title, company, location, stipend, stipend_inr, duration, url, summary, match_score, status, cover_note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
            """,
            (
                item["source"],
                item["title"],
                item["company"],
                item.get("location", ""),
                item.get("stipend", ""),
                int(item.get("stipend_inr", 0) or 0),
                item.get("duration", ""),
                item["url"],
                item.get("summary", ""),
                int(item.get("match_score", 0) or 0),
                item.get("cover_note", ""),
                datetime.now().isoformat(timespec="seconds"),
            ),
        )
        return cur.rowcount > 0


def list_internships(statuses: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        if statuses:
            placeholders = ",".join("?" for _ in statuses)
            rows = conn.execute(
                f"SELECT * FROM internships WHERE status IN ({placeholders}) ORDER BY match_score DESC, id DESC",
                statuses,
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM internships ORDER BY match_score DESC, id DESC"
            ).fetchall()
        return [dict(r) for r in rows]


def update_status(
    internship_id: int,
    status: str,
    cover_note: Optional[str] = None,
    notes: Optional[str] = None,
    screenshot_path: Optional[str] = None,
) -> None:
    fields = ["status = ?"]
    params: List[Any] = [status]
    if cover_note is not None:
        fields.append("cover_note = ?")
        params.append(cover_note)
    if notes is not None:
        fields.append("notes = ?")
        params.append(notes)
    if screenshot_path is not None:
        fields.append("screenshot_path = ?")
        params.append(screenshot_path)
    if status == "applied":
        fields.append("applied_at = ?")
        params.append(datetime.now().isoformat(timespec="seconds"))
    params.append(internship_id)
    with get_conn() as conn:
        conn.execute(f"UPDATE internships SET {', '.join(fields)} WHERE id = ?", params)
    log_event(f"status:{status}", notes or "", internship_id)


def get_applied_today_count() -> int:
    today = datetime.now().strftime("%Y-%m-%d")
    with get_conn() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS c FROM internships WHERE status = 'applied' AND applied_at LIKE ?",
            (f"{today}%",),
        ).fetchone()
        return int(row["c"]) if row else 0


def get_recent_logs(limit: int = 30) -> List[Dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM activity_log ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
        return [dict(r) for r in rows]
