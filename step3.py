import os, sys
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

spark.sparkContext.setJobDescription("addim 3 - broadcast join")
joined = clean.join(F.broadcast(zones), clean.pickup_zone == zones.zone_id, "inner")

result = (joined
          .groupBy("district", F.to_date("pickup_ts").alias("day"))
          .agg(F.count("*").alias("trips"),
               F.round(F.sum("fare"), 2).alias("revenue"),
               F.round(F.avg("distance_km"), 3).alias("avg_km")))

print("=== FIZIKI PLAN ===")
result.explain()

print("=== NETICE ===")
result.orderBy("district", "day").show(10)
print("Setir sayi (rayon x gun):", result.count())
print("Gedis sayi cemi:")
result.agg(F.sum("trips").alias("cemi_trips")).show()

input("Spark UI: http://localhost:4040 - Enter basin")
spark.stop()