"""Score titles by the genre frequencies in the liked profile."""

from pyspark.sql import functions as F

from ..settings import PAIR


def content(likes, items, catalog):
    tags = catalog.filter("genre != 'Unknown'").select(
        "anime_id", F.explode(F.split("genre", r",\s*")).alias("tag")
    )
    profile = (
        likes.join(F.broadcast(tags), "anime_id").groupBy("user_id", "tag").count()
    )
    return (
        items.join(F.broadcast(tags), "anime_id")
        .join(profile, ["user_id", "tag"])
        .groupBy(*PAIR)
        .agg(F.sum("count").alias("Content"))
    )
