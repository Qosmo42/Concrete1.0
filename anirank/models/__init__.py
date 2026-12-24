"""Join the four scores on the same candidate set."""

from ..settings import PAIR

MODELS = ["Popularity", "CF", "ALS", "Content"]


def combine_scores(als, pop, cf, genres):
    return (
        als.join(pop, "anime_id", "left")
        .join(cf, PAIR, "left")
        .join(genres, PAIR, "left")
        .fillna(0, ["Popularity", "CF", "Content"])
        .select(*PAIR, "rating", *MODELS)
    )
