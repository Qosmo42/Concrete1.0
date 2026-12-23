import pytest, pandas as pd
from shared.rule_engine import REG, evaluate, validate, safe_pattern
from shared.schema_engine import profile
from shared.config import Problem

cases = {
    "not_null": ("a", {}, 1),
    "required_column": ("missing", {}, 1),
    "null_percentage_max": ("a", {"limit": 30}, 1),
    "unique": ("a", {}, 1),
    "unique_combination": ("a b", {}, 1),
    "duplicate_row_percentage_max": ("", {"limit": 1}, 1),
    "numeric_range": ("b", {"min": 1, "max": 2}, 1),
    "allowed_values": ("b", {"values": ["1"]}, 1),
    "regex_match": ("b", {"pattern": "1"}, 1),
    "email_format": ("e", {}, 1),
    "date_range": ("d", {"min": "2020-01-01", "max": "2021-01-01"}, 1),
    "string_length_range": ("b", {"min": 1, "max": 1}, 1),
    "column_comparison": ("b c", {"op": "<"}, 1),
    "date_order": ("d f", {}, 1),
    "arithmetic_consistency": ("b c g", {"op": "+"}, 1),
    "conditional_required": ("b a", {"equals": "10"}, 1),
    "column_count_expected": ("", {"limit": 2}, 1),
    "schema_fingerprint_match": ("", {}, 1),
    "min_max_threshold": ("b", {"min": 1, "max": 9}, 1),
    "mean_range": ("b", {"min": 1, "max": 4}, 0),
    "standard_deviation_threshold": ("b", {"limit": 4}, 1),
    "distribution_change": ("b", {"limit": 1}, 1),
    "row_count_min": ("", {"limit": 4}, 1),
    "row_count_max": ("", {"limit": 3}, 0),
    "row_count_change_percentage": ("", {"limit": 20}, 1),
}


@pytest.mark.parametrize("k", REG)
def test_rule(k):
    df = pd.DataFrame(
        {
            a: [b, b, c]
            for a, b, c in zip(
                "abcdefg",
                ["1", "1", "2", "2020-03-01", "a@b.in", "2020-03-02", "3"],
                [None, "10", "2", "bad", "abc", "2020-03-01", "2"],
            )
        },
        dtype=object,
    )
    cols, p, failed = cases[k]
    r = dict(rule_type=k, column_or_columns=cols.split(), parameters=p)
    out, _ = evaluate(
        df,
        profile(df, {}),
        validate([r]),
        dict(rows=10, columns={"b": {"mean": 1, "std": 1}}),
        "different",
    )
    assert out["rules"][0]["records_failed"] == failed
    assert len([x for x in out["dimensions"].values() if x is not None]) == 1


@pytest.mark.parametrize("pattern", ["(a+)+$", "[", "(ab|a)*", ".*.*", "a{999}", r"\1", "a" * 129])
def test_bounded(pattern):
    with pytest.raises((Problem, ValueError)):
        safe_pattern(pattern)


def test_simple_regex():
    safe_pattern(r"^[A-Z]{2}\d+$")
    assert len(REG) == 25
