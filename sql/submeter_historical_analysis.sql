
SELECT
    DATE_TRUNC('month', reading_timestamp) AS month,

    COUNT(*) AS total_readings,

    ROUND(
        100.0 * COUNT(*) FILTER (
            WHERE sub_metering_1 = 0
        ) / NULLIF(COUNT(sub_metering_1), 0),
        2
    ) AS kitchen_zero_percentage,

    ROUND(
        100.0 * COUNT(*) FILTER (
            WHERE sub_metering_2 = 0
        ) / NULLIF(COUNT(sub_metering_2), 0),
        2
    ) AS laundry_zero_percentage,

    ROUND(
        100.0 * COUNT(*) FILTER (
            WHERE sub_metering_3 = 0
        ) / NULLIF(COUNT(sub_metering_3), 0),
        2
    ) AS climate_zero_percentage,

    ROUND(AVG(sub_metering_1), 3)
        AS avg_kitchen,

    ROUND(AVG(sub_metering_2), 3)
        AS avg_laundry,

    ROUND(AVG(sub_metering_3), 3)
        AS avg_climate

FROM meter_readings_enriched

GROUP BY DATE_TRUNC('month', reading_timestamp)

ORDER BY month;
