"""Durable request journal and portable state-transfer envelope."""

import hashlib
import json
import sqlite3
from pathlib import Path
from typing import NamedTuple


FORMAT = "exposure-journal-v1"


def encode_json(value):
    return json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(",", ":"), allow_nan=False)


class Event(NamedTuple):
    caller: str
    key: str
    path: str
    body: str
    status: int
    response: str


def _checksum(reset, events):
    checksum = hashlib.sha256()
    for record in (FORMAT, reset):
        checksum.update(encode_json(record).encode("ascii"))
        checksum.update(b"\n")
    for event in events:
        checksum.update(encode_json(event).encode("ascii"))
        checksum.update(b"\n")
    return checksum.hexdigest()


def read_export(document):
    if (
        not isinstance(document, dict)
        or document.keys() != {"format", "reset", "events", "checksum"}
        or document["format"] != FORMAT
        or (document["reset"] is not None and not isinstance(document["reset"], str))
        or not isinstance(document["events"], list)
        or not isinstance(document["checksum"], str)
    ):
        raise ValueError("invalid journal envelope")
    reset, records = document["reset"], document["events"]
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
    if document["checksum"] != _checksum(reset, events):
        raise ValueError("journal checksum mismatch")
    return reset, events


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

    def replace(self, reset, events=()):
        with self.db:
            self.db.execute("DELETE FROM events")
            self.db.execute("DELETE FROM reset")
            if reset is not None:
                self.db.execute("INSERT INTO reset (singleton, body) VALUES (1, ?)", (reset,))
            self.db.executemany(
                "INSERT INTO events (caller, key, path, body, status, response) VALUES (?, ?, ?, ?, ?, ?)",
                events,
            )

    def export(self):
        reset = self.initial()
        events = list(self.events())
        return {"format": FORMAT, "reset": reset, "events": events, "checksum": _checksum(reset, events)}
