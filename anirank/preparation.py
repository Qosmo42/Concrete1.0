"""Clean the two CSV files and persist their Parquet and profiling outputs."""

import json

from pyspark.sql import functions as F

from .settings import DATA, DATASET, PAIR


def clean(raw, catalog):
    return (
        raw.filter("user_id > 0 AND rating BETWEEN 1 AND 10")
        .join(F.broadcast(catalog.select("anime_id")), "anime_id", "left_semi")
        .groupBy(*PAIR)
        .agg(F.avg("rating").alias("rating"))
    )


def prepare(spark):
    DATA.mkdir(parents=True, exist_ok=True)
    catalog = (
        spark.read.csv(
            str(DATASET / "anime.csv"),
            header=True,
            escape='"',
            schema="anime_id int,name string,genre string,type string,episodes string,rating double,members int",
        )
        .select("anime_id", "name", "genre", "type")
        .dropna(subset=["anime_id", "name"])
        .dropDuplicates(["anime_id"])
        .fillna({"genre": "Unknown"})
        .cache()
    )
    raw = spark.read.csv(
        str(DATASET / "rating.csv"),
        header=True,
        schema="user_id int,anime_id int,rating int",
    ).cache()
    counts = (
        raw.agg(
            F.count("*").alias("raw"),
            F.sum((F.col("rating") == -1).cast("int")).alias("unrated"),
        )
        .first()
        .asDict()
    )
    counts["titles"] = catalog.count()
    assert counts["raw"] >= 1_000_000
    ratings = clean(raw, catalog)
    for name, frame in [("ratings", ratings), ("catalog", catalog)]:
        frame.write.mode("overwrite").parquet(str(DATA / name))
    raw.unpersist()
    ratings = spark.read.parquet(str(DATA / "ratings")).cache()
    counts.update(
        ratings.agg(
            F.count("*").alias("clean"),
            F.countDistinct("user_id").alias("users"),
            F.round(F.avg("rating"), 3).alias("mean"),
        )
        .first()
        .asDict()
    )
    assert counts["clean"] >= 1_000_000
    counts["distribution"] = {
        str(r.rating): r["count"]
        for r in ratings.groupBy("rating").count().orderBy("rating").collect()
    }
    (DATA / "profile.json").write_text(json.dumps(counts, indent=2))
    return ratings, catalog, counts
