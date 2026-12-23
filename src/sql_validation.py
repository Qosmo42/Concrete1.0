
import duckdb
import pandas as pd
from pathlib import Path

# Project paths
PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT / "data" / "staging" / "smart_meter.duckdb"
)

REPORT_DIR = PROJECT_ROOT / "reports"


def run_sql_quality_checks():

    print("\nSTARTING SQL DATA QUALITY CHECKS")

    conn = duckdb.connect(
        str(DATABASE_FILE),
        read_only=True
    )

    try:

        # --------------------------------
        # 1. TOTAL RECORD COUNT
        # --------------------------------

        total_records = conn.execute("""
            SELECT COUNT(*)
            FROM staging_meter_readings
        """).fetchone()[0]


        # --------------------------------
        # 2. COMPLETENESS CHECK
        # --------------------------------

        completeness_query = """
            SELECT
                'reading_timestamp' AS column_name,
                COUNT(*) FILTER (
                    WHERE reading_timestamp IS NULL
                ) AS missing_count
            FROM staging_meter_readings

            UNION ALL

            SELECT
                'global_active_power',
                COUNT(*) FILTER (
                    WHERE global_active_power IS NULL
                )
            FROM staging_meter_readings

            UNION ALL

            SELECT
                'global_reactive_power',
                COUNT(*) FILTER (
                    WHERE global_reactive_power IS NULL
                )
            FROM staging_meter_readings

            UNION ALL

            SELECT
                'voltage',
                COUNT(*) FILTER (
                    WHERE voltage IS NULL
                )
            FROM staging_meter_readings

            UNION ALL

            SELECT
                'global_intensity',
                COUNT(*) FILTER (
                    WHERE global_intensity IS NULL
                )
            FROM staging_meter_readings

            UNION ALL

            SELECT
                'sub_metering_1',
                COUNT(*) FILTER (
                    WHERE sub_metering_1 IS NULL
                )
            FROM staging_meter_readings

            UNION ALL

            SELECT
                'sub_metering_2',
                COUNT(*) FILTER (
                    WHERE sub_metering_2 IS NULL
                )
            FROM staging_meter_readings

            UNION ALL

            SELECT
                'sub_metering_3',
                COUNT(*) FILTER (
                    WHERE sub_metering_3 IS NULL
                )
            FROM staging_meter_readings
        """

        completeness_df = conn.execute(
            completeness_query
        ).fetchdf()

        completeness_df["completeness_percentage"] = (
            (
                total_records - completeness_df["missing_count"]
            ) / total_records * 100
        ).round(2)

        # --------------------------------
        # 2B. MISSING VALUE PATTERN
        # --------------------------------

        missing_pattern_query = """
            SELECT

                COUNT(*) FILTER (
                    WHERE
                        global_active_power IS NULL
                        AND global_reactive_power IS NULL
                        AND voltage IS NULL
                        AND global_intensity IS NULL
                        AND sub_metering_1 IS NULL
                        AND sub_metering_2 IS NULL
                        AND sub_metering_3 IS NULL
                ) AS all_measurements_missing,

                COUNT(*) FILTER (
                    WHERE
                        global_active_power IS NULL
                        OR global_reactive_power IS NULL
                        OR voltage IS NULL
                        OR global_intensity IS NULL
                        OR sub_metering_1 IS NULL
                        OR sub_metering_2 IS NULL
                        OR sub_metering_3 IS NULL
                ) AS records_with_any_missing,

                COUNT(*) FILTER (
                    WHERE
                        global_active_power IS NOT NULL
                        AND global_reactive_power IS NOT NULL
                        AND voltage IS NOT NULL
                        AND global_intensity IS NOT NULL
                        AND sub_metering_1 IS NOT NULL
                        AND sub_metering_2 IS NOT NULL
                        AND sub_metering_3 IS NOT NULL
                ) AS records_with_complete_measurements

            FROM staging_meter_readings
        """

        missing_pattern_df = conn.execute(
            missing_pattern_query
        ).fetchdf()



        # --------------------------------
        # 3. UNIQUENESS CHECK
        # --------------------------------

        uniqueness_query = """
            WITH duplicate_timestamps AS (

                SELECT
                    reading_timestamp,
                    COUNT(*) AS record_count

                FROM staging_meter_readings

                WHERE reading_timestamp IS NOT NULL

                GROUP BY reading_timestamp

                HAVING COUNT(*) > 1
            )

            SELECT
                COUNT(*) AS duplicate_timestamp_groups,

                COALESCE(
                    SUM(record_count - 1), 0
                ) AS excess_duplicate_records,

                COALESCE(
                    SUM(record_count), 0
                ) AS records_in_duplicate_groups

            FROM duplicate_timestamps
        """

        uniqueness_df = conn.execute(
            uniqueness_query
        ).fetchdf()


        # --------------------------------
        # 4. TIMELINESS CHECK
        # --------------------------------

        timeliness_query = """

            WITH unique_timestamps AS (

                SELECT DISTINCT reading_timestamp

                FROM staging_meter_readings

                WHERE reading_timestamp IS NOT NULL
            ),

            timestamp_gaps AS (

                SELECT

                    reading_timestamp,

                    LAG(reading_timestamp) OVER (
                        ORDER BY reading_timestamp
                    ) AS previous_timestamp

                FROM unique_timestamps
            ),

            gap_summary AS (

                SELECT

                    COUNT(*) FILTER (
                        WHERE date_diff(
                            'minute',
                            previous_timestamp,
                            reading_timestamp
                        ) > 1
                    ) AS gap_events,

                    COALESCE(
                        SUM(
                            CASE
                                WHEN date_diff(
                                    'minute',
                                    previous_timestamp,
                                    reading_timestamp
                                ) > 1
                                THEN date_diff(
                                    'minute',
                                    previous_timestamp,
                                    reading_timestamp
                                ) - 1
                                ELSE 0
                            END
                        ), 0
                    ) AS missing_minutes

                FROM timestamp_gaps
            ),

            date_range AS (

                SELECT

                    MIN(reading_timestamp) AS first_timestamp,

                    MAX(reading_timestamp) AS last_timestamp,

                    COUNT(*) AS observed_timestamps

                FROM unique_timestamps
            )

            SELECT

                gap_summary.gap_events,

                gap_summary.missing_minutes,

                date_range.observed_timestamps,

                date_diff(
                    'minute',
                    date_range.first_timestamp,
                    date_range.last_timestamp
                ) + 1 AS expected_timestamps

            FROM gap_summary
            CROSS JOIN date_range
        """

        timeliness_df = conn.execute(
            timeliness_query
        ).fetchdf()

        expected = timeliness_df.loc[
            0, "expected_timestamps"
        ]

        observed = timeliness_df.loc[
            0, "observed_timestamps"
        ]

        timeliness_percentage = (
            observed / expected * 100
            if expected and expected > 0 else 0
        )


    finally:

        conn.close()


    # --------------------------------
    # 5. SAVE REPORTS
    # --------------------------------

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    completeness_df.to_csv(
        REPORT_DIR / "completeness_report.csv",
        index=False
    )

    uniqueness_df.to_csv(
        REPORT_DIR / "uniqueness_report.csv",
        index=False
    )

    timeliness_df.to_csv(
        REPORT_DIR / "timeliness_report.csv",
        index=False
    )
    missing_pattern_df.to_csv(
    REPORT_DIR / "missing_pattern_report.csv",
    index=False
)


    # --------------------------------
    # 6. DISPLAY RESULTS
    # --------------------------------

    print("\nCOMPLETENESS RESULTS")
    print(completeness_df.to_string(index=False))

    print("\nUNIQUENESS RESULTS")
    print(uniqueness_df.to_string(index=False))

    print("\nTIMELINESS RESULTS")
    print(timeliness_df.to_string(index=False))

    print(
        "\nTimeliness percentage:",
        round(timeliness_percentage, 2),
        "%"
    )
    print("\nMISSING VALUE PATTERN")
    print(missing_pattern_df.to_string(index=False))

    print("\nSQL QUALITY CHECKS COMPLETED")


    return {
        "completeness": completeness_df,
        "uniqueness": uniqueness_df,
        "timeliness": timeliness_df,
        "timeliness_percentage": timeliness_percentage
    }


if __name__ == "__main__":

    run_sql_quality_checks()
