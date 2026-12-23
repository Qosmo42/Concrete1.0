
import duckdb
from pathlib import Path

# Project paths
PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT / "data" / "staging" / "smart_meter.duckdb"
)

SQL_FILE = Path("sql/august_consistency_investigation.sql")

OUTPUT_FILE = Path("reports/august_consistency_investigation.csv")
REPORT_DIR = PROJECT_ROOT / "reports"


def run_analytics():

    print("\nSTARTING ENERGY ANALYTICS")

    # Check SQL file
    if not SQL_FILE.exists():
        raise FileNotFoundError("analytics.sql not found")

    # Read SQL query
    with open(SQL_FILE, "r", encoding="utf-8") as file:
        sql_query = file.read()

    # Connect to DuckDB
    conn = duckdb.connect(
        str(DATABASE_FILE),
        read_only=True
    )

    try:

        # Execute the SQL query
        result = conn.execute(sql_query).fetchdf()

        print("\nMONTHLY CONSUMPTION RESULTS")

        print(result.to_string(index=False))

        # Export results for Power BI
        REPORT_DIR.mkdir(
            parents=True,
            exist_ok=True
        )

        result.to_csv(
            REPORT_DIR / "monthly_consumption.csv",
            index=False
        )

        print("\nReport saved successfully!")

    finally:
        conn.close()


if __name__ == "__main__":

    run_analytics()
