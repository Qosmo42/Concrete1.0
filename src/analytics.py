
import duckdb
from pathlib import Path

# Project paths
PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT / "data" / "staging" / "smart_meter.duckdb"
)

SQL_FILE = PROJECT_ROOT / "sql" / "analytics.sql"

REPORT_DIR = PROJECT_ROOT / "reports"

OUTPUT_FILE = REPORT_DIR / "monthly_consumption.csv"


def run_analytics():

    print("\nSTARTING MONTHLY ENERGY ANALYTICS")

    if not DATABASE_FILE.exists():
        raise FileNotFoundError("DuckDB database not found")

    if not SQL_FILE.exists():
        raise FileNotFoundError("analytics.sql not found")

    with open(SQL_FILE, "r", encoding="utf-8") as file:
        sql_query = file.read()

    conn = duckdb.connect(
        str(DATABASE_FILE),
        read_only=True
    )

    try:
        result = conn.execute(sql_query).fetchdf()

        print("\nMONTHLY CONSUMPTION RESULTS")
        print(result.to_string(index=False))

        REPORT_DIR.mkdir(parents=True, exist_ok=True)

        result.to_csv(OUTPUT_FILE, index=False)

        print("\nMonthly report saved successfully!")
        print(f"Output: {OUTPUT_FILE}")

    finally:
        conn.close()


if __name__ == "__main__":
    run_analytics()
