from shared.schema_engine import profile
from shared.anomaly_engine import detect
from shared.scoring import score
import pandas as pd


def test_drift():
    df = pd.DataFrame(dict(a=list(map(str, range(100))), b=["old"] * 100, c=["1"] * 100), dtype=object)
    a = profile(df, {})
    detect(df, a)
    d = pd.DataFrame(
        dict(a=list(map(str, range(500, 629))) + ["9999"], b=["new"] * 130, c=[None] * 15 + ["1"] * 115),
        dtype=object,
    )
    events = detect(d, profile(d, {}), a)
    assert {x["method"] for x in events} == {
        "IQR",
        "Z-score",
        "Modified Z-score",
        "Unseen category",
        "PSI",
        "Row count",
        "Null spike",
    }
    assert all(x["label"] == "Potential Anomaly" for x in events)
    assert not detect(df, a, a)


def test_constant():
    df = pd.DataFrame(dict(a=["1"] * 12, b=[None] * 12, c=["1"] + [None] * 11))
    assert not detect(df, profile(df, {}))


def test_scores():
    assert score([])["quality_score"] is None
    result = score(
        [
            dict(status="FAIL", category=k, failure_percentage=p)
            for k, p in [("validity", 10), ("statistical", 50)]
        ]
    )
    assert result["quality_score"] == 75 and result["dimensions"]["uniqueness"] is None
