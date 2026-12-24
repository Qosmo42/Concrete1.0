import os, sys
os.environ["PYSPARK_PYTHON"] = sys.executable
os.environ["PYSPARK_DRIVER_PYTHON"] = sys.executable
os.environ["HADOOP_HOME"] = r"C:\hadoop"
os.environ["PATH"] = r"C:\hadoop\bin;" + os.environ["PATH"]

from pyspark.sql import SparkSession

ID = "2026201210"
spark = (SparkSession.builder
         .master("local[*]")
         .appName(f"w5_{ID}")
         .config("spark.driver.memory", "4g")
         .getOrCreate())

df = spark.read.parquet(f"trips_{ID}")
print("Setir sayi:", df.count())
print("Partition sayi:", df.rdd.getNumPartitions())
df.printSchema()

zones = spark.read.csv(f"zones_{ID}.csv", header=True, inferSchema=True)
print("Zona sayi:", zones.count())

input("Spark UI: http://localhost:4040 - cixmaq ucun Enter basin")
spark.stop()