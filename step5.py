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
         .config("spark.sql.adaptive.enabled", "false")
         .getOrCreate())

clean = spark.read.parquet(f"clean_{ID}")
zones = spark.read.csv(f"zones_{ID}.csv", header=True, inferSchema=True)

def make_base():
    return clean.join(F.broadcast(zones), clean.pickup_zone == zones.zone_id)

def agg_district_day(d):
    return d.groupBy("district", F.to_date("pickup_ts").alias("day")).agg(
        F.count("*").alias("trips"),
        F.round(F.sum("fare"), 2).alias("revenue"),
        F.round(F.avg("distance_km"), 3).alias("avg_km"))

def agg_payment(d):
    return d.groupBy("payment").agg(
        F.count("*").alias("trips"),
        F.round(F.sum("fare"), 2).alias("revenue"))

def timed(label, df):
    spark.sparkContext.setJobDescription(label)
    t0 = time.perf_counter()
    df.write.format("noop").mode("overwrite").save()
    dt = time.perf_counter() - t0
    print(f"{label}: {dt:.2f} san")
    return dt

# ---------- A) shuffle.partitions ----------
print("=== A) shuffle.partitions ===")
spark.conf.set("spark.sql.shuffle.partitions", "200")
timed("addim 5 - isinma", agg_district_day(make_base()))
avg = {}
for p in ["200", "8"]:
    spark.conf.set("spark.sql.shuffle.partitions", p)
    ts = [timed(f"addim 5 - A p={p} run{i}", agg_district_day(make_base()))
          for i in (1, 2, 3)]
    avg[p] = sum(ts) / 3
print(f"ORTA: p=200 -> {avg['200']:.2f} san | p=8 -> {avg['8']:.2f} san")

# ---------- B) cache ----------
print("=== B) cache ===")
spark.conf.set("spark.sql.shuffle.partitions", "200")
tot = []
for i in (1, 2, 3):
    base = make_base()
    t = timed(f"addim 5 - B kesiz r{i} a1", agg_district_day(base)) \
        + timed(f"addim 5 - B kesiz r{i} a2", agg_payment(base))
    tot.append(t)
print(f"KESSIZ orta (a1+a2): {sum(tot)/3:.2f} san")

base = make_base().cache()
t1 = timed("addim 5 - B kesli 1-ci a1 (kesi doldurur)", agg_district_day(base))
t2 = timed("addim 5 - B kesli a2 (kesden)", agg_payment(base))
print(f"KESLI birinci tur (a1+a2): {t1 + t2:.2f} san")
t3 = timed("addim 5 - B kesli 2-ci tur a1", agg_district_day(base))
t4 = timed("addim 5 - B kesli 2-ci tur a2", agg_payment(base))
print(f"KESLI ikinci tur (a1+a2): {t3 + t4:.2f} san")

input("Spark UI: http://localhost:4040 (Storage sekmesine baxin) - Enter basin")
spark.stop()