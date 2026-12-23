
import duckdb
from pathlib import Path

# 1. Define project paths
PROJECT_ROOT = Path(__file__).resolve().parents[1]

DATABASE_FILE = (
    PROJECT_ROOT / "data" / "staging" / "smart_meter.duckdb"
)

SQL_FILE = (
    PROJECT_ROOT / "sql" / "anomaly_analysis.sql"
)

REPORT_DIR = PROJECT_ROOT / "reports"

OUTPUT_FILE = REPORT_DIR / "anomaly_analysis.csv"


def run_anomaly_analysis():

    print("\nSTARTING ANOMALY ANALYSIS")

    # 2. Check whether required files exist
    if not DATABASE_FILE.exists():
        raise FileNotFoundError("DuckDB database not found")

    if not SQL_FILE.exists():
        raise FileNotFoundError("anomaly_analysis.sql not found")

    # 3. Read the SQL query
    with open(SQL_FILE, "r", encoding="utf-8") as file:
        sql_query = file.read()

    # 4. Connect to DuckDB
    conn = duckdb.connect(
        str(DATABASE_FILE),
        read_only=True
    )

    try:

        # 5. Execute the anomaly analysis query
        result = conn.execute(sql_query).fetchdf()

        print("\nANOMALY ANALYSIS RESULTS")

        print(result.to_string(index=False))

        # 6. Save results for Power BI
        REPORT_DIR.mkdir(
            parents=True,
            exist_ok=True
        )

        result.to_csv(
            OUTPUT_FILE,
            index=False
        )

        print("\nAnomaly analysis report saved successfully!")
        print(f"Output location: {OUTPUT_FILE}")

    finally:
        conn.close()


if __name__ == "__main__":

    run_anomaly_analysis()
