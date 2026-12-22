"""General admission inventory. All operations share an open SQLite connection."""
import sqlite3
import time
from contextlib import contextmanager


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
        status TEXT NOT NULL DEFAULT 'active', sale_id INTEGER
    )""")
    cols = {r[1] for r in db.execute("PRAGMA table_info(holds)")}
    if "status" not in cols:
        db.execute("ALTER TABLE holds ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
    if "sale_id" not in cols:
        db.execute("ALTER TABLE holds ADD COLUMN sale_id INTEGER")
    return db


@contextmanager
def _write(db):
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
        db.execute("COMMIT")
    except BaseException:
        if db.in_transaction:
            db.execute("ROLLBACK")
        raise


def create(db, code, capacity):
    with _write(db):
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
    held = db.execute("SELECT coalesce(sum(qty),0) FROM holds WHERE code=? AND status='active' AND expires > ?", (code, now)).fetchone()[0]
    return row[0] - sold - held


def hold(db, code, qty, token, ttl, *, now=None):
    now = _now(now)
    if type(qty) is not int or qty <= 0:
        raise ValueError("invalid quantity")
    if type(ttl) is not int or ttl <= 0:
        raise ValueError("invalid ttl")
    if type(token) is not str or not token.strip():
        raise ValueError("invalid token")
    expires = now + ttl
    with _write(db):
        if db.execute("SELECT 1 FROM shows WHERE code=?", (code,)).fetchone() is None:
            raise ValueError("unknown show")
        if db.execute("SELECT 1 FROM holds WHERE token=?", (token,)).fetchone() is not None:
            raise ValueError("duplicate token")
        if available(db, code, now=now) < qty:
            raise ValueError("sold out")
        db.execute("INSERT INTO holds(token,code,qty,expires) VALUES (?,?,?,?)", (token, code, qty, expires))
    return expires


def _validate_token(token):
    if type(token) is not str or not token.strip():
        raise ValueError("invalid token")


def confirm(db, token, *, now=None):
    now = _now(now)
    _validate_token(token)
    with _write(db):
        row = db.execute("SELECT code,qty,expires,status,sale_id FROM holds WHERE token=?", (token,)).fetchone()
        if row is None:
            raise ValueError("unknown hold")
        code, qty, expires, status, sale_id = row
        if status == "confirmed":
            return sale_id
        if status != "active" or expires <= now:
            raise ValueError("hold not live")
        sale_id = db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid
        db.execute("UPDATE holds SET status='confirmed', sale_id=? WHERE token=?", (sale_id, token))
        return sale_id


def cancel(db, token, *, now=None):
    now = _now(now)
    _validate_token(token)
    with _write(db):
        row = db.execute("SELECT expires,status FROM holds WHERE token=?", (token,)).fetchone()
        if row is None or row[1] != "active" or row[0] <= now:
            return False
        db.execute("UPDATE holds SET status='cancelled' WHERE token=?", (token,))
        return True


def buy(db, code, qty, *, now=None):
    if type(qty) is not int or qty <= 0:
        raise ValueError("invalid quantity")
    with _write(db):
        if available(db, code, now=now) < qty:
            raise ValueError("sold out")
        return db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid


def report(db, *, now=None):
    now = _now(now)
    rows = db.execute("""
        SELECT s.code, s.capacity,
               coalesce(sold.qty, 0),
               coalesce(held.qty, 0)
        FROM shows s
        LEFT JOIN (SELECT code, sum(qty) qty FROM sales GROUP BY code) sold ON sold.code = s.code
        LEFT JOIN (SELECT code, sum(qty) qty FROM holds
                   WHERE status='active' AND expires > ? GROUP BY code) held ON held.code = s.code
        ORDER BY s.code""", (now,)).fetchall()
    return [{"code": code, "capacity": cap, "sold": sold, "held": held,
             "available": cap - sold - held} for code, cap, sold, held in rows]
