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
        qty INTEGER NOT NULL CHECK(qty > 0), expires INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'live' CHECK(status IN ('live','confirmed','cancelled')),
        sale_id INTEGER
    )""")
    # Migrate holds tables created before confirm/cancel existed.
    cols = {r[1] for r in db.execute("PRAGMA table_info(holds)")}
    if "status" not in cols:
        db.execute("ALTER TABLE holds ADD COLUMN status TEXT NOT NULL DEFAULT 'live'")
    if "sale_id" not in cols:
        db.execute("ALTER TABLE holds ADD COLUMN sale_id INTEGER")
    return db


def create(db, code, capacity):
    db.execute("BEGIN IMMEDIATE")
    try:
        db.execute("INSERT INTO shows VALUES (?,?)", (code, capacity))
        db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise


def _resolve_now(now):
    if now is None:
        return int(time.time())
    if type(now) is not int:
        raise ValueError("invalid time")
    return now


def _positive_int(value, message):
    if type(value) is not int or value <= 0:
        raise ValueError(message)


def available(db, code, *, now=None):
    now = _resolve_now(now)
    row = db.execute("SELECT capacity FROM shows WHERE code=?", (code,)).fetchone()
    if row is None:
        raise ValueError("unknown show")
    sold = db.execute("SELECT coalesce(sum(qty),0) FROM sales WHERE code=?", (code,)).fetchone()[0]
    held = db.execute(
        "SELECT coalesce(sum(qty),0) FROM holds WHERE code=? AND status='live' AND expires > ?",
        (code, now),
    ).fetchone()[0]
    return row[0] - sold - held


def buy(db, code, qty, *, now=None):
    _positive_int(qty, "invalid quantity")
    now = _resolve_now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        if available(db, code, now=now) < qty:
            raise ValueError("sold out")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid
        db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise
    return sale_id


def hold(db, code, qty, token, ttl, *, now=None):
    _positive_int(qty, "invalid quantity")
    _positive_int(ttl, "invalid ttl")
    if type(token) is not str or not token.strip():
        raise ValueError("invalid token")
    now = _resolve_now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        if db.execute("SELECT 1 FROM shows WHERE code=?", (code,)).fetchone() is None:
            raise ValueError("unknown show")
        if db.execute("SELECT 1 FROM holds WHERE token=?", (token,)).fetchone() is not None:
            raise ValueError("duplicate token")
        if available(db, code, now=now) < qty:
            raise ValueError("sold out")
        expires = now + ttl
        db.execute("INSERT INTO holds(token,code,qty,expires,status) VALUES (?,?,?,?,'live')",
                   (token, code, qty, expires))
        db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise
    return expires


def _get_hold(db, token):
    if type(token) is not str or not token.strip():
        raise ValueError("invalid token")
    return db.execute(
        "SELECT code, qty, expires, status, sale_id FROM holds WHERE token=?", (token,)
    ).fetchone()


def confirm(db, token, *, now=None):
    now = _resolve_now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        row = _get_hold(db, token)
        if row is None:
            raise ValueError("unknown hold")
        code, qty, expires, status, sale_id = row
        if status == "confirmed":
            db.execute("COMMIT")
            return sale_id
        if status == "cancelled":
            raise ValueError("hold cancelled")
        if expires <= now:
            raise ValueError("hold expired")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid
        db.execute("UPDATE holds SET status='confirmed', sale_id=? WHERE token=?", (sale_id, token))
        db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise
    return sale_id


def cancel(db, token, *, now=None):
    now = _resolve_now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        row = _get_hold(db, token)
        if row is None or row[3] != "live" or row[2] <= now:
            db.execute("COMMIT")
            return False
        db.execute("UPDATE holds SET status='cancelled' WHERE token=?", (token,))
        db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise
    return True


def report(db, *, now=None):
    now = _resolve_now(now)
    rows = db.execute("""
        SELECT s.code, s.capacity,
               coalesce(sold.qty, 0),
               coalesce(held.qty, 0)
        FROM shows s
        LEFT JOIN (SELECT code, sum(qty) AS qty FROM sales GROUP BY code) sold
               ON sold.code = s.code
        LEFT JOIN (SELECT code, sum(qty) AS qty FROM holds
                   WHERE status='live' AND expires > ? GROUP BY code) held
               ON held.code = s.code
        ORDER BY s.code""", (now,)).fetchall()
    return [
        {"code": code, "capacity": capacity, "sold": sold, "held": held,
         "available": capacity - sold - held}
        for code, capacity, sold, held in rows
    ]
