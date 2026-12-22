"""Durable request journal and portable state-transfer envelope."""

import hashlib
import json
import sqlite3
from pathlib import Path
from typing import NamedTuple


STAGE_ONE = "exposure-journal-v1"
STAGE_TWO = "exposure-journal-v2"
STAGE_THREE = "exposure-journal-v3"
FORMAT = "exposure-journal-v4"


def encode_json(value):
    return json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(",", ":"), allow_nan=False)


class Event(NamedTuple):
    caller: str
    key: str
    path: str
    body: str
    status: int
    response: str


class JournalVersions(NamedTuple):
    legacy_count: int = 0
    previous_count: int = 0
    stage2_import: bool = False
    stage3_count: int | None = None


def _checksum(format_name, reset, events, versions):
    checksum = hashlib.sha256()
    header = (format_name, reset)
    if format_name == STAGE_TWO:
        header += (versions.legacy_count,)
    elif format_name == STAGE_THREE:
        header += versions[:3]
    elif format_name == FORMAT:
        header += versions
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
    if format_name in (STAGE_TWO, STAGE_THREE, FORMAT):
        fields.add("legacy_count")
    if format_name in (STAGE_THREE, FORMAT):
        fields.update(("previous_count", "stage2_import"))
    if format_name == FORMAT:
        fields.add("stage3_count")
    if (
        format_name not in (FORMAT, STAGE_THREE, STAGE_TWO, STAGE_ONE)
        or document.keys() != fields
        or (document["reset"] is not None and not isinstance(document["reset"], str))
        or not isinstance(document["events"], list)
        or not isinstance(document["checksum"], str)
    ):
        raise ValueError("invalid journal envelope")
    reset, records = document["reset"], document["events"]
    if format_name == STAGE_ONE:
        versions = JournalVersions(len(records), len(records))
    elif format_name == STAGE_TWO:
        versions = JournalVersions(document["legacy_count"], len(records), True)
    elif format_name == STAGE_THREE:
        versions = JournalVersions(
            document["legacy_count"], document["previous_count"], document["stage2_import"], len(records),
        )
    else:
        versions = JournalVersions(*(document[field] for field in JournalVersions._fields))
    legacy_count, previous_count, stage2_import, stage3_count = versions
    if (
        type(legacy_count) is not int or type(previous_count) is not int
        or not 0 <= legacy_count <= previous_count <= len(records)
        or type(stage2_import) is not bool
        or (not stage2_import and legacy_count != previous_count)
        or (stage3_count is not None and (
            type(stage3_count) is not int or not previous_count <= stage3_count <= len(records)
        ))
    ):
        raise ValueError("invalid journal version boundary")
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
    if document["checksum"] != _checksum(format_name, reset, events, versions):
        raise ValueError("journal checksum mismatch")
    return reset, events, versions


def export_document(reset, events, versions):
    return {
        "format": FORMAT, "reset": reset, "events": events, **versions._asdict(),
        "checksum": _checksum(FORMAT, reset, events, versions),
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
            CREATE TABLE IF NOT EXISTS journal_history (
                singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
                legacy_count INTEGER NOT NULL CHECK (legacy_count >= 0),
                previous_count INTEGER NOT NULL CHECK (previous_count >= legacy_count),
                stage2_import INTEGER NOT NULL CHECK (stage2_import IN (0, 1)),
                stage3_count INTEGER CHECK (stage3_count >= previous_count)
            );
        """)
        columns = {row[1] for row in self.db.execute("PRAGMA table_info(journal_history)")}
        if "stage3_count" not in columns:
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self.db.execute("ALTER TABLE journal_history ADD COLUMN stage3_count INTEGER")
                self.db.execute("UPDATE journal_history SET stage3_count = (SELECT COUNT(*) FROM events)")
        if self.db.execute("SELECT 1 FROM journal_history WHERE singleton = 1").fetchone() is None:
            previous_count = self.db.execute("SELECT COUNT(*) FROM events").fetchone()[0]
            stage2_import = self.db.execute("""
                SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'journal_version'
            """).fetchone() is not None
            legacy_count = previous_count
            if stage2_import:
                legacy_count = self.db.execute("SELECT legacy_count FROM journal_version WHERE singleton = 1").fetchone()[0]
            with self.db:
                self.db.execute("""
                    INSERT INTO journal_history (singleton, legacy_count, previous_count, stage2_import)
                    VALUES (1, ?, ?, ?)
                """, (legacy_count, previous_count, stage2_import))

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

    def versions(self):
        legacy_count, previous_count, stage2_import, stage3_count = self.db.execute("""
            SELECT legacy_count, previous_count, stage2_import, stage3_count
            FROM journal_history WHERE singleton = 1
        """).fetchone()
        return JournalVersions(legacy_count, previous_count, bool(stage2_import), stage3_count)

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

    def replace(self, reset, events=(), versions=JournalVersions()):
        with self.db:
            self.db.execute("DELETE FROM events")
            self.db.execute("DELETE FROM reset")
            if reset is not None:
                self.db.execute("INSERT INTO reset (singleton, body) VALUES (1, ?)", (reset,))
            self.db.executemany(
                "INSERT INTO events (caller, key, path, body, status, response) VALUES (?, ?, ?, ?, ?, ?)",
                events,
            )
            self.db.execute("""
                UPDATE journal_history
                SET legacy_count = ?, previous_count = ?, stage2_import = ?, stage3_count = ?
                WHERE singleton = 1
            """, versions)
