import duckdb
from pathlib import Path
PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT / "data" / "staging" / "smart_meter.duckdb"
)

SQL_FILE = (
    PROJECT_ROOT / "sql" / "transformations.sql"
)
def run_transformations():

    print("\nSTARTING DATA TRANSFORMATIONS")

    # Check whether SQL file exists
    if not SQL_FILE.exists():
        raise FileNotFoundError(
            "transformations.sql file not found"
        )

    # Read SQL commands
    with open(SQL_FILE, "r", encoding="utf-8") as file:
        sql_queries = file.read()

    # Connect to DuckDB
    conn = duckdb.connect(str(DATABASE_FILE))

    try:
        # Execute SQL transformations
        conn.execute(sql_queries)

        print("\nTRANSFORMATIONS COMPLETED SUCCESSFULLY")

    finally:
        conn.close()


def check_transformation_results():
    conn = duckdb.connect(str(DATABASE_FILE), read_only=True)

    try:

        print("\nRECORDS BY QUALITY STATUS")

        results = conn.execute("""
            SELECT
                data_quality_status,
                COUNT(*) AS total_records

            FROM meter_readings_enriched

            GROUP BY data_quality_status

            ORDER BY data_quality_status
        """).fetchdf()

        print(results.to_string(index=False))

        print("\nCLEAN TABLE COUNT:")

        clean_count = conn.execute("""
            SELECT COUNT(*)
            FROM clean_meter_readings
        """).fetchone()[0]

        print(clean_count)

        print("\nEXCEPTION TABLE COUNT:")

        exception_count = conn.execute("""
            SELECT COUNT(*)
            FROM quality_exceptions
        """).fetchone()[0]

        print(exception_count)

        print("\nTOTAL RECORDS ACCOUNTED FOR:")
        print(clean_count + exception_count)

    finally:
        conn.close()
if __name__ == "__main__":

    run_transformations()

    check_transformation_results()