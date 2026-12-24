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
total = clean.count()

# 1) zona paylari
spark.sparkContext.setJobDescription("addim 4 - zona paylanmasi")
zc = (clean.groupBy("pickup_zone").count()
      .withColumn("pay_faiz", F.round(F.col("count") / total * 100, 2))
      .orderBy(F.col("count").desc()))
zc.show(5)
rows = zc.collect()
print(f"SKEW ZONA: {rows[0]['pickup_zone']} | {rows[0]['count']} gedis | {rows[0]['pay_faiz']} %")
print(f"2-ci zona: {rows[1]['pickup_zone']} | {rows[1]['pay_faiz']} %")
print(f"Beraber paylanma olsaydi her zona: {round(100 / len(rows), 2)} %")

def agg(d):
    return d.groupBy("pickup_zone").agg(
        F.count("*").alias("trips"),
        F.round(F.sum("fare"), 2).alias("revenue"),
        F.round(F.avg("distance_km"), 3).alias("avg_km"))

def run(label, df, runs=2):
    for i in range(1, runs + 1):
        spark.sparkContext.setJobDescription(f"{label} run{i}")
        t0 = time.perf_counter()
        df.write.format("noop").mode("overwrite").save()
        print(f"{label} run{i}: {time.perf_counter() - t0:.2f} san")

# A) sade groupBy
run("addim 4 - A sade groupBy", agg(clean))

# B) broadcast-siz join + groupBy
spark.conf.set("spark.sql.autoBroadcastJoinThreshold", "-1")
joined = clean.join(zones, clean.pickup_zone == zones.zone_id)
run("addim 4 - B sortmerge join + groupBy", agg(joined))

input("Spark UI: http://localhost:4040 - Enter basin")
spark.stop()