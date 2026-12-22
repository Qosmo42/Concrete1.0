"""General admission inventory. All operations share an open SQLite connection."""
import sqlite3
import time


def connect(path):
    db = sqlite3.connect(path, isolation_level=None, timeout=5)
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("""CREATE TABLE IF NOT EXISTS shows (
        code TEXT PRIMARY KEY, capacity INTEGER NOT NULL CHECK(capacity >= 0)
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY, code TEXT NOT NULL REFERENCES shows(code),
        qty INTEGER NOT NULL CHECK(qty > 0)
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS holds (
        token TEXT PRIMARY KEY, code TEXT NOT NULL REFERENCES shows(code),
        qty INTEGER NOT NULL CHECK(qty > 0), expiry INTEGER NOT NULL,
        sale_id INTEGER, cancelled INTEGER NOT NULL DEFAULT 0
    )""")
    cols = {r[1] for r in db.execute("PRAGMA table_info(holds)")}
    if "sale_id" not in cols:
        db.execute("ALTER TABLE holds ADD COLUMN sale_id INTEGER")
    if "cancelled" not in cols:
        db.execute("ALTER TABLE holds ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0")
    return db


def _txn(db):
    db.execute("BEGIN IMMEDIATE")
    return db


def _commit(db):
    db.execute("COMMIT")


def _rollback(db):
    if db.in_transaction:
        db.execute("ROLLBACK")


def create(db, code, capacity):
    _txn(db)
    try:
        db.execute("INSERT INTO shows VALUES (?,?)", (code, capacity))
        _commit(db)
    except BaseException:
        _rollback(db)
        raise


def _now(now):
    if now is None:
        return int(time.time())
    if type(now) is not int:
        raise ValueError("invalid time")
    return now


def _positive_int(value, name):
    if type(value) is not int or value <= 0:
        raise ValueError(f"invalid {name}")


def available(db, code, *, now=None):
    now = _now(now)
    row = db.execute("SELECT capacity FROM shows WHERE code=?", (code,)).fetchone()
    if row is None:
        raise ValueError("unknown show")
    sold = db.execute("SELECT coalesce(sum(qty),0) FROM sales WHERE code=?", (code,)).fetchone()[0]
    held = db.execute(
        "SELECT coalesce(sum(qty),0) FROM holds WHERE code=? AND expiry > ? AND cancelled=0 AND sale_id IS NULL", (code, now)
    ).fetchone()[0]
    return row[0] - sold - held


def hold(db, code, qty, token, ttl, *, now=None):
    now = _now(now)
    _positive_int(qty, "quantity")
    _positive_int(ttl, "ttl")
    if type(token) is not str or not token.strip():
        raise ValueError("invalid token")
    _txn(db)
    try:
        if db.execute("SELECT 1 FROM shows WHERE code=?", (code,)).fetchone() is None:
            raise ValueError("unknown show")
        if db.execute("SELECT 1 FROM holds WHERE token=?", (token,)).fetchone() is not None:
            raise ValueError("duplicate token")
        if available(db, code, now=now) < qty:
            raise ValueError("sold out")
        expiry = now + ttl
        db.execute("INSERT INTO holds(token,code,qty,expiry) VALUES (?,?,?,?)", (token, code, qty, expiry))
        _commit(db)
        return expiry
    except sqlite3.IntegrityError:
        _rollback(db)
        raise ValueError("duplicate token")
    except BaseException:
        _rollback(db)
        raise


def confirm(db, token, *, now=None):
    now = _now(now)
    _txn(db)
    try:
        row = db.execute("SELECT code, qty, expiry, sale_id, cancelled FROM holds WHERE token=?", (token,)).fetchone()
        if row is None:
            raise ValueError("unknown hold")
        if row[3] is not None:
            _commit(db)
            return row[3]
        if row[4] or row[2] <= now:
            raise ValueError("hold not live")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (row[0], row[1])).lastrowid
        db.execute("UPDATE holds SET sale_id=? WHERE token=?", (sale_id, token))
        _commit(db)
        return sale_id
    except BaseException:
        _rollback(db)
        raise


def cancel(db, token, *, now=None):
    now = _now(now)
    _txn(db)
    try:
        row = db.execute("SELECT expiry, sale_id, cancelled FROM holds WHERE token=?", (token,)).fetchone()
        live = row is not None and row[1] is None and not row[2] and row[0] > now
        if live:
            db.execute("UPDATE holds SET cancelled=1 WHERE token=?", (token,))
        _commit(db)
        return live
    except BaseException:
        _rollback(db)
        raise


def buy(db, code, qty, *, now=None):
    _positive_int(qty, "quantity")
    _txn(db)
    try:
        if available(db, code, now=now) < qty:
            raise ValueError("sold out")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid
        _commit(db)
        return sale_id
    except BaseException:
        _rollback(db)
        raise


def report(db, *, now=None):
    now = _now(now)
    rows = db.execute("""
        SELECT s.code, s.capacity,
               coalesce(sold.qty, 0), coalesce(held.qty, 0)
        FROM shows s
        LEFT JOIN (SELECT code, sum(qty) AS qty FROM sales GROUP BY code) sold ON sold.code = s.code
        LEFT JOIN (SELECT code, sum(qty) AS qty FROM holds
                   WHERE expiry > ? AND cancelled=0 AND sale_id IS NULL GROUP BY code) held ON held.code = s.code
        ORDER BY s.code
    """, (now,)).fetchall()
    return [
        {"code": code, "capacity": capacity, "sold": sold, "held": held,
         "available": capacity - sold - held}
        for code, capacity, sold, held in rows
    ]
