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
        sale_id INTEGER, cancelled INTEGER NOT NULL DEFAULT 0
    )""")
    cols = {r[1] for r in db.execute("PRAGMA table_info(holds)")}
    if "sale_id" not in cols:
        db.execute("ALTER TABLE holds ADD COLUMN sale_id INTEGER")
    if "cancelled" not in cols:
        db.execute("ALTER TABLE holds ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0")
    return db


def create(db, code, capacity):
    db.execute("INSERT INTO shows VALUES (?,?)", (code, capacity))


def _now(now):
    if now is None:
        return int(time.time())
    if type(now) is not int:
        raise ValueError("invalid time")
    return now


def available(db, code, *, now=None):
    now = _now(now)
    row = db.execute("SELECT capacity FROM shows WHERE code=?", (code,)).fetchone()
    if row is None:
        raise ValueError("unknown show")
    sold = db.execute("SELECT coalesce(sum(qty),0) FROM sales WHERE code=?", (code,)).fetchone()[0]
    held = db.execute("SELECT coalesce(sum(qty),0) FROM holds WHERE code=? AND expires > ? AND cancelled=0 AND sale_id IS NULL", (code, now)).fetchone()[0]
    return row[0] - sold - held


def buy(db, code, qty, *, now=None):
    if type(qty) is not int or qty <= 0:
        raise ValueError("invalid quantity")
    now = _now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        if available(db, code, now=now) < qty:
            raise ValueError("sold out")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid
        db.execute("COMMIT")
        return sale_id
    except BaseException:
        db.execute("ROLLBACK")
        raise


def hold(db, code, qty, token, ttl, *, now=None):
    now = _now(now)
    if type(qty) is not int or qty <= 0:
        raise ValueError("invalid quantity")
    if type(ttl) is not int or ttl <= 0:
        raise ValueError("invalid ttl")
    if not isinstance(token, str) or not token.strip():
        raise ValueError("invalid token")
    expires = now + ttl
    db.execute("BEGIN IMMEDIATE")
    try:
        if db.execute("SELECT 1 FROM shows WHERE code=?", (code,)).fetchone() is None:
            raise ValueError("unknown show")
        if db.execute("SELECT 1 FROM holds WHERE token=?", (token,)).fetchone() is not None:
            raise ValueError("duplicate token")
        if available(db, code, now=now) < qty:
            raise ValueError("sold out")
        db.execute("INSERT INTO holds(token,code,qty,expires) VALUES (?,?,?,?)", (token, code, qty, expires))
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise
    return expires


def confirm(db, token, *, now=None):
    now = _now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        row = db.execute("SELECT code, qty, expires, sale_id, cancelled FROM holds WHERE token=?", (token,)).fetchone()
        if row is None:
            raise ValueError("unknown hold")
        code, qty, expires, sale_id, cancelled = row
        if sale_id is not None:
            db.execute("COMMIT")
            return sale_id
        if cancelled or expires <= now:
            raise ValueError("hold not live")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid
        db.execute("UPDATE holds SET sale_id=? WHERE token=?", (sale_id, token))
        db.execute("COMMIT")
        return sale_id
    except BaseException:
        db.execute("ROLLBACK")
        raise


def cancel(db, token, *, now=None):
    now = _now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        row = db.execute("SELECT expires, sale_id, cancelled FROM holds WHERE token=?", (token,)).fetchone()
        if row is None or row[1] is not None or row[2] or row[0] <= now:
            db.execute("COMMIT")
            return False
        db.execute("UPDATE holds SET cancelled=1 WHERE token=?", (token,))
        db.execute("COMMIT")
        return True
    except BaseException:
        db.execute("ROLLBACK")
        raise


def report(db, *, now=None):
    now = _now(now)
    rows = db.execute("""
        SELECT s.code, s.capacity, coalesce(sold.qty, 0), coalesce(held.qty, 0),
               s.capacity - coalesce(sold.qty, 0) - coalesce(held.qty, 0)
        FROM shows s
        LEFT JOIN (SELECT code, sum(qty) AS qty FROM sales GROUP BY code) sold ON sold.code = s.code
        LEFT JOIN (SELECT code, sum(qty) AS qty FROM holds
                   WHERE expires > ? AND cancelled = 0 AND sale_id IS NULL GROUP BY code) held
               ON held.code = s.code
        ORDER BY s.code""", (now,)).fetchall()
    return [{"code": code, "capacity": capacity, "sold": sold, "held": held, "available": avail}
            for code, capacity, sold, held, avail in rows]
