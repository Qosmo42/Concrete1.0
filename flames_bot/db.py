"""SQLite storage: users, games, daily challenge and the Telegram file_id cache (all optional stats)."""
from __future__ import annotations

import asyncio
import os
import sqlite3
import threading
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (user_id INTEGER PRIMARY KEY, lang TEXT NOT NULL DEFAULT 'en', first_seen TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name1 TEXT NOT NULL, name2 TEXT NOT NULL,
    letter TEXT NOT NULL, pct INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'manual', created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_games_user ON games (user_id, id DESC);
CREATE TABLE IF NOT EXISTS daily (
    user_id INTEGER NOT NULL, day TEXT NOT NULL, guess TEXT NOT NULL, answer TEXT NOT NULL, correct INTEGER NOT NULL,
    PRIMARY KEY (user_id, day));
CREATE TABLE IF NOT EXISTS media (key TEXT PRIMARY KEY, file_id TEXT NOT NULL);
"""


def today() -> str:
    return datetime.now(timezone.utc).date().isoformat()


class Database:
    def __init__(self, path: str) -> None:
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._lock = threading.Lock()
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA synchronous=NORMAL")
            self._conn.executescript(SCHEMA)
            self._conn.commit()

    def _run(self, sql: str, params: tuple = (), fetch: Optional[str] = None):
        with self._lock:
            cur = self._conn.execute(sql, params)
            out = cur.fetchone() if fetch == "one" else cur.fetchall() if fetch == "all" else cur.rowcount
            self._conn.commit()
        return out

    # ---- users
    def ensure_user(self, uid: int, default_lang: str = "en") -> str:
        self._run("INSERT OR IGNORE INTO users (user_id, lang, first_seen) VALUES (?, ?, ?)",
                  (uid, default_lang, datetime.now(timezone.utc).isoformat(timespec="seconds")))
        return self._run("SELECT lang FROM users WHERE user_id = ?", (uid,), "one")[0]

    def set_lang(self, uid: int, lang: str) -> None:
        self._run("UPDATE users SET lang = ? WHERE user_id = ?", (lang, uid))

    # ---- games
    def add_game(self, uid: int, n1: str, n2: str, letter: str, pct: int, source: str = "manual") -> None:
        self._run("INSERT INTO games (user_id, name1, name2, letter, pct, source, created_at) VALUES (?,?,?,?,?,?,?)",
                  (uid, n1, n2, letter, pct, source, datetime.now(timezone.utc).isoformat(timespec="seconds")))

    def recent(self, uid: int, limit: int = 5) -> List[Tuple[str, str, str, int]]:
        rows = self._run("SELECT name1, name2, letter, pct FROM games WHERE user_id = ? ORDER BY id DESC LIMIT ?",
                         (uid, limit), "all")
        return [tuple(r) for r in rows]  # type: ignore[misc]

    def total_games(self) -> int:
        return int(self._run("SELECT COUNT(*) FROM games", (), "one")[0])

    def stats(self, uid: int) -> Dict[str, Any]:
        games = int(self._run("SELECT COUNT(*) FROM games WHERE user_id = ?", (uid,), "one")[0])
        best = self._run("SELECT name1, name2, pct FROM games WHERE user_id = ? ORDER BY pct DESC, id DESC LIMIT 1", (uid,), "one")
        dist = Counter({l: c for l, c in self._run(
            "SELECT letter, COUNT(*) FROM games WHERE user_id = ? GROUP BY letter", (uid,), "all")})
        wins = int(self._run("SELECT COUNT(*) FROM daily WHERE user_id = ? AND correct = 1", (uid,), "one")[0])
        days = {r[0] for r in self._run("SELECT day FROM daily WHERE user_id = ?", (uid,), "all")}
        return {"games": games, "best": tuple(best) if best else None, "dist": dist, "wins": wins,
                "streak": streak(days)}

    # ---- daily challenge
    def daily_get(self, uid: int, day: str) -> Optional[Tuple[str, str, int]]:
        r = self._run("SELECT guess, answer, correct FROM daily WHERE user_id = ? AND day = ?", (uid, day), "one")
        return tuple(r) if r else None  # type: ignore[return-value]

    def daily_set(self, uid: int, day: str, guess: str, answer: str, correct: bool) -> bool:
        """True if recorded, False if today's challenge was already played (one attempt per day)."""
        return self._run("INSERT OR IGNORE INTO daily (user_id, day, guess, answer, correct) VALUES (?,?,?,?,?)",
                         (uid, day, guess, answer, int(correct))) == 1

    def delete_user_data(self, uid: int) -> None:
        self._run("DELETE FROM games WHERE user_id = ?", (uid,))
        self._run("DELETE FROM daily WHERE user_id = ?", (uid,))

    # ---- telegram file_id cache
    def media_get(self, key: str) -> Optional[str]:
        r = self._run("SELECT file_id FROM media WHERE key = ?", (key,), "one")
        return r[0] if r else None

    def media_set(self, key: str, file_id: str) -> None:
        self._run("INSERT INTO media (key, file_id) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET file_id = excluded.file_id", (key, file_id))

    def media_del(self, key: str) -> None:
        self._run("DELETE FROM media WHERE key = ?", (key,))

    def close(self) -> None:
        with self._lock:
            self._conn.close()


def streak(days: set, ref: Optional[date] = None) -> int:
    """Consecutive daily-challenge days ending today (or yesterday, so the streak survives until tonight)."""
    ref = ref or datetime.now(timezone.utc).date()
    cur = ref if ref.isoformat() in days else ref - timedelta(days=1)
    n = 0
    while cur.isoformat() in days:
        n += 1
        cur -= timedelta(days=1)
    return n


class AsyncDB:
    """`await adb.method(...)` runs the blocking Database method in a worker thread."""

    def __init__(self, db: Database) -> None:
        self.db = db

    def __getattr__(self, name: str):
        fn = getattr(self.db, name)

        async def call(*a, **k):
            return await asyncio.to_thread(fn, *a, **k)
        return call
