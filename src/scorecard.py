
import duckdb
import pandas as pd
from pathlib import Path

# ------------------------------------------
# 1. PROJECT CONFIGURATION
# ------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT / "data" / "staging" / "smart_meter.duckdb"
)

REPORT_DIR = PROJECT_ROOT / "reports"

MEASUREMENT_COLUMNS = [
    "global_active_power",
    "global_reactive_power",
    "voltage",
    "global_intensity",
    "sub_metering_1",
    "sub_metering_2",
    "sub_metering_3"
]


# ------------------------------------------
# 2. LOAD PREVIOUS REPORTS
# ------------------------------------------

def load_quality_reports():

    required_files = [
        "completeness_report.csv",
        "missing_pattern_report.csv",
        "uniqueness_report.csv",
        "timeliness_report.csv",
        "validation_failures.csv"
    ]

    for file_name in required_files:

        file_path = REPORT_DIR / file_name

        if not file_path.exists():
            raise FileNotFoundError(
                f"Required report not found: {file_name}"
            )

    reports = {

        "completeness": pd.read_csv(
            REPORT_DIR / "completeness_report.csv"
        ),

        "missing_pattern": pd.read_csv(
            REPORT_DIR / "missing_pattern_report.csv"
        ),

        "uniqueness": pd.read_csv(
            REPORT_DIR / "uniqueness_report.csv"
        ),

        "timeliness": pd.read_csv(
            REPORT_DIR / "timeliness_report.csv"
        ),

        "failures": pd.read_csv(
            REPORT_DIR / "validation_failures.csv"
        )
    }

    return reports


# ------------------------------------------
# 3. GET TOTAL RECORD COUNT
# ------------------------------------------

def get_total_records():

    conn = duckdb.connect(
        str(DATABASE_FILE),
        read_only=True
    )

    try:

        total_records = conn.execute("""
            SELECT COUNT(*)
            FROM staging_meter_readings
        """).fetchone()[0]

    finally:

        conn.close()

    return total_records


# ------------------------------------------
# 4. CALCULATE QUALITY SCORES
# ------------------------------------------

def calculate_quality_scores():

    print("\nBUILDING DATA QUALITY SCORECARD")

    reports = load_quality_reports()

    total_records = get_total_records()

    completeness_df = reports["completeness"]

    missing_pattern_df = reports["missing_pattern"]

    uniqueness_df = reports["uniqueness"]

    timeliness_df = reports["timeliness"]

    failure_df = reports["failures"]


    # --------------------------------
    # A. COMPLETENESS
    # --------------------------------

    measurement_report = completeness_df[
        completeness_df["column_name"].isin(
            MEASUREMENT_COLUMNS
        )
    ]

    missing_measurements = int(
        measurement_report["missing_count"].sum()
    )

    expected_measurements = (
        total_records * len(MEASUREMENT_COLUMNS)
    )

    populated_measurements = (
        expected_measurements - missing_measurements
    )

    completeness_score = (
        populated_measurements / expected_measurements * 100
        if expected_measurements > 0 else 0
    )


    # --------------------------------
    # B. VALIDITY
    # --------------------------------

    # Count failures from individual column rules.
    # Exclude the consistency check because it is
    # measured separately below.

    validity_failures = failure_df[
        (failure_df["check"] != "sub_metering_consistency")
        & (failure_df["column"].isin(MEASUREMENT_COLUMNS))
    ]

    invalid_measurement_cells = (
        validity_failures[
            ["source_row_number", "column"]
        ]
        .drop_duplicates()
        .shape[0]
    )

    validity_score = (
        (
            populated_measurements - invalid_measurement_cells
        ) / populated_measurements * 100
        if populated_measurements > 0 else 0
    )


    # --------------------------------
    # C. UNIQUENESS
    # --------------------------------

    excess_duplicates = int(
        uniqueness_df.loc[
            0, "excess_duplicate_records"
        ]
    )

    unique_records = (
        total_records - excess_duplicates
    )

    uniqueness_score = (
        unique_records / total_records * 100
        if total_records > 0 else 0
    )


    # --------------------------------
    # D. CONSISTENCY
    # --------------------------------

    complete_records = int(
        missing_pattern_df.loc[
            0, "records_with_complete_measurements"
        ]
    )

    consistency_failures = failure_df[
        failure_df["check"] == "sub_metering_consistency"
    ]

    inconsistent_records = (
        consistency_failures["source_row_number"]
        .dropna()
        .nunique()
    )

    consistent_records = (
        complete_records - inconsistent_records
    )

    consistency_score = (
        consistent_records / complete_records * 100
        if complete_records > 0 else 0
    )


    # --------------------------------
    # E. TIMELINESS
    # --------------------------------

    observed_timestamps = int(
        timeliness_df.loc[
            0, "observed_timestamps"
        ]
    )

    expected_timestamps = int(
        timeliness_df.loc[
            0, "expected_timestamps"
        ]
    )

    timeliness_score = (
        observed_timestamps / expected_timestamps * 100
        if expected_timestamps > 0 else 0
    )


    # --------------------------------
    # 5. BUILD FINAL SCORECARD
    # --------------------------------

    scorecard = pd.DataFrame([

        {
            "dimension": "Completeness",
            "score_percentage": completeness_score,
            "numerator": populated_measurements,
            "denominator": expected_measurements,
            "unit": "Measurement cells"
        },

        {
            "dimension": "Validity",
            "score_percentage": validity_score,
            "numerator": populated_measurements - invalid_measurement_cells,
            "denominator": populated_measurements,
            "unit": "Populated measurement cells"
        },

        {
            "dimension": "Uniqueness",
            "score_percentage": uniqueness_score,
            "numerator": unique_records,
            "denominator": total_records,
            "unit": "Records"
        },

        {
            "dimension": "Consistency",
            "score_percentage": consistency_score,
            "numerator": consistent_records,
            "denominator": complete_records,
            "unit": "Complete measurement records"
        },

        {
            "dimension": "Timeliness",
            "score_percentage": timeliness_score,
            "numerator": observed_timestamps,
            "denominator": expected_timestamps,
            "unit": "Timestamps"
        }

    ])

    scorecard["score_percentage"] = (
        scorecard["score_percentage"].round(4)
    )


    # --------------------------------
    # 6. SAVE SCORECARD
    # --------------------------------

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    output_file = (
        REPORT_DIR / "data_quality_scorecard.csv"
    )

    scorecard.to_csv(
        output_file,
        index=False
    )


    # --------------------------------
    # 7. DISPLAY RESULTS
    # --------------------------------

    print("\nFINAL DATA QUALITY SCORECARD")

    print(
        scorecard.to_string(index=False)
    )

    print("\nScorecard saved to:")
    print(output_file)

    return scorecard


# ------------------------------------------
# 8. EXECUTE SCRIPT
# ------------------------------------------

if __name__ == "__main__":

    calculate_quality_scores()
