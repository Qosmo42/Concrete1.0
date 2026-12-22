"""Report cost on 300 shows, 30,000 sales, 300 live holds."""

import json
import statistics
import sys
import time

sys.path.insert(0, "/work")
import tickets as t

db = t.connect(":memory:")
for i in range(300):
    t.create(db, f"show{i:03}", 200)
    t.hold(db, f"show{i:03}", 2, "key" + str(i), 200, now=100)
db.executemany(
    "INSERT INTO sales (code,qty) VALUES (?,1)",
    [(f"show{i % 300:03}",) for i in range(30000)],
)
assert len(t.report(db, now=101)) == 300
durations = []
for _ in range(3):
    tick = time.monotonic()
    rows = t.report(db, now=101)
    durations.append((time.monotonic() - tick) * 1000)
    assert all(
        row
        == {
            "code": f"show{i:03}",
            "capacity": 200,
            "sold": 100,
            "held": 2,
            "available": 98,
        }
        for i, row in enumerate(rows)
    )
count = 0


def step():
    global count
    count += 1
    return 0


db.set_progress_handler(step, 1000)
t.report(db, now=101)
print(
    json.dumps({"ms": round(statistics.median(durations), 3), "sqlite_ksteps": count})
)
