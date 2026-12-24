import os, sys, time, glob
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
df = clean.withColumn("day", F.to_date("pickup_ts"))

# 1) lake yazmaq
spark.sparkContext.setJobDescription("addim 6 - lake yazmaq")
t0 = time.perf_counter()
df.write.mode("overwrite").partitionBy("day").parquet("lake")
print(f"Yazma muddeti: {time.perf_counter() - t0:.2f} san")

# 2) qovluq ve fayl sayi
folders = [d for d in os.listdir("lake") if d.startswith("day=")]
files = glob.glob("lake/day=*/*.parquet")
size_mb = sum(os.path.getsize(f) for f in files) / 1024 / 1024
per = {}
for f in files:
    d = os.path.dirname(f)
    per[d] = per.get(d, 0) + 1
print("Qovluq sayi (gun):", len(folders))
print("Parquet fayl sayi:", len(files))
print(f"Cemi olcu: {size_mb:.1f} MB | orta fayl: {size_mb / len(files):.2f} MB")
print("Bir gunde fayl sayi: min", min(per.values()), "| max", max(per.values()))

# 3) pruning
lake = spark.read.parquet("lake")
print("Lake setir sayi:", lake.count(), "(5184368 olmalidir)")
q = lake.filter("day = '2026-02-10'")
print("=== PLAN: bir gun, lake ===")
q.explain()

# 4) muqayise
def timeit(label, make_df, runs=3):
    make_df().count()  # isinma
    ts = []
    for i in range(1, runs + 1):
        spark.sparkContext.setJobDescription(f"{label} run{i}")
        t = time.perf_counter()
        n = make_df().count()
        ts.append(time.perf_counter() - t)
    print(f"{label}: {n} setir | orta {sum(ts) / len(ts):.2f} san | runlar {[round(x, 2) for x in ts]}")

timeit("addim 6 - 1 gun LAKE (pruning)", lambda: lake.filter("day = '2026-02-10'"))
timeit("addim 6 - 1 gun CLEAN (butun data)",
       lambda: clean.filter(F.to_date("pickup_ts") == F.lit("2026-02-10").cast("date")))

input("Spark UI: http://localhost:4040 - Enter basin")
spark.stop()