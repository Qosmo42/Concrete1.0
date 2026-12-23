
import duckdb

# Connect to the existing database
conn = duckdb.connect(
    "data/staging/smart_meter.duckdb",
    read_only=True
)

# Check total records
print("Total records:")

print(
    conn.execute("""
        SELECT COUNT(*)
        FROM staging_meter_readings
    """).fetchone()
)

# Display five records
print("\nFirst five records:")

print(
    conn.execute("""
        SELECT *
        FROM staging_meter_readings
        LIMIT 5
    """).fetchdf()
)

# Check missing values
print("\nMissing values by column:")

print(
    conn.execute("""
        SELECT
            COUNT(*) FILTER (
                WHERE voltage IS NULL
            ) AS missing_voltage,

            COUNT(*) FILTER (
                WHERE global_active_power IS NULL
            ) AS missing_active_power,

            COUNT(*) FILTER (
                WHERE global_reactive_power IS NULL
            ) AS missing_reactive_power

        FROM staging_meter_readings
    """).fetchdf()
)

conn.close()
