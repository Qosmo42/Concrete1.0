import argparse
import time
from datetime import timedelta

from pyspark.sql import SparkSession, Window, functions as F, types as T

METRICS = ["aqi", "pm25", "pm10", "no2", "so2", "o3", "co"]
CSV_COLS = [
    "timestamp", "country", "city", "latitude", "longitude",
    "pm25", "pm10", "no2", "so2", "o3", "co", "aqi",
    "temperature", "humidity", "wind_speed",
]
RAW_SCHEMA = T.StructType(
    [T.StructField(c, T.StringType(), True) for c in CSV_COLS]
    + [T.StructField("_corrupt_record", T.StringType(), True)]
)


def clean_and_fill(spark: SparkSession, input_path: str):
    raw = (
        spark.read.option("header", True)
        .option("mode", "PERMISSIVE")
        .option("columnNameOfCorruptRecord", "_corrupt_record")
        .schema(RAW_SCHEMA)
        .csv(input_path)
        .cache()
    )
    raw_count = raw.count()

    parsed = (
        raw.filter(F.col("_corrupt_record").isNull())
        .withColumn("city", F.trim(F.col("city")))
        .withColumn("event_time", F.date_trunc("hour", F.to_timestamp("timestamp")))
        .select(
            "city",
            "event_time",
            *[F.col(c).cast("double").alias(c) for c in METRICS],
        )
    )

    valid_cond = F.col("city").isNotNull() & (F.col("city") != "") & F.col("event_time").isNotNull()
    for c in METRICS:
        valid_cond = (
            valid_cond
            & F.col(c).isNotNull()
            & ~F.isnan(c)
            & ~F.col(c).isin(float("inf"), float("-inf"))
            & (F.col(c) >= 0.0)
        )

    clean = parsed.filter(valid_cond).dropDuplicates(["city", "event_time"]).cache()
    valid_count = clean.count()

    min_ts, max_ts = clean.agg(F.min("event_time"), F.max("event_time")).first()
    if min_ts is None:
        raise ValueError("No valid rows found after cleaning.")
    hours = spark.sql(
        f"SELECT explode(sequence(timestamp'{min_ts}', timestamp'{max_ts}', interval 1 hour)) AS event_time"
    )
    grid = clean.select("city").distinct().crossJoin(hours)
    joined = grid.join(clean, ["city", "event_time"], "left")

    ffill_win = Window.partitionBy("city").orderBy("event_time").rowsBetween(Window.unboundedPreceding, 0)
    filled = (
        joined.select(
            "city",
            "event_time",
            *[F.last(c, ignorenulls=True).over(ffill_win).alias(c) for c in METRICS],
        )
        .filter(F.col("aqi").isNotNull())
        .orderBy("event_time", "city")
        .cache()
    )
    final_count = filled.count()

    print(
        f"[PRODUCER] raw={raw_count} | corrupt_or_invalid_dropped={raw_count - valid_count} "
        f"| valid={valid_count} | missing_hours_filled={final_count - valid_count} "
        f"| final={final_count} | range=[{min_ts} -> {max_ts}]"
    )
    filled.show(10, truncate=False)
    return filled, min_ts, max_ts


def publish_to_kafka(df, bootstrap: str, topic: str, chunk_hours: int, delay_sec: float, min_ts, max_ts):
    kafka_df = df.select(
        F.col("city").cast("string").alias("key"),
        F.to_json(
            F.struct(
                "city",
                F.date_format("event_time", "yyyy-MM-dd HH:mm:ss").alias("event_time"),
                *METRICS,
            )
        ).alias("value"),
        "event_time",
    ).cache()

    def write_slice(slice_df):
        (
            slice_df.repartition(1)
            .sortWithinPartitions("event_time", "key")
            .select("key", "value")
            .write.format("kafka")
            .option("kafka.bootstrap.servers", bootstrap)
            .option("topic", topic)
            .save()
        )

    if chunk_hours <= 0:
        write_slice(kafka_df)
        print(f"[PRODUCER] Published all {kafka_df.count()} records to {topic}")
        return

    cur, chunk_idx = min_ts, 0
    while cur <= max_ts:
        nxt = cur + timedelta(hours=chunk_hours)
        chunk_idx += 1
        part = kafka_df.filter((F.col("event_time") >= F.lit(cur)) & (F.col("event_time") < F.lit(nxt)))
        cnt = part.count()
        if cnt:
            write_slice(part)
            print(f"[PRODUCER] Chunk {chunk_idx}: published {cnt} records ({cur} -> {nxt - timedelta(hours=1)})")
            if delay_sec > 0 and nxt <= max_ts:
                time.sleep(delay_sec)
        cur = nxt


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--input", required=True)
    p.add_argument("--bootstrap", required=True)
    p.add_argument("--topic", required=True)
    p.add_argument("--chunk-hours", type=int, default=24)
    p.add_argument("--delay-sec", type=float, default=1.0)
    args = p.parse_args()

    spark = SparkSession.builder.appName("air-quality-batch-producer").getOrCreate()
    spark.sparkContext.setLogLevel("WARN")
    try:
        filled, min_ts, max_ts = clean_and_fill(spark, args.input)
        publish_to_kafka(filled, args.bootstrap, args.topic, args.chunk_hours, args.delay_sec, min_ts, max_ts)
    finally:
        spark.stop()


if __name__ == "__main__":
    main()
