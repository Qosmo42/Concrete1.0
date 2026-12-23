from shared.quarantine import exports, safe
from shared.rule_engine import evaluate, validate
from shared.schema_engine import profile
from conftest import drain
from shared.s3_store import Store, run
import pandas as pd, csv, io


def test_export_header_collisions():
    reserved = "_dataguard_failure_reasons"
    df = pd.DataFrame([[1, 2, 3, 4]], columns=[reserved, "source_" + reserved, "=x", "'=x"])
    clean, bad, _ = exports(df, [], {})
    assert len(set(next(csv.reader(io.StringIO(bad.decode()))))) == 5
    assert next(csv.reader(io.StringIO(clean.decode())))[0] != reserved


def test_multi():
    df = pd.DataFrame({"x": ["=x", "5", "5"], "_dataguard_failure_reasons": ["a", "b", "c"]})
    rules = validate(
        [
            dict(rule_type="numeric_range", column_or_columns=["x"], parameters=dict(min=5, max=8)),
            dict(rule_type="allowed_values", column_or_columns=["x"], parameters=dict(values=["5"])),
            dict(rule_type="row_count_min", parameters=dict(limit=100)),
        ]
    )
    report, masks = evaluate(df, profile(df, {}), rules)
    good, bad, counts = exports(df, rules, masks)
    assert counts == (2, 1) and report["rules_failed"] == 3
    row = list(csv.DictReader(io.StringIO(bad.decode())))[0]
    assert row["x"] == "'=x" and " | " in row["_dataguard_failure_reasons"]
    assert all(safe(x).startswith("'") for x in ["-5", " +5", "@x", "=x"])


def test_escape(api):
    api.create("<b>Unsafe</b>")
    api.upload()
    api.approve()
    r = api.start()
    drain()
    assert (
        b"&lt;b&gt;Unsafe"
        in Store().read(run(api.user["user_id"], api.d, r) + "results/quality_certificate.html")[0]
    )
