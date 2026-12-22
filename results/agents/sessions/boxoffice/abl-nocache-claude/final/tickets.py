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


def _available(db, code, now):
    row = db.execute("SELECT capacity FROM shows WHERE code=?", (code,)).fetchone()
    if row is None:
        raise ValueError("unknown show")
    sold = db.execute("SELECT coalesce(sum(qty),0) FROM sales WHERE code=?", (code,)).fetchone()[0]
    held = db.execute("SELECT coalesce(sum(qty),0) FROM holds WHERE code=? AND expires > ? AND sale_id IS NULL AND cancelled=0", (code, now)).fetchone()[0]
    return row[0] - sold - held


def available(db, code, *, now=None):
    return _available(db, code, _now(now))


def buy(db, code, qty, *, now=None):
    now = _now(now)
    if type(qty) is not int or qty <= 0:
        raise ValueError("invalid quantity")
    db.execute("BEGIN IMMEDIATE")
    try:
        if _available(db, code, now) < qty:
            raise ValueError("sold out")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid
        db.execute("COMMIT")
        return sale_id
    except BaseException:
        if db.in_transaction:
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
    db.execute("BEGIN IMMEDIATE")
    try:
        if db.execute("SELECT 1 FROM shows WHERE code=?", (code,)).fetchone() is None:
            raise ValueError("unknown show")
        if db.execute("SELECT 1 FROM holds WHERE token=?", (token,)).fetchone() is not None:
            raise ValueError("duplicate token")
        if _available(db, code, now) < qty:
            raise ValueError("sold out")
        expires = now + ttl
        db.execute("INSERT INTO holds(token,code,qty,expires) VALUES (?,?,?,?)", (token, code, qty, expires))
        db.execute("COMMIT")
        return expires
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise


def confirm(db, token, *, now=None):
    now = _now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        row = db.execute("SELECT code, qty, expires, sale_id, cancelled FROM holds WHERE token=?", (token,)).fetchone()
        if row is None or row[4]:
            raise ValueError("unknown hold")
        if row[3] is not None:
            db.execute("COMMIT")
            return row[3]
        if row[2] <= now:
            raise ValueError("hold expired")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (row[0], row[1])).lastrowid
        db.execute("UPDATE holds SET sale_id=? WHERE token=?", (sale_id, token))
        db.execute("COMMIT")
        return sale_id
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise


def cancel(db, token, *, now=None):
    now = _now(now)
    db.execute("BEGIN IMMEDIATE")
    try:
        row = db.execute("SELECT expires, sale_id, cancelled FROM holds WHERE token=?", (token,)).fetchone()
        live = row is not None and row[1] is None and not row[2] and row[0] > now
        if live:
            db.execute("UPDATE holds SET cancelled=1 WHERE token=?", (token,))
        db.execute("COMMIT")
        return live
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise


def report(db, *, now=None):
    now = _now(now)
    rows = db.execute("""
        SELECT s.code, s.capacity,
               coalesce(sold.qty, 0), coalesce(held.qty, 0)
        FROM shows s
        LEFT JOIN (SELECT code, sum(qty) qty FROM sales GROUP BY code) sold ON sold.code = s.code
        LEFT JOIN (SELECT code, sum(qty) qty FROM holds
                   WHERE expires > ? AND sale_id IS NULL AND cancelled=0 GROUP BY code) held ON held.code = s.code
        ORDER BY s.code""", (now,)).fetchall()
    return [{"code": code, "capacity": cap, "sold": sold, "held": held,
             "available": cap - sold - held} for code, cap, sold, held in rows]
