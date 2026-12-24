"""Sum item cosine similarities over a fan’s liked titles."""

from pyspark.sql import functions as F

from ..settings import PAIR


def collaborative(likes, users):
    support = likes.groupBy("anime_id").count()
    src = likes.withColumnRenamed("anime_id", "seed")
    pairs = (
        src.join(likes, "user_id")
        .filter("seed != anime_id")
        .groupBy("seed", "anime_id")
        .agg(F.count("*").alias("common"))
    )
    weights = (
        pairs.join(support, "anime_id")
        .join(support.toDF("seed", "freq"), "seed")
        .select(
            "seed",
            "anime_id",
            (F.col("common") / F.sqrt(F.col("freq") * F.col("count"))).alias("sim"),
        )
    )
    profiles = src.join(F.broadcast(users), "user_id")
    return (
        weights.join(F.broadcast(profiles), "seed")
        .groupBy(*PAIR)
        .agg(F.sum("sim").alias("CF"))
    )
