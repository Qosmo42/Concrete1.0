
SELECT
    CAST(reading_timestamp AS DATE) AS reading_date,

    COUNT(*) AS clean_readings,

    ROUND(
        COUNT(*) * 100.0 / 1440,
        2
    ) AS data_coverage_percentage,

    ROUND(
        SUM(active_energy_wh) / 1000.0,
        2
    ) AS daily_consumption_kwh,

    ROUND(
        AVG(global_active_power),
        3
    ) AS average_active_power_kw,

    ROUND(
        MAX(global_active_power),
        3
    ) AS maximum_active_power_kw

FROM clean_meter_readings

GROUP BY CAST(reading_timestamp AS DATE)

ORDER BY reading_date;
