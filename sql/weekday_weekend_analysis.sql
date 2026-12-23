
SELECT
    CASE
        WHEN DAYOFWEEK(reading_timestamp) IN (0, 6)
        THEN 'Weekend'
        ELSE 'Weekday'
    END AS day_type,

    EXTRACT(HOUR FROM reading_timestamp) AS hour_of_day,

    COUNT(*) AS total_readings,

    ROUND(
        AVG(global_active_power),
        3
    ) AS average_active_power_kw,

    ROUND(
        SUM(active_energy_wh) / 1000.0,
        2
    ) AS total_energy_kwh

FROM clean_meter_readings

GROUP BY
    day_type,
    EXTRACT(HOUR FROM reading_timestamp)

ORDER BY
    day_type,
    hour_of_day;
