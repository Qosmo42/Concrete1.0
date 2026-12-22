import sqlite3
import time
from pathlib import Path

RANGES = {"user": (1000000001, 1999999999), "group": (2000000001, 2999999999)}

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS entity_map (
    account_id TEXT NOT NULL, kind TEXT NOT NULL, wx_id TEXT NOT NULL,
    ob_id INTEGER NOT NULL UNIQUE,
    display_name TEXT NOT NULL, updated_at INTEGER NOT NULL,
    PRIMARY KEY(account_id, kind, wx_id),
    CHECK ((kind='user' AND ob_id BETWEEN 1000000001 AND 1999999999)
        OR (kind='group' AND ob_id BETWEEN 2000000001 AND 2999999999))
);
CREATE TABLE IF NOT EXISTS msg_map (
    id INTEGER PRIMARY KEY AUTOINCREMENT CHECK(id BETWEEN 1 AND 999999999),
    account_id TEXT NOT NULL, wx_msg_id TEXT NOT NULL, server_id TEXT,
    thread_id TEXT NOT NULL, is_group INTEGER NOT NULL,
    sender_wx_id TEXT NOT NULL, preview TEXT NOT NULL, created_at INTEGER NOT NULL,
    reported INTEGER NOT NULL DEFAULT 0, recalled INTEGER NOT NULL DEFAULT 0,
    UNIQUE(account_id, wx_msg_id)
);
CREATE INDEX IF NOT EXISTS msg_map_server ON msg_map(account_id, server_id);
CREATE INDEX IF NOT EXISTS idx_msg_thread_id ON msg_map(account_id, thread_id, id DESC);
"""


class Store:
    """One connection per bridge. Transactions never cross an await."""

    def __init__(self, path: Path, account_id: str, self_id: int = 3800000001):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.account = account_id
        self.self_id = self_id
        self.db = sqlite3.connect(path)
        try:
            self.db.row_factory = sqlite3.Row
            self.db.executescript(SCHEMA)
            if self_id <= 2999999999 and (
                self.db.execute("SELECT 1 FROM entity_map WHERE ob_id=?", (self_id,)).fetchone()
                or self.db.execute("SELECT 1 FROM msg_map WHERE id=?", (self_id,)).fetchone()
            ):
                raise ValueError("self_id already allocated")
        except Exception:
            self.close()
            raise

    def close(self):
        self.db.close()

    def entity(self, kind, wx_id, name="") -> int:
        if not wx_id:
            raise ValueError("missing wx_id")
        low, high = RANGES[kind]
        with self.db as db:
            db.execute("BEGIN IMMEDIATE")
            key = (self.account, kind, wx_id)
            row = db.execute("SELECT ob_id,display_name FROM entity_map "
                             "WHERE account_id=? AND kind=? AND wx_id=?", key).fetchone()
            now = int(time.time())
            if row:
                if name and name != row["display_name"]:
                    db.execute("UPDATE entity_map SET display_name=?,updated_at=? WHERE ob_id=?",
                               (name, now, row["ob_id"]))
                return row["ob_id"]
            last = db.execute("SELECT MAX(ob_id) FROM entity_map WHERE ob_id BETWEEN ? AND ?",
                              (low, high)).fetchone()[0]
            ob_id = low if last is None else last + 1
            if ob_id == self.self_id:
                ob_id += 1
            if ob_id > high:
                raise OverflowError(f"{kind} ID space exhausted")
            db.execute("INSERT INTO entity_map VALUES (?,?,?,?,?,?)", (*key, ob_id, name, now))
            return ob_id

    def resolve(self, kind, ob_id) -> str:
        row = self.db.execute("SELECT wx_id FROM entity_map WHERE account_id=? AND kind=? AND ob_id=?",
                              (self.account, kind, int(ob_id))).fetchone()
        if not row:
            raise LookupError(f"unknown {kind} ID")
        return row[0]

    def entity_name(self, kind: str, ob_id) -> str:
        row = self.db.execute("SELECT display_name FROM entity_map "
                              "WHERE account_id=? AND kind=? AND ob_id=?",
                              (self.account, kind, ob_id)).fetchone()
        return row[0] if row else ""

    def by_wx(self, wx_id):
        return self.db.execute("SELECT * FROM msg_map WHERE account_id=? AND wx_msg_id=?",
                               (self.account, wx_id)).fetchone()

    def by_server_id(self, server_id: str):
        if not server_id:
            return None
        return self.db.execute("SELECT * FROM msg_map WHERE account_id=? AND server_id=? "
                               "ORDER BY wx_msg_id LIKE 'srv:%', id DESC LIMIT 1",
                               (self.account, str(server_id))).fetchone()

    def by_id(self, message_id):
        row = self.db.execute("SELECT * FROM msg_map WHERE account_id=? AND id=?",
                              (self.account, int(message_id))).fetchone()
        if not row:
            raise LookupError("unknown message_id")
        return row

    def remember(self, wx_id, thread="", sender="", preview="", created=None,
                 server_id=None, reported=False) -> int:
        if not wx_id:
            raise ValueError("missing WeChat message ID")
        with self.db as db:
            db.execute("BEGIN IMMEDIATE")
            row = self.by_wx(wx_id)
            if row:
                db.execute("""UPDATE msg_map SET server_id=COALESCE(?,server_id),
                    thread_id=?, is_group=?, sender_wx_id=?, preview=?, created_at=?,
                    reported=MAX(reported,?) WHERE id=?""",
                    (str(server_id) if server_id else None, thread or row["thread_id"],
                     (thread or row["thread_id"]).endswith("@chatroom"),
                     sender or row["sender_wx_id"], preview or row["preview"],
                     created or row["created_at"], reported, row["id"]))
                return row["id"]
            # Reserve a custom self_id even inside the autoincrement range.
            if self.self_id < 1000000000:
                seq = db.execute("SELECT seq FROM sqlite_sequence WHERE name='msg_map'").fetchone()
                if (seq[0] if seq else 0) + 1 == self.self_id:
                    db.execute("DELETE FROM sqlite_sequence WHERE name='msg_map'")
                    db.execute("INSERT INTO sqlite_sequence VALUES ('msg_map',?)", (self.self_id,))
            cur = db.execute("""INSERT INTO msg_map
                (account_id,wx_msg_id,server_id,thread_id,is_group,sender_wx_id,preview,created_at,reported)
                VALUES (?,?,?,?,?,?,?,?,?)""",
                (self.account, wx_id, str(server_id) if server_id else None, thread,
                 thread.endswith("@chatroom"), sender, preview, created or int(time.time()), reported))
            return cur.lastrowid

    def mark(self, message_id, *, recall=False):
        with self.db as db:
            column = "recalled" if recall else "reported"
            db.execute(f"UPDATE msg_map SET {column}=1 WHERE account_id=? AND id=?",
                       (self.account, message_id))

    def recent_messages(self, thread_id: str, limit: int = 20):
        rows = self.db.execute(
            "SELECT * FROM msg_map WHERE account_id=? AND thread_id=? "
            "ORDER BY id DESC LIMIT ?",
            (self.account, thread_id, max(1, min(int(limit), 100))),
        ).fetchall()
        return list(reversed(rows))


BridgeStore = Store
