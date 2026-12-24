import pytest
from pyspark.sql import functions as F

from anirank.evaluation import errors, metrics, ranked
from anirank.models import MODELS, combine_scores
from anirank.models.als import build_als, predict
from anirank.models.collaborative import collaborative
from anirank.models.content import content
from anirank.preparation import clean
from anirank.sampling import candidates, history, split
from anirank.settings import PAIR
from anirank.spark import session


@pytest.fixture(scope="module")
def spark():
    s = session()
    yield s
    s.stop()


def test_clean(spark):
    raw = spark.createDataFrame(
        [(1, 1, 8), (1, 1, 10), (2, 1, -1), (2, 1, None), (2, 3, 9), (3, 1, 11)],
        "user_id int, anime_id int, rating int",
    )
    assert clean(raw, spark.range(1, 2).toDF("anime_id")).collect() == [(1, 1, 9.0)]


def test_models(spark):
    rows = [(u, i, 8 + (u + i) % 3) for u in range(1, 11) for i in range(1, 21)]
    ratings = spark.createDataFrame(rows, "user_id int, anime_id int, rating int")
    catalog = spark.range(1, 31).selectExpr(
        "cast(id as int) anime_id", "'Action, Drama' genre"
    )
    train, test = split(ratings)
    assert train.join(test, PAIR).count() == 0
    items = candidates(train, test, catalog).cache()
    assert not items.join(train, PAIR).take(1)
    likes = history(train)
    users = items.select("user_id").distinct()
    predictions = build_als().fit(train).transform(items)
    scores = combine_scores(
        predict(predictions, train.agg(F.avg("rating")).first()[0]),
        train.groupBy("anime_id").agg(F.count("*").alias("Popularity")),
        collaborative(likes, users),
        content(likes, items, catalog),
    ).cache()
    assert scores.dropna(subset=MODELS).count() == items.count()
    assert scores.filter("anime_id > 20 and ALS BETWEEN 8 AND 10").count() == 100
    assert scores.filter("CF > 0 AND Content > 0").count()
    assert (
        ranked(scores.filter("anime_id > 20"), "Popularity")
        .filter("pos=1")
        .first()
        .anime_id
        == 21
    )


def test_metrics(spark):
    frame = spark.createDataFrame(
        [(1, 1, 8.0, 6.0), (1, 2, 3.0, 3.0)],
        "user_id int, anime_id int, rating double, ALS double",
    )
    assert metrics(frame, ranked(frame, "ALS")) == {
        "precision": 0.1,
        "recall": 1,
        "ndcg": 1,
    }
    assert metrics(frame, ranked(frame.filter("anime_id=2"), "ALS")) == {
        "precision": 0,
        "recall": 0,
        "ndcg": 0,
    }
    assert errors(frame) == pytest.approx({"rmse": 2**0.5, "mae": 1})
