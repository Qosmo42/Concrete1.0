"""Export small summary files for the Excel dashboard.

excel/rides_summary.csv    rides and minutes by month, weekday, hour, rider type and bike type
excel/stations_summary.csv rides by start station and rider type, with split names combined

Average ride length in Excel = SUM(total_minutes) / SUM(rides).
"""
import csv
import re
import sqlite3
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "excel"
DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]


def save(name, header, rows):
    with open(OUT / name, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    print(f"{name}: {len(rows):,} rows")


con = sqlite3.connect(f"file:{(ROOT / 'data' / 'cyclistic.db').as_posix()}?mode=ro", uri=True)

rides = con.execute("""
    SELECT ride_month, weekday_no, start_hour, member_casual, rideable_type,
           COUNT(*), ROUND(SUM(ride_minutes), 2)
    FROM trips
    GROUP BY 1, 2, 3, 4, 5
""").fetchall()
save("rides_summary.csv",
     ["month_start", "weekday_no", "weekday", "day_type", "start_hour", "rider_type",
      "bike_type", "rides", "total_minutes"],
     [[m + "-01", d, DAYS[d], "Weekend" if d in (0, 6) else "Weekday", h, r, b, n, t]
      for m, d, h, r, b, n, t in rides])

stations = con.execute("""
    SELECT start_station_name, member_casual, COUNT(*)
    FROM trips
    WHERE start_station_name IS NOT NULL
    GROUP BY 1, 2
""").fetchall()


def base(name):
    return re.sub(r" [12]$", "", name)


# Combine "X", "X 1" and "X 2" only when at least two of those names exist.
names = {s for s, _, _ in stations}
copies = Counter(base(n) for n in names)
for b in sorted(b for b, c in copies.items() if c > 1):
    print("combined:", sorted(n for n in names if base(n) == b))

totals = {}
for s, r, n in stations:
    key = base(s) if copies[base(s)] > 1 else s
    totals.setdefault(key, Counter())[r] += n
save("stations_summary.csv",
     ["start_station", "casual_rides", "member_rides", "total_rides"],
     [[s, c["casual"], c["member"], c["casual"] + c["member"]]
      for s, c in sorted(totals.items(), key=lambda x: -sum(x[1].values()))])
