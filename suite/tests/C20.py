import random
import sqlite3
from dtest import case, eq, run

def ask(receipts, sales):
    c = sqlite3.connect(":memory:")
    c.executescript("""CREATE TABLE receipts (id INTEGER PRIMARY KEY, sku TEXT NOT NULL, day INTEGER NOT NULL, qty INTEGER NOT NULL, unit_cents INTEGER NOT NULL);
                       CREATE TABLE sales (id INTEGER PRIMARY KEY, sku TEXT NOT NULL, day INTEGER NOT NULL, qty INTEGER NOT NULL);""")
    c.executemany("INSERT INTO receipts VALUES (?,?,?,?,?)", receipts)
    c.executemany("INSERT INTO sales VALUES (?,?,?,?)", sales)
    cur = c.execute(open("solution.sql").read().strip())
    cols = [d[0] for d in cur.description]
    if cols != ["sale_id", "filled_qty", "cost_cents"]:
        raise AssertionError(f"columns {cols}")
    return [tuple(r) for r in cur.fetchall()]

def simulate(receipts, sales):
    out, left = [], {r[0]: r[3] for r in receipts}
    for sid, sku, day, qty in sorted(sales, key=lambda s: (s[2], s[0])):
        got = cost = 0
        for rid, rs, rd, _, u in sorted(receipts, key=lambda r: (r[2], r[0]), reverse=True):
            if rs == sku and rd <= day:
                k = min(left[rid], qty - got)
                left[rid] -= k; got += k; cost += k * u
        out.append((sid, got, cost))
    return sorted(out)

@case
def newest_layer_first():
    eq(ask([(1, "A", 1, 10, 100), (2, "A", 2, 10, 120)], [(1, "A", 3, 4), (2, "A", 4, 12)]), [(1, 4, 480), (2, 12, 1320)])

@case
def newer_stock_covers_older_layers():
    eq(ask([(1, "A", 1, 5, 100), (2, "A", 3, 5, 200), (3, "A", 5, 5, 300)], [(1, "A", 2, 2), (2, "A", 4, 6), (3, "A", 6, 9)]), [(1, 2, 200), (2, 6, 1100), (3, 7, 1700)])

@case
def stock_from_the_future_is_not_used():
    eq(ask([(1, "A", 1, 5, 100), (2, "A", 5, 10, 200)], [(1, "A", 3, 8)]), [(1, 5, 500)])

@case
def shortfall_is_lost_not_backordered():
    eq(ask([(1, "A", 1, 5, 100), (2, "A", 5, 10, 200)], [(1, "A", 3, 8), (2, "A", 6, 4), (3, "A", 7, 9)]), [(1, 5, 500), (2, 4, 800), (3, 6, 1200)])

@case
def same_day_receipt_counts():
    eq(ask([(9, "A", 4, 3, 50)], [(1, "A", 4, 2)]), [(1, 2, 100)])

@case
def order_is_day_then_id():
    eq(ask([(5, "A", 2, 2, 10), (3, "A", 2, 2, 30), (7, "A", 1, 1, 70)], [(8, "A", 3, 2), (2, "A", 4, 2), (1, "A", 4, 1)]), [(1, 1, 30), (2, 2, 100), (8, 2, 20)])

@case
def unknown_sku_and_no_receipts():
    eq(ask([(1, "B", 1, 5, 10)], [(1, "A", 1, 3), (2, "B", 0, 2)]), [(1, 0, 0), (2, 0, 0)]); eq(ask([], [(4, "A", 1, 3)]), [(4, 0, 0)])

@case
def no_sales():
    eq(ask([(1, "B", 1, 5, 10)], []), [])

@case
def random_against_simulation():
    rnd = random.Random(77)
    for _ in range(300):
        receipts = [(i, rnd.choice("AB"), rnd.randint(1, 9), rnd.randint(1, 9), rnd.randint(1, 99)) for i in rnd.sample(range(1, 60), rnd.randint(0, 9))]
        sales = [(i, rnd.choice("AB"), rnd.randint(1, 10), rnd.randint(1, 9)) for i in rnd.sample(range(1, 60), rnd.randint(1, 9))]
        eq(ask(receipts, sales), simulate(receipts, sales), f"receipts={receipts} sales={sales}")

run()
