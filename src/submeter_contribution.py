
import duckdb
from pathlib import Path

# Project paths
PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT / "data" / "staging" / "smart_meter.duckdb"
)

SQL_FILE = PROJECT_ROOT / "sql" / "submeter_contribution.sql"

REPORT_DIR = PROJECT_ROOT / "reports"

OUTPUT_FILE = REPORT_DIR / "submeter_contribution.csv"


def run_submeter_contribution():

    print("\nSTARTING SUB-METER CONTRIBUTION ANALYSIS")

    # Check SQL file
    if not SQL_FILE.exists():
        raise FileNotFoundError(f"{SQL_FILE.name} not found at {SQL_FILE}")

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
        cursor = conn.execute(sql_query)

        if cursor is None:
            raise RuntimeError("SQL query did not return a result.")

        result = cursor.fetchdf()

        print("\nSUB-METER CONTRIBUTION RESULTS")

        print(result.to_string(index=False))

        # Export results for Power BI
        REPORT_DIR.mkdir(
            parents=True,
            exist_ok=True
        )

        result.to_csv(
            OUTPUT_FILE,
            index=False
        )

        print(f"\nReport saved successfully to {OUTPUT_FILE}!")

    finally:
        conn.close()


if __name__ == "__main__":

    run_submeter_contribution()
