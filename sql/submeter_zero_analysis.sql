
SELECT
    CAST(reading_timestamp AS DATE) AS reading_date,

    COUNT(*) AS total_readings,

    COUNT(*) FILTER (
        WHERE sub_metering_1 = 0
    ) AS kitchen_zero_readings,

    COUNT(*) FILTER (
        WHERE sub_metering_2 = 0
    ) AS laundry_zero_readings,

    COUNT(*) FILTER (
        WHERE sub_metering_3 = 0
    ) AS climate_zero_readings,

    ROUND(AVG(sub_metering_1), 3)
        AS avg_kitchen_reading,

    ROUND(AVG(sub_metering_2), 3)
        AS avg_laundry_reading,

    ROUND(AVG(sub_metering_3), 3)
        AS avg_climate_reading,

    COUNT(*) FILTER (
        WHERE sub_metering_1 IS NULL
    ) AS kitchen_missing_readings,

    COUNT(*) FILTER (
        WHERE sub_metering_2 IS NULL
    ) AS laundry_missing_readings,

    COUNT(*) FILTER (
        WHERE sub_metering_3 IS NULL
    ) AS climate_missing_readings

FROM meter_readings_enriched

WHERE reading_timestamp >= TIMESTAMP '2008-08-01'
  AND reading_timestamp < TIMESTAMP '2008-09-01'

GROUP BY CAST(reading_timestamp AS DATE)

ORDER BY reading_date;
