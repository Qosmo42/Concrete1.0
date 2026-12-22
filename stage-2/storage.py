"""Durable request journal and portable state-transfer envelope."""

import hashlib
import json
import sqlite3
from pathlib import Path
from typing import NamedTuple


LEGACY_FORMAT = "exposure-journal-v1"
FORMAT = "exposure-journal-v2"


def encode_json(value):
    return json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(",", ":"), allow_nan=False)


class Event(NamedTuple):
    caller: str
    key: str
    path: str
    body: str
    status: int
    response: str


def _checksum(format_name, reset, events, legacy_count):
    checksum = hashlib.sha256()
    header = (format_name, reset) if format_name == LEGACY_FORMAT else (format_name, reset, legacy_count)
    for record in header:
        checksum.update(encode_json(record).encode("ascii"))
        checksum.update(b"\n")
    for event in events:
        checksum.update(encode_json(event).encode("ascii"))
        checksum.update(b"\n")
    return checksum.hexdigest()


def read_export(document):
    if not isinstance(document, dict):
        raise ValueError("invalid journal envelope")
    format_name = document.get("format")
    fields = {"format", "reset", "events", "checksum"}
    if format_name == FORMAT:
        fields.add("legacy_count")
    if (
        format_name not in (FORMAT, LEGACY_FORMAT)
        or document.keys() != fields
        or (document["reset"] is not None and not isinstance(document["reset"], str))
        or not isinstance(document["events"], list)
        or not isinstance(document["checksum"], str)
    ):
        raise ValueError("invalid journal envelope")
    reset, records = document["reset"], document["events"]
    legacy_count = len(records) if format_name == LEGACY_FORMAT else document["legacy_count"]
    if type(legacy_count) is not int or not 0 <= legacy_count <= len(records):
        raise ValueError("invalid legacy journal length")
    events = []
    for record in records:
        if (
            not isinstance(record, list)
            or len(record) != len(Event._fields)
            or not all(type(value) is str for value in record[:4])
            or type(record[4]) is not int
            or type(record[5]) is not str
        ):
            raise ValueError("invalid journal event")
        events.append(Event(*record))
    if document["checksum"] != _checksum(format_name, reset, events, legacy_count):
        raise ValueError("journal checksum mismatch")
    return reset, events, legacy_count


def export_document(reset, events, legacy_count):
    return {
        "format": FORMAT, "reset": reset, "events": events, "legacy_count": legacy_count,
        "checksum": _checksum(FORMAT, reset, events, legacy_count),
    }


class Journal:
    def __init__(self, filename):
        if filename != ":memory:":
            Path(filename).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(filename, check_same_thread=False)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS reset (
                singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
                body TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS events (
                sequence INTEGER PRIMARY KEY,
                caller TEXT NOT NULL,
                key TEXT NOT NULL,
                path TEXT NOT NULL,
                body TEXT NOT NULL,
                status INTEGER NOT NULL,
                response TEXT NOT NULL,
                UNIQUE (caller, key)
            );
            CREATE TABLE IF NOT EXISTS journal_version (
                singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
                legacy_count INTEGER NOT NULL CHECK (legacy_count >= 0)
            );
            INSERT OR IGNORE INTO journal_version (singleton, legacy_count)
                SELECT 1, (SELECT COUNT(*) FROM events)
                WHERE NOT EXISTS (SELECT 1 FROM journal_version);
        """)

    def close(self):
        self.db.close()

    def initial(self):
        row = self.db.execute("SELECT body FROM reset WHERE singleton = 1").fetchone()
        return row[0] if row else None

    def events(self):
        rows = self.db.execute("""
            SELECT caller, key, path, body, status, response FROM events ORDER BY sequence
        """)
        return map(Event._make, rows)

    def legacy_count(self):
        return self.db.execute("SELECT legacy_count FROM journal_version WHERE singleton = 1").fetchone()[0]

    def lookup(self, caller, key):
        row = self.db.execute("""
            SELECT caller, key, path, body, status, response FROM events WHERE caller = ? AND key = ?
        """, (caller, key)).fetchone()
        return Event(*row) if row else None

    def append(self, event):
        with self.db:
            self.db.execute(
                "INSERT INTO events (caller, key, path, body, status, response) VALUES (?, ?, ?, ?, ?, ?)",
                event,
            )

    def replace(self, reset, events=(), legacy_count=0):
        with self.db:
            self.db.execute("DELETE FROM events")
            self.db.execute("DELETE FROM reset")
            if reset is not None:
                self.db.execute("INSERT INTO reset (singleton, body) VALUES (1, ?)", (reset,))
            self.db.executemany(
                "INSERT INTO events (caller, key, path, body, status, response) VALUES (?, ?, ?, ?, ?, ?)",
                events,
            )
            self.db.execute("UPDATE journal_version SET legacy_count = ? WHERE singleton = 1", (legacy_count,))
