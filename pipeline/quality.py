"""Data-quality checks on the final mart with pandera (in addition to dbt tests)."""

import pandas as pd
import pandera.pandas as pa

# Rules a "good" trip row must follow. dbt tests check keys and relations;
# pandera checks value ranges on the DataFrame we export.
FCT_TRIPS_SCHEMA = pa.DataFrameSchema(
    {
        "trip_id": pa.Column(str, unique=True, nullable=False),
        "pickup_zone_id": pa.Column(int, pa.Check.between(1, 265)),
        "dropoff_zone_id": pa.Column(int, pa.Check.between(1, 265)),
        "payment_type_id": pa.Column(int, pa.Check.isin([1, 2, 3, 4, 5, 6])),
        "trip_distance_miles": pa.Column(float, pa.Check.between(0, 500)),
        "duration_minutes": pa.Column(float, pa.Check.between(0, 24 * 60)),
        "total_amount": pa.Column(float, pa.Check.ge(0)),
        "tip_amount": pa.Column(float, pa.Check.ge(0)),
    },
    strict=False,  # extra columns are allowed
    coerce=True,  # cast types first (e.g. int32 -> int64)
)


def validate_trips(df: pd.DataFrame) -> pd.DataFrame:
    """Validate the fct_trips DataFrame; raise pandera.errors.SchemaErrors if any rule fails."""
    return FCT_TRIPS_SCHEMA.validate(df, lazy=True)
