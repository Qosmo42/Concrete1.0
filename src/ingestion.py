
# ==========================================
# SMART-METER DATA QUALITY PROJECT
# MODULE: DATA INGESTION
# ==========================================

import pandas as pd
import duckdb

from pathlib import Path


# ------------------------------------------
# 1. DEFINE PROJECT PATHS
# ------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[1]

RAW_FILE = (
    PROJECT_ROOT
    / "data"
    / "raw"
    / "household_power_consumption.txt"
)

DATABASE_FILE = (
    PROJECT_ROOT
    / "data"
    / "staging"
    / "smart_meter.duckdb"
)


# ------------------------------------------
# 2. DEFINE CONFIGURATION
# ------------------------------------------

CHUNK_SIZE = 100_000

NUMERIC_COLUMNS = [
    "Global_active_power",
    "Global_reactive_power",
    "Voltage",
    "Global_intensity",
    "Sub_metering_1",
    "Sub_metering_2",
    "Sub_metering_3"
]


# ------------------------------------------
# 3. MAIN INGESTION FUNCTION
# ------------------------------------------

def ingest_data():

    print("Starting Smart-Meter Data Ingestion...")

    # Check whether source file exists
    if not RAW_FILE.exists():
        raise FileNotFoundError(
            f"Dataset not found: {RAW_FILE}"
        )

    # Create database directory if it does not exist
    DATABASE_FILE.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    # Connect to DuckDB
    conn = duckdb.connect(str(DATABASE_FILE))

    try:

        # ----------------------------------
        # 4. CREATE STAGING TABLE
        # ----------------------------------

        conn.execute("""
            CREATE OR REPLACE TABLE staging_meter_readings (

                source_row_number BIGINT,

                reading_timestamp TIMESTAMP,

                global_active_power DOUBLE,

                global_reactive_power DOUBLE,

                voltage DOUBLE,

                global_intensity DOUBLE,

                sub_metering_1 DOUBLE,

                sub_metering_2 DOUBLE,

                sub_metering_3 DOUBLE

            )
        """)

        total_rows = 0

        # ----------------------------------
        # 5. READ DATA IN CHUNKS
        # ----------------------------------

        for chunk in pd.read_csv(

            RAW_FILE,

            sep=";",

            na_values=["?"],

            chunksize=CHUNK_SIZE,

            low_memory=False

        ):

            # Create a combined timestamp
            chunk["reading_timestamp"] = pd.to_datetime(

                chunk["Date"] + " " + chunk["Time"],

                format="%d/%m/%Y %H:%M:%S",

                errors="coerce"

            )

            # Convert measurement columns to numeric
            for column in NUMERIC_COLUMNS:

                chunk[column] = pd.to_numeric(

                    chunk[column],

                    errors="coerce"

                )

            # Preserve original row numbers
            start_row = total_rows + 1

            chunk["source_row_number"] = range(

                start_row,

                start_row + len(chunk)

            )

            # Rename columns for database consistency
            chunk = chunk.rename(columns={

                "Global_active_power": "global_active_power",

                "Global_reactive_power": "global_reactive_power",

                "Voltage": "voltage",

                "Global_intensity": "global_intensity",

                "Sub_metering_1": "sub_metering_1",

                "Sub_metering_2": "sub_metering_2",

                "Sub_metering_3": "sub_metering_3"

            })

            # Select columns in the correct order
            chunk = chunk[[

                "source_row_number",

                "reading_timestamp",

                "global_active_power",

                "global_reactive_power",

                "voltage",

                "global_intensity",

                "sub_metering_1",

                "sub_metering_2",

                "sub_metering_3"

            ]]

            # Register Pandas DataFrame with DuckDB
            conn.register("current_chunk", chunk)

            # Insert current batch into staging table
            conn.execute("""

                INSERT INTO staging_meter_readings

                SELECT *

                FROM current_chunk

            """)

            # Unregister temporary DataFrame
            conn.unregister("current_chunk")

            # Update processed row count
            total_rows += len(chunk)

            print(f"Processed {total_rows:,} records")

        # ----------------------------------
        # 6. VERIFY INGESTION
        # ----------------------------------

        result = conn.execute("""

            SELECT

                COUNT(*) AS total_records,

                COUNT(*) FILTER (

                    WHERE reading_timestamp IS NULL

                ) AS invalid_timestamps,

                COUNT(*) FILTER (

                    WHERE global_active_power IS NULL

                ) AS missing_power_values

            FROM staging_meter_readings

        """).fetchdf()

        print("\nINGESTION COMPLETED SUCCESSFULLY")

        print(result.to_string(index=False))

    finally:

        # Always close the database connection
        conn.close()


# ------------------------------------------
# 7. EXECUTE FUNCTION
# ------------------------------------------

if __name__ == "__main__":

    ingest_data()
