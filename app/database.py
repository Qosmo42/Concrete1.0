import sqlite3
from pathlib import Path
from datetime import datetime

ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "sentinel.db"

def init_db():
    with sqlite3.connect(DB_PATH) as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS scans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scanned_at TEXT NOT NULL,
                file_path TEXT NOT NULL,
                sha256 TEXT,
                status TEXT NOT NULL,
                details TEXT
            )
        """)

def add_scan(file_path, sha256, status, details=""):
    with sqlite3.connect(DB_PATH) as con:
        con.execute(
            "INSERT INTO scans(scanned_at,file_path,sha256,status,details) VALUES(?,?,?,?,?)",
            (datetime.now().isoformat(timespec="seconds"), str(file_path), sha256, status, details)
        )

def get_scans(limit=250):
    with sqlite3.connect(DB_PATH) as con:
        return con.execute(
            "SELECT scanned_at,file_path,sha256,status,details FROM scans ORDER BY id DESC LIMIT ?",
            (limit,)
        ).fetchall()
