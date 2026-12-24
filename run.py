import sqlite3, glob, csv, math, os
db = sqlite3.connect("learnloop.db"); db.create_function("sqrt", 1, math.sqrt)
os.makedirs("results", exist_ok=True)
for f in sorted(glob.glob("sql/*.sql")):
    cur = db.execute(open(f).read()); cols = [c[0] for c in cur.description]; rows = cur.fetchall()
    with open("results/" + os.path.basename(f)[:-4] + ".csv", "w", newline="") as out:
        w = csv.writer(out); w.writerow(cols); w.writerows(rows)
    print("\n==", f); print(cols); [print(r) for r in rows[:12]]
