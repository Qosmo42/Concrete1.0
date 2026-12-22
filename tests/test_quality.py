"""Tests for the pandera data-quality rules."""

import pandas as pd
import pandera.errors
import pytest

from pipeline.quality import validate_trips


def good_rows() -> pd.DataFrame:
    """Two trips that follow every rule."""
    return pd.DataFrame({
        "trip_id": ["2024-01-0", "2024-01-1"],
        "pickup_zone_id": [74, 75], "dropoff_zone_id": [75, 74],
        "payment_type_id": [1, 2],
        "trip_distance_miles": [1.5, 2.0], "duration_minutes": [12.0, 9.5],
        "total_amount": [13.5, 10.0], "tip_amount": [2.0, 0.0],
    })


def test_valid_rows_pass():
    assert len(validate_trips(good_rows())) == 2


@pytest.mark.parametrize(
    "column, bad_value",
    [("total_amount", -5.0), ("pickup_zone_id", 999), ("payment_type_id", 9),
     ("duration_minutes", -1.0)],
)
def test_bad_values_fail(column, bad_value):
    df = good_rows()
    df.loc[0, column] = bad_value
    with pytest.raises(pandera.errors.SchemaErrors):
        validate_trips(df)


def test_duplicate_trip_id_fails():
    df = good_rows()
    df.loc[1, "trip_id"] = df.loc[0, "trip_id"]
    with pytest.raises(pandera.errors.SchemaErrors):
        validate_trips(df)
