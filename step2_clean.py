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

# Qayda 1: payment yazilisini duzeltmek
df = df.withColumn("payment", F.lower(F.trim(F.col("payment"))))

# Qayda 2 ve 3: etibarsiz gedisler
bad_fare = F.col("fare") < 0
bad_dist = F.col("distance_km") <= 0
print("fare < 0          :", df.filter(bad_fare).count())
print("distance_km <= 0  :", df.filter(bad_dist).count())
print("her ikisi birlikde:", df.filter(bad_fare & bad_dist).count())

clean = df.filter(~bad_fare & ~bad_dist)
n_clean = clean.count()
print("Evvel:", total, "| Sonra:", n_clean, "| Silinen:", total - n_clean)

print("--- payment (temizlenmis) ---")
clean.groupBy("payment").count().orderBy("payment").show()

clean.write.mode("overwrite").parquet(f"clean_{ID}")
print("clean_" + ID + " yazildi")
spark.stop()