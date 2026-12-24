import os, sys, time
os.environ["PYSPARK_PYTHON"] = sys.executable
os.environ["PYSPARK_DRIVER_PYTHON"] = sys.executable
os.environ["HADOOP_HOME"] = r"C:\hadoop"
os.environ["PATH"] = r"C:\hadoop\bin;" + os.environ["PATH"]

from pyspark.sql import SparkSession, functions as F

ID = "2026201210"
spark = (SparkSession.builder
         .master("local[*]")
         .appName(f"w5_{ID}")
         .config("spark.driver.memory", "4g")
         .getOrCreate())

clean = spark.read.parquet(f"clean_{ID}")
zones = spark.read.csv(f"zones_{ID}.csv", header=True, inferSchema=True)
clean.createOrReplaceTempView("trips")
zones.createOrReplaceTempView("zones")

def build_df(use_broadcast):
    z = F.broadcast(zones) if use_broadcast else zones
    return (clean.join(z, clean.pickup_zone == zones.zone_id, "inner")
            .groupBy("district", F.to_date("pickup_ts").alias("day"))
            .agg(F.count("*").alias("trips"),
                 F.round(F.sum("fare"), 2).alias("revenue"),
                 F.round(F.avg("distance_km"), 3).alias("avg_km")))

sql_query = """
SELECT /*+ BROADCAST(z) */
       z.district, to_date(t.pickup_ts) AS day,
       COUNT(*) AS trips,
       ROUND(SUM(t.fare), 2) AS revenue,
       ROUND(AVG(t.distance_km), 3) AS avg_km
FROM trips t JOIN zones z ON t.pickup_zone = z.zone_id
GROUP BY z.district, to_date(t.pickup_ts)
"""

def timeit(label, df, runs=2):
    for i in range(1, runs + 1):
        spark.sparkContext.setJobDescription(f"{label} - run {i}")
        t0 = time.perf_counter()
        df.write.format("noop").mode("overwrite").save()
        print(f"{label} | run {i}: {time.perf_counter() - t0:.2f} san")

# 1) Spark SQL = DataFrame ?
df_res = build_df(True)
sql_res = spark.sql(sql_query)
a = df_res.exceptAll(sql_res).count()
b = sql_res.exceptAll(df_res).count()
print("SQL ve DataFrame ferqli setir sayi:", a, b, "(0 0 olmalidir)")

# 2) Broadcast ile (ilk run: isinma, yaddasa yazilmir)
print("=== isinma ===")
df_res.write.format("noop").mode("overwrite").save()
print("=== BROADCAST ===")
timeit("broadcast", build_df(True))

# 3) Broadcast-siz
spark.conf.set("spark.sql.autoBroadcastJoinThreshold", "-1")
no_bc = build_df(False)
print("=== BROADCAST-SIZ PLAN ===")
no_bc.explain()
print("=== BROADCAST-SIZ ===")
timeit("sortmerge", no_bc)

input("Enter basin")
spark.stop()