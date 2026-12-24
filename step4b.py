import os, sys, time
os.environ["PYSPARK_PYTHON"] = sys.executable
os.environ["PYSPARK_DRIVER_PYTHON"] = sys.executable
os.environ["HADOOP_HOME"] = r"C:\hadoop"
os.environ["PATH"] = r"C:\hadoop\bin;" + os.environ["PATH"]

from pyspark.sql import SparkSession, functions as F

ID = "2026201210"
N = 16  # salt sayi
spark = (SparkSession.builder
         .master("local[*]")
         .appName(f"w5_{ID}")
         .config("spark.driver.memory", "4g")
         .config("spark.sql.adaptive.enabled", "false")
         .config("spark.sql.autoBroadcastJoinThreshold", "-1")
         .getOrCreate())

clean = spark.read.parquet(f"clean_{ID}")
zones = spark.read.csv(f"zones_{ID}.csv", header=True, inferSchema=True)

def build_base():
    j = clean.join(zones, clean.pickup_zone == zones.zone_id)
    return j.groupBy("pickup_zone").agg(
        F.count("*").alias("trips"),
        F.round(F.sum("fare"), 2).alias("revenue"),
        F.round(F.avg("distance_km"), 3).alias("avg_km"))

def build_salted():
    zs = (zones.withColumn("zsalt", F.explode(F.array([F.lit(i) for i in range(N)]))))
    cs = clean.withColumn("salt", (F.rand(42) * N).cast("int"))
    j = cs.join(zs, (cs.pickup_zone == zs.zone_id) & (cs.salt == zs.zsalt))
    # 1-ci merhele: (zona, salt) uzre
    stage1 = j.groupBy("pickup_zone", "salt").agg(
        F.count("*").alias("c"),
        F.sum("fare").alias("f"),
        F.sum("distance_km").alias("d"))
    # 2-ci merhele: zona uzre
    return stage1.groupBy("pickup_zone").agg(
        F.sum("c").alias("trips"),
        F.round(F.sum("f"), 2).alias("revenue"),
        F.round(F.sum("d") / F.sum("c"), 3).alias("avg_km"))

# 1) Neticeler eynidir?
b = {r["pickup_zone"]: r for r in build_base().collect()}
s = {r["pickup_zone"]: r for r in build_salted().collect()}
print("Zona sayi:", len(b), len(s))
print("trips eynidir:", all(b[z]["trips"] == s[z]["trips"] for z in b))
print("max revenue ferqi:", round(max(abs(b[z]["revenue"] - s[z]["revenue"]) for z in b), 4))
print("max avg_km ferqi:", round(max(abs(b[z]["avg_km"] - s[z]["avg_km"]) for z in b), 4))
print("Zona 5 (baza):  ", b[5]["trips"], b[5]["revenue"], b[5]["avg_km"])
print("Zona 5 (salting):", s[5]["trips"], s[5]["revenue"], s[5]["avg_km"])

# 2) Muddet
def run(label, make_df, runs=3):
    for i in range(1, runs + 1):
        spark.sparkContext.setJobDescription(f"{label} run{i}")
        t0 = time.perf_counter()
        make_df().write.format("noop").mode("overwrite").save()
        print(f"{label} run{i}: {time.perf_counter() - t0:.2f} san")

run("addim 4 - BAZA (skew)", build_base)
run("addim 4 - SALTING", build_salted)

input("Spark UI: http://localhost:4040 - Enter basin")
spark.stop()