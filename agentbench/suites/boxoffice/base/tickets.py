"""General admission inventory. All operations share an open SQLite connection."""
import sqlite3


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
    return db


def create(db, code, capacity):
    db.execute("INSERT INTO shows VALUES (?,?)", (code, capacity))


def available(db, code):
    row = db.execute("SELECT capacity FROM shows WHERE code=?", (code,)).fetchone()
    if row is None:
        raise ValueError("unknown show")
    sold = db.execute("SELECT coalesce(sum(qty),0) FROM sales WHERE code=?", (code,))
    return row[0] - sold.fetchone()[0]


def buy(db, code, qty):
    if type(qty) is not int or qty <= 0:
        raise ValueError("invalid quantity")
    if available(db, code) < qty:
        raise ValueError("sold out")
    return db.execute("INSERT INTO sales(code,qty) VALUES (?,?)", (code, qty)).lastrowid
