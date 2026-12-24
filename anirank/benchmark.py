"""Time the same aggregation on progressively larger cached subsets."""

from time import perf_counter

from pyspark.sql import functions as F

from .settings import EXPERIMENT, PAIR


def benchmark(ratings):
    results = []
    for pct in EXPERIMENT["benchmark_percentages"]:
        sample = (
            ratings.filter(F.pmod(F.xxhash64(*PAIR), F.lit(100)) < pct).cache()
            if pct < 100
            else ratings
        )
        n = sample.count()
        start = perf_counter()
        sample.groupBy("anime_id").avg("rating").agg(F.avg("avg(rating)")).collect()
        results.append({"rows": n, "seconds": round(perf_counter() - start, 3)})
        if pct < 100:
            sample.unpersist()
    return results
