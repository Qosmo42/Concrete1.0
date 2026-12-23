
# ==========================================
# SMART-METER DATA QUALITY PROJECT
# MODULE: EXPLORATORY DATA PROFILING
# ==========================================

import duckdb
from pathlib import Path


# ------------------------------------------
# 1. DEFINE PROJECT PATHS
# ------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT
    / "data"
    / "staging"
    / "smart_meter.duckdb"
)

REPORT_DIR = PROJECT_ROOT / "reports"


# ------------------------------------------
# 2. DEFINE MEASUREMENT COLUMNS
# ------------------------------------------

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
# 3. CONNECT TO DATABASE
# ------------------------------------------

def get_connection():

    if not DATABASE_FILE.exists():
        raise FileNotFoundError(
            f"DuckDB database not found: {DATABASE_FILE}"
        )

    conn = duckdb.connect(
        str(DATABASE_FILE),
        read_only=True
    )

    # Verify that the expected table exists
    tables = conn.execute(
        "SHOW TABLES"
    ).fetchdf()["name"].tolist()

    if "staging_meter_readings" not in tables:
        conn.close()
        raise ValueError(
            "staging_meter_readings table not found. "
            "Run ingestion.py first."
        )

    return conn


# ------------------------------------------
# 4. BASIC DATASET INFORMATION
# ------------------------------------------

def profile_basic_information(conn):

    print("\n1. BASIC DATASET INFORMATION")

    result = conn.execute("""
        SELECT
            COUNT(*) AS total_records,
            COUNT(DISTINCT reading_timestamp)
                AS unique_timestamps,
            MIN(reading_timestamp) AS first_reading,
            MAX(reading_timestamp) AS last_reading
        FROM staging_meter_readings
    """).fetchdf()

    print(result.to_string(index=False))

    return result


# ------------------------------------------
# 5. MISSING VALUE ANALYSIS
# ------------------------------------------

def profile_missing_values(conn):

    print("\n2. MISSING VALUE ANALYSIS")

    columns = [
        "reading_timestamp"
    ] + MEASUREMENT_COLUMNS

    total_records = conn.execute("""
        SELECT COUNT(*)
        FROM staging_meter_readings
    """).fetchone()[0]

    results = []

    for column in columns:

        missing_count = conn.execute(f"""
            SELECT COUNT(*)
            FROM staging_meter_readings
            WHERE {column} IS NULL
        """).fetchone()[0]

        missing_percentage = (
            missing_count / total_records * 100
            if total_records > 0 else 0
        )

        results.append({
            "column_name": column,
            "total_records": total_records,
            "missing_values": missing_count,
            "missing_percentage": round(
                missing_percentage, 4
            )
        })

    import pandas as pd

    missing_df = pd.DataFrame(results)

    print(missing_df.to_string(index=False))

    missing_df.to_csv(
        REPORT_DIR / "missing_values.csv",
        index=False
    )

    return missing_df


# ------------------------------------------
# 6. DUPLICATE TIMESTAMP ANALYSIS
# ------------------------------------------

def profile_duplicates(conn):

    print("\n3. DUPLICATE TIMESTAMP ANALYSIS")

    result = conn.execute("""
        SELECT
            COUNT(*) AS total_records,

            COUNT(DISTINCT reading_timestamp)
                AS unique_timestamps,

            COUNT(*) - COUNT(reading_timestamp)
                AS null_timestamps,

            COUNT(*) FILTER (
                WHERE reading_timestamp IS NOT NULL
            ) - COUNT(DISTINCT reading_timestamp)
                AS duplicate_rows

        FROM staging_meter_readings
    """).fetchdf()

    print(result.to_string(index=False))

    result.to_csv(
        REPORT_DIR / "duplicate_summary.csv",
        index=False
    )

    return result


# ------------------------------------------
# 7. NUMERICAL STATISTICAL PROFILING
# ------------------------------------------

def profile_numeric_statistics(conn):

    print("\n4. NUMERICAL STATISTICS")

    result = conn.execute("""
        SELECT

            'global_active_power' AS column_name,

            MIN(global_active_power) AS minimum,

            MAX(global_active_power) AS maximum,

            AVG(global_active_power) AS average,

            MEDIAN(global_active_power) AS median

        FROM staging_meter_readings

        UNION ALL

        SELECT

            'voltage',

            MIN(voltage),

            MAX(voltage),

            AVG(voltage),

            MEDIAN(voltage)

        FROM staging_meter_readings

        UNION ALL

        SELECT

            'global_intensity',

            MIN(global_intensity),

            MAX(global_intensity),

            AVG(global_intensity),

            MEDIAN(global_intensity)

        FROM staging_meter_readings

    """).fetchdf()

    print(result.to_string(index=False))

    result.to_csv(
        REPORT_DIR / "numeric_summary.csv",
        index=False
    )

    return result


# ------------------------------------------
# 8. TIME SERIES GAP ANALYSIS
# ------------------------------------------

def profile_time_gaps(conn):

    print("\n5. TIME SERIES GAP ANALYSIS")

    result = conn.execute("""
        WITH ordered_timestamps AS (

            SELECT DISTINCT reading_timestamp

            FROM staging_meter_readings

            WHERE reading_timestamp IS NOT NULL

        ),

        timestamp_differences AS (

            SELECT

                reading_timestamp,

                LAG(reading_timestamp) OVER (
                    ORDER BY reading_timestamp
                ) AS previous_timestamp

            FROM ordered_timestamps

        ),

        gaps AS (

            SELECT

                date_diff(
                    'minute',
                    previous_timestamp,
                    reading_timestamp
                ) AS gap_minutes

            FROM timestamp_differences

            WHERE previous_timestamp IS NOT NULL

        )

        SELECT

            COUNT(*) FILTER (
                WHERE gap_minutes > 1
            ) AS gap_events,

            COALESCE(
                SUM(gap_minutes - 1) FILTER (
                    WHERE gap_minutes > 1
                ),
                0
            ) AS missing_minutes

        FROM gaps

    """).fetchdf()

    print(result.to_string(index=False))

    result.to_csv(
        REPORT_DIR / "time_gap_summary.csv",
        index=False
    )

    return result


# ------------------------------------------
# 9. DATA TYPE INFORMATION
# ------------------------------------------

def profile_data_types(conn):

    print("\n6. COLUMN DATA TYPES")

    result = conn.execute("""
        DESCRIBE staging_meter_readings
    """).fetchdf()

    print(result.to_string(index=False))

    result.to_csv(
        REPORT_DIR / "column_data_types.csv",
        index=False
    )

    return result


# ------------------------------------------
# 10. MAIN PROFILING FUNCTION
# ------------------------------------------

def run_profiling():

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    conn = get_connection()

    try:

        print("\n================================")
        print("SMART-METER DATA PROFILING")
        print("================================")

        profile_basic_information(conn)

        profile_missing_values(conn)

        profile_duplicates(conn)

        profile_numeric_statistics(conn)

        profile_time_gaps(conn)

        profile_data_types(conn)

        print("\n================================")
        print("PROFILING COMPLETED SUCCESSFULLY")
        print(f"Reports saved in: {REPORT_DIR}")
        print("================================")

    finally:

        conn.close()


# ------------------------------------------
# 11. EXECUTE PROFILING
# ------------------------------------------

if __name__ == "__main__":

    run_profiling()
