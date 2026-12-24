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

df = spark.read.parquet(f"trips_{ID}")
total = df.count()
print("Cemi setir:", total)

print("--- payment yazilislari ---")
df.groupBy("payment").count().orderBy("payment").show()

print("--- fare problemleri ---")
print("fare < 0 :", df.filter(F.col("fare") < 0).count())
print("fare = 0 :", df.filter(F.col("fare") == 0).count())

print("--- distance problemleri ---")
print("distance_km <= 0 :", df.filter(F.col("distance_km") <= 0).count())

print("--- bos (null) deyerler ---")
df.select([F.sum(F.col(c).isNull().cast("int")).alias(c) for c in df.columns]).show()

print("--- tekrar trip_id ---")
print("tekrar:", total - df.select("trip_id").distinct().count())

spark.stop()