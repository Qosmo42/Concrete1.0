
import pandas as pd
import duckdb
import pandera.pandas as pa

from pathlib import Path


# ---------------------------------
# 1. PROJECT CONFIGURATION
# ---------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT
    / "data"
    / "staging"
    / "smart_meter.duckdb"
)

REPORT_DIR = PROJECT_ROOT / "reports"


# ---------------------------------
# 2. VALIDATION THRESHOLDS
# ---------------------------------

MIN_VOLTAGE = 180
MAX_VOLTAGE = 260

EXPECTED_INTERVAL_MINUTES = 1

POWER_CONVERSION_FACTOR = 1000 / 60


# ---------------------------------
# 3. DEFINE PANDERA SCHEMA
# ---------------------------------

def create_validation_schema():

    schema = pa.DataFrameSchema({

        "global_active_power": pa.Column(
            float,
            checks=pa.Check.ge(0),
            nullable=True
        ),

        "global_reactive_power": pa.Column(
            float,
            checks=pa.Check.ge(0),
            nullable=True
        ),

        "voltage": pa.Column(
            float,
            checks=pa.Check.in_range(
                MIN_VOLTAGE,
                MAX_VOLTAGE
            ),
            nullable=True
        ),

        "global_intensity": pa.Column(
            float,
            checks=pa.Check.ge(0),
            nullable=True
        ),

        "sub_metering_1": pa.Column(
            float,
            checks=pa.Check.ge(0),
            nullable=True
        ),

        "sub_metering_2": pa.Column(
            float,
            checks=pa.Check.ge(0),
            nullable=True
        ),

        "sub_metering_3": pa.Column(
            float,
            checks=pa.Check.ge(0),
            nullable=True
        )

    }, checks=[

        pa.Check(
            lambda df: (
                ~df[
                    [
                        "global_active_power",
                        "sub_metering_1",
                        "sub_metering_2",
                        "sub_metering_3"
                    ]
                ].notna().all(axis=1)
            )
            |
            (
                (
                    df["sub_metering_1"]
                    + df["sub_metering_2"]
                    + df["sub_metering_3"]
                )
                <= (
                    df["global_active_power"]
                    * POWER_CONVERSION_FACTOR
                    + 0.01
                )
            ),
            name="sub_metering_consistency"
        )

    ])

    return schema

# ------------------------------------------
# 4. PANDERA BATCH VALIDATION
# ------------------------------------------

from pandera.errors import SchemaErrors


def validate_with_pandera(batch_size=100_000):

    print("\nSTARTING PANDERA VALIDATION")

    # Connect to the existing database
    conn = duckdb.connect(
        str(DATABASE_FILE),
        read_only=True
    )

    schema = create_validation_schema()

    all_failures = []

    total_records = conn.execute("""
        SELECT COUNT(*)
        FROM staging_meter_readings
    """).fetchone()[0]

    failed_row_numbers = set()

    try:

        # Process records in batches
        for start_row in range(
            1,
            total_records + 1,
            batch_size
        ):

            end_row = start_row + batch_size

            batch = conn.execute("""
                SELECT
                    source_row_number,
                    global_active_power,
                    global_reactive_power,
                    voltage,
                    global_intensity,
                    sub_metering_1,
                    sub_metering_2,
                    sub_metering_3

                FROM staging_meter_readings

                WHERE source_row_number >= ?
                  AND source_row_number < ?

                ORDER BY source_row_number

            """, [start_row, end_row]).fetchdf()

            if batch.empty:
                continue

            try:

                # Apply our previously defined Pandera schema
                schema.validate(
                    batch,
                    lazy=True
                )

            except SchemaErrors as error:

                failures = error.failure_cases.copy()

                # Map Pandas row indexes to original source rows
                if "index" in failures.columns:

                    failures["source_row_number"] = (
                        failures["index"].map(
                            batch["source_row_number"]
                        )
                    )

                # Keep failed records for investigation
                all_failures.append(failures)

                failed_row_numbers.update(
                    failures["source_row_number"]
                    .dropna()
                    .astype(int)
                    .tolist()
                )

            print(
                f"Validated up to "
                f"{min(end_row - 1, total_records):,} "
                f"of {total_records:,} records"
            )

    finally:

        conn.close()

    # Combine failure details from all batches
    if all_failures:

        failure_df = pd.concat(
            all_failures,
            ignore_index=True
        )

    else:

        failure_df = pd.DataFrame()

    # Calculate validation summary
    failed_rows = len(failed_row_numbers)

    passed_rows = total_records - failed_rows

    failure_percentage = (
        failed_rows / total_records * 100
        if total_records > 0 else 0
    )

    # Save validation results
    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    failure_df.to_csv(
        REPORT_DIR / "validation_failures.csv",
        index=False
    )

    summary = pd.DataFrame([{

        "total_records": total_records,

        "passed_rows": passed_rows,

        "failed_rows": failed_rows,

        "failure_percentage": round(
            failure_percentage, 4
        )

    }])

    summary.to_csv(
        REPORT_DIR / "validation_summary.csv",
        index=False
    )

    print("\nPANDERA VALIDATION COMPLETED")

    print(summary.to_string(index=False))

    return summary, failure_df


if __name__ == "__main__":
    validate_with_pandera()
