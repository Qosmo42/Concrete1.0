"""Fit explicit MLlib ALS and handle unknown users or items."""

from pyspark.ml.recommendation import ALS
from pyspark.sql import functions as F

from ..settings import ALS_OPTIONS, EXPERIMENT


def predict(frame, mean):
    score = F.col("prediction")
    return frame.withColumn(
        "ALS",
        F.when(score.isNull() | F.isnan(score), mean).otherwise(
            F.least(F.lit(10.0), F.greatest(F.lit(1.0), score))
        ),
    )


def build_als():
    return ALS(
        userCol="user_id",
        itemCol="anime_id",
        ratingCol="rating",
        seed=EXPERIMENT["seed"],
        **ALS_OPTIONS,
    )
