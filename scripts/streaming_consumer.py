import argparse

from pyspark.sql import SparkSession, Window, functions as F, types as T

POLLUTANTS = ["pm25", "pm10", "no2", "so2", "o3", "co"]
EVENT_SCHEMA = T.StructType([
    T.StructField("city", T.StringType(), False),
    T.StructField("event_time", T.TimestampType(), False),
    T.StructField("aqi", T.DoubleType(), False),
    *[T.StructField(c, T.DoubleType(), False) for c in POLLUTANTS],
])


def build_emit_fn(output_path: str | None):
    def emit_rankings(batch_df, batch_id: int):
        full = batch_df.filter(F.col("hrs") == 8).cache()
        if full.isEmpty():
            full.unpersist()
            return

        rank_win = Window.partitionBy("window").orderBy(
            F.col("V1").asc(), F.col("V2").asc(), F.col("city").asc()
        )
        ranked = (
            full.withColumn("rank", F.row_number().over(rank_win))
            .select(
                F.col("window.start").alias("window_start"),
                F.col("window.end").alias("window_end"),
                "rank",
                "city",
                F.round("V1", 4).alias("V1"),
                F.round("V2", 4).alias("V2"),
            )
            .cache()
        )

        windows = ranked.select("window_start", "window_end").distinct().orderBy("window_start").collect()
        for w in windows:
            win_df = ranked.filter(F.col("window_start") == F.lit(w.window_start)).orderBy("rank")
            n_cities = win_df.count()
            print(f"\n=== Batch {batch_id} | Window: {w.window_start} -> {w.window_end} | Cities: {n_cities} ===")
            win_df.select("rank", "city", "V1", "V2").show(50, truncate=False)

        if output_path:
            ranked.orderBy("window_start", "rank").write.mode("append").option("header", True).csv(output_path)

        ranked.unpersist()
        full.unpersist()

    return emit_rankings


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--bootstrap", required=True)
    p.add_argument("--topic", required=True)
    p.add_argument("--checkpoint", required=True)
    p.add_argument("--max-offsets", type=int, default=250)
    p.add_argument("--output", default=None)
    args = p.parse_args()

    spark = SparkSession.builder.appName("air-quality-streaming-consumer").getOrCreate()
    spark.sparkContext.setLogLevel("WARN")

    stream = (
        spark.readStream.format("kafka")
        .option("kafka.bootstrap.servers", args.bootstrap)
        .option("subscribe", args.topic)
        .option("startingOffsets", "earliest")
        .option("maxOffsetsPerTrigger", args.max_offsets)
        .load()
        .select(
            F.from_json(
                F.col("value").cast("string"),
                EVENT_SCHEMA,
                {"timestampFormat": "yyyy-MM-dd HH:mm:ss"},
            ).alias("d")
        )
        .select("d.*")
        .withColumn("row_max", F.greatest(*[F.col(c) for c in POLLUTANTS]))
    )

    windowed = (
        stream.withWatermark("event_time", "1 hour")
        .groupBy(F.window("event_time", "8 hours", "1 hour"), F.col("city"))
        .agg(
            F.avg("aqi").alias("V1"),
            F.max("row_max").alias("V2"),
            F.count("*").alias("hrs"),
        )
    )

    query = (
        windowed.writeStream.outputMode("append")
        .foreachBatch(build_emit_fn(args.output))
        .option("checkpointLocation", args.checkpoint)
        .trigger(processingTime="2 seconds")
        .start()
    )
    query.awaitTermination()


if __name__ == "__main__":
    main()
