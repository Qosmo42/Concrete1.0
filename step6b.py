import time
import duckdb

ID = "2026201210"
con = duckdb.connect()

def timed(label, sql, runs=3):
    t0 = time.perf_counter()
    res = con.execute(sql).fetchall()
    cold = time.perf_counter() - t0
    warm = []
    for _ in range(runs):
        t0 = time.perf_counter()
        con.execute(sql).fetchall()
        warm.append(time.perf_counter() - t0)
    print(f"{label}: soyuq {cold:.2f} san | isinmis orta {sum(warm)/len(warm):.2f} san "
          f"| runlar {[round(x, 2) for x in warm]}")
    return res

AGG = """
SELECT z.district, CAST(t.pickup_ts AS DATE) AS day,
       COUNT(*) AS trips,
       ROUND(SUM(t.fare), 2) AS revenue,
       ROUND(AVG(t.distance_km), 3) AS avg_km
FROM {src} t
JOIN read_csv_auto('zones_{id}.csv') z ON t.pickup_zone = z.zone_id
{where}
GROUP BY 1, 2
"""

# 1) Spark ile eyni giris (clean_)
q1 = AGG.format(src=f"read_parquet('clean_{ID}/*.parquet')", id=ID, where="")
r1 = timed("DuckDB clean_ (rayon x gun)", q1)

# 2) xam datadan, temizleme daxil
q2 = AGG.format(src=f"read_parquet('trips_{ID}/*.parquet')", id=ID,
                where="WHERE t.fare >= 0 AND t.distance_km > 0")
r2 = timed("DuckDB xam trips_ + temizleme", q2)

# yoxlama
print("Setir sayi:", len(r1), len(r2), "(1008 olmalidir)")
print("Cemi gedis:", sum(r[2] for r in r1), sum(r[2] for r in r2), "(5184368 olmalidir)")
first = sorted(r1)[0]
print("Ilk setir (rayon_1, 2026-01-01):", first, "| Spark: 2775 17902.4 4.948")

# 3) bir gun, lake
q3 = ("SELECT COUNT(*) FROM read_parquet('lake/*/*.parquet', hive_partitioning=true) "
      "WHERE day = DATE '2026-02-10'")
r3 = timed("DuckDB 1 gun (lake)", q3)
print("1 gun setir sayi:", r3[0][0], "(62265 olmalidir)")