
-- ==========================================
-- MONTHLY ELECTRICITY CONSUMPTION
-- ==========================================

SELECT
    DATE_TRUNC('month', reading_timestamp) AS consumption_month,

    COUNT(*) AS total_readings,

    ROUND(
        SUM(active_energy_wh) / 1000.0,
        2
    ) AS monthly_consumption_kwh,

    ROUND(
        AVG(global_active_power),
        2
    ) AS average_active_power_kw

FROM clean_meter_readings

GROUP BY
    DATE_TRUNC('month', reading_timestamp)

ORDER BY
    consumption_month;
