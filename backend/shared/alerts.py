import math

from .config import require

FIELDS = ("quality_score_below", "quarantined_percentage_above")


def defaults():
    return dict.fromkeys(FIELDS)


def validate(value):
    require(type(value) is dict and set(value) == set(FIELDS), "Check alert thresholds")
    result = {}
    for key in FIELDS:
        threshold = value[key]
        require(
            threshold is None
            or type(threshold) in (int, float)
            and math.isfinite(threshold)
            and 0 <= threshold <= 100,
            "Thresholds must be between 0 and 100",
        )
        result[key] = threshold
    return result


def configured(value):
    return any(value.get(key) is not None for key in FIELDS)


def evaluate(settings, quality_score, quarantined, rows):
    matches = []
    score_limit = settings.get("quality_score_below")
    if score_limit is not None and quality_score is not None and quality_score < score_limit:
        matches.append(
            dict(metric="Quality score", condition="below", threshold=score_limit, actual=quality_score)
        )
    quarantine_limit = settings.get("quarantined_percentage_above")
    if quarantine_limit is not None and rows:
        actual = 100 * quarantined / rows
        if actual > quarantine_limit:
            matches.append(
                dict(
                    metric="Quarantined rows",
                    condition="above",
                    threshold=quarantine_limit,
                    actual=actual,
                )
            )
    return matches
