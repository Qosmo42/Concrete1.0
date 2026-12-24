"""Create one shared train/test split, evaluation pool and bounded like history."""

from pyspark.sql import Window
from pyspark.sql import functions as F

from .settings import EXPERIMENT, PAIR


def split(ratings):
    held = (
        F.pmod(
            F.xxhash64(*PAIR, F.lit(EXPERIMENT["seed"])),
            F.lit(EXPERIMENT["test_modulus"]),
        )
        == 0
    )
    return ratings.filter(~held), ratings.filter(held)


def sample_order(col):
    return [F.xxhash64(col, F.lit(EXPERIMENT["seed"])), F.col(col)]


def candidates(train, test, catalog):
    eligible = (
        train.filter(F.col("rating") >= EXPERIMENT["like_threshold"])
        .select("user_id")
        .distinct()
        .join(
            test.filter(F.col("rating") >= EXPERIMENT["like_threshold"])
            .select("user_id")
            .distinct(),
            "user_id",
        )
        .orderBy(*sample_order("user_id"))
        .limit(EXPERIMENT["max_users"])
        .cache()
    )
    pool = (
        catalog.select("anime_id")
        .orderBy(*sample_order("anime_id"))
        .limit(EXPERIMENT["pool_size"])
    )
    judged = test.join(F.broadcast(eligible), "user_id")
    return (
        eligible.crossJoin(pool)
        .unionByName(judged.select(*PAIR))
        .distinct()
        .join(train, PAIR, "left_anti")
        .join(judged, PAIR, "left")
    )


def history(train):
    w = Window.partitionBy("user_id").orderBy(*sample_order("anime_id"))
    return (
        train.filter(F.col("rating") >= EXPERIMENT["like_threshold"])
        .withColumn("n", F.row_number().over(w))
        .filter(F.col("n") <= EXPERIMENT["history_limit"])
        .select(*PAIR)
    )
