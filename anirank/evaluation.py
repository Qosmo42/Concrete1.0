"""Rank titles, compute comparable metrics and export top picks."""

from pyspark.sql import Window
from pyspark.sql import functions as F

from .models import MODELS
from .settings import EXPERIMENT

K = EXPERIMENT["top_k"]


def ranked(frame, model):
    w = Window.partitionBy("user_id").orderBy(F.desc(model), "anime_id")
    return frame.withColumn("pos", F.row_number().over(w)).filter(F.col("pos") <= K)


def metrics(scores, top):
    positives = (
        scores.filter(F.col("rating") >= EXPERIMENT["like_threshold"])
        .groupBy("user_id")
        .agg(F.count("*").alias("relevant"))
    )
    hit = F.when(F.col("rating") >= EXPERIMENT["like_threshold"], 1).otherwise(0)
    ideal = F.expr(
        f"aggregate(sequence(1, least({K}, cast(relevant as int))), 0D, (a,i) -> a + 1D/log2(i+1))"
    )
    return (
        top.groupBy("user_id")
        .agg(
            F.sum(hit).alias("hits"), F.sum(hit / F.log2(F.col("pos") + 1)).alias("dcg")
        )
        .join(positives, "user_id")
        .agg(
            F.avg(F.col("hits") / K).alias("precision"),
            F.avg(F.col("hits") / F.col("relevant")).alias("recall"),
            F.avg(F.col("dcg") / ideal).alias("ndcg"),
        )
        .first()
        .asDict()
    )


def errors(scores):
    residual = F.col("ALS") - F.col("rating")
    return (
        scores.agg(
            F.sqrt(F.avg(residual * residual)).alias("rmse"),
            F.avg(F.abs(residual)).alias("mae"),
        )
        .first()
        .asDict()
    )


def evaluate(scores, catalog):
    table, picks = {}, {}
    for model in MODELS:
        top = ranked(scores, model).cache()
        table[model] = metrics(scores, top)
        if model == "ALS":
            table[model].update(errors(scores))
        rows = (
            top.join(F.broadcast(catalog), "anime_id")
            .orderBy("user_id", "pos")
            .select("user_id", "anime_id", "name", "genre", "type")
            .collect()
        )
        for row in rows:
            pick = row.asDict()
            user = str(pick.pop("user_id"))
            picks.setdefault(user, {}).setdefault(model, []).append(pick)
        top.unpersist()
    return table, picks
