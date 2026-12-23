
SELECT
    EXTRACT(HOUR FROM reading_timestamp) AS hour_of_day,

    COUNT(*) AS total_readings,

    ROUND(
        AVG(global_active_power),
        3
    ) AS average_active_power_kw,

    ROUND(
        SUM(active_energy_wh) / 1000.0,
        2
    ) AS total_energy_kwh,

    ROUND(
        MAX(global_active_power),
        3
    ) AS maximum_active_power_kw

FROM clean_meter_readings

GROUP BY EXTRACT(HOUR FROM reading_timestamp)

ORDER BY hour_of_day;