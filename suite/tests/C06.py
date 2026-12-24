import sqlite3
from dtest import case, eq, run

SCHEMA = """
CREATE TABLE parts (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE vendors (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE listings (id INTEGER PRIMARY KEY, part_id INTEGER NOT NULL REFERENCES parts(id),
                       vendor_id INTEGER NOT NULL REFERENCES vendors(id), url TEXT);
CREATE TABLE price_snapshots (id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL REFERENCES listings(id),
                              captured_at TEXT NOT NULL, price_cents INTEGER NOT NULL, in_stock INTEGER NOT NULL);
"""

def db(parts, vendors, listings, snaps):
    c = sqlite3.connect(":memory:")
    c.executescript(SCHEMA)
    c.executemany("INSERT INTO parts VALUES (?,?)", parts)
    c.executemany("INSERT INTO vendors VALUES (?,?)", vendors)
    c.executemany("INSERT INTO listings VALUES (?,?,?,NULL)", listings)
    c.executemany("INSERT INTO price_snapshots VALUES (?,?,?,?,?)", snaps)
    return c

def query():
    q = open("solution.sql").read().strip()
    return q

def rows(c):
    cur = c.execute(query())
    cols = [d[0] for d in cur.description]
    if cols != ["part_id", "part_name", "vendor_name", "price_cents"]:
        raise AssertionError(f"columns {cols}")
    return [tuple(r) for r in cur.fetchall()]

P = [(1, "Alternator"), (2, "Brake pad set"), (3, "Thermostat"), (4, "Wiper blade")]
V = [(1, "Acme"), (2, "Bolt Bros"), (3, "CarCo")]
L = [(10, 1, 1), (11, 1, 2), (20, 2, 1), (21, 2, 3), (30, 3, 2), (40, 4, 3), (41, 4, 1)]
S = [
    # alternator: listing 10 was cheap historically, now 25000 in stock; listing 11 latest 23900 in stock
    (1, 10, "2026-12-01T08:00:00Z", 19900, 1), (2, 10, "2026-12-10T08:00:00Z", 25000, 1),
    (3, 11, "2026-12-05T08:00:00Z", 23900, 1),
    # brake pads: listing 20 latest is out of stock (older in-stock row is cheaper); 21 in stock
    (4, 20, "2026-12-01T08:00:00Z", 4500, 1), (5, 20, "2026-12-09T08:00:00Z", 4200, 0),
    (6, 21, "2026-12-08T08:00:00Z", 5100, 1),
    # thermostat: only snapshot out of stock -> part omitted
    (7, 30, "2026-12-08T08:00:00Z", 1900, 0),
    # wiper: tie on price between listings 40 and 41 -> lower listing id (40, CarCo)
    (8, 40, "2026-12-08T08:00:00Z", 1299, 1), (9, 41, "2026-12-08T09:00:00Z", 1299, 1),
]

@case
def fixture_main():
    eq(rows(db(P, V, L, S)), [(1, "Alternator", "Bolt Bros", 23900), (2, "Brake pad set", "CarCo", 5100), (4, "Wiper blade", "CarCo", 1299)])

@case
def latest_snapshot_tie_uses_higher_id():
    s = [(1, 10, "2026-12-10T08:00:00Z", 30000, 0), (2, 10, "2026-12-10T08:00:00Z", 20000, 1)]
    eq(rows(db(P[:1], V, L[:1], s)), [(1, "Alternator", "Acme", 20000)])

@case
def historical_cheaper_never_selected():
    s = [(1, 10, "2026-11-01T00:00:00Z", 100, 1), (2, 10, "2026-12-01T00:00:00Z", 900, 1), (3, 11, "2026-11-15T00:00:00Z", 800, 0)]
    eq(rows(db(P[:1], V, L[:2], s)), [(1, "Alternator", "Acme", 900)])

@case
def no_snapshots_empty():
    eq(rows(db(P, V, L, [])), [])

@case
def ordering_by_part_id():
    s = [(1, 40, "2026-12-01T00:00:00Z", 999, 1), (2, 30, "2026-12-01T00:00:00Z", 1500, 1), (3, 10, "2026-12-01T00:00:00Z", 20000, 1)]
    eq([r[0] for r in rows(db(P, V, L, s))], [1, 3, 4])

@case
def single_statement_select():
    q = query().rstrip(";").strip()
    if ";" in q: raise AssertionError("must be a single statement")
    if not q.lower().lstrip("( \n").startswith(("select", "with")): raise AssertionError("must be a SELECT/WITH query")

run()
