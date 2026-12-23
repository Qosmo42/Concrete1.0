import pandas as pd
from shared.schema_engine import profile, compare


def test_compare():
    a = profile(pd.DataFrame({"x": ["1", "2"]}), {})
    b = profile(pd.DataFrame({"x": ["1.2", "2"], "y": ["a", None]}), {})
    assert a["columns"]["x"]["type"] == "integer"
    assert not compare(a, b, "STRICT")["compatible"]
    assert compare(a, b, "COMPATIBLE")["compatible"]
    assert not compare(b, a, "COMPATIBLE")["compatible"]
    assert compare(b, a, "FLEXIBLE")["compatible"]
