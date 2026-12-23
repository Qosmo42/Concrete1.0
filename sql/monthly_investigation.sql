
-- ==========================================
-- JULY-SEPTEMBER 2008 INVESTIGATION
-- ==========================================

SELECT
    DATE_TRUNC('month', reading_timestamp) AS consumption_month,

    COUNT(*) AS total_records,

    COUNT(*) FILTER (
        WHERE is_complete = TRUE
    ) AS complete_records,

    COUNT(*) FILTER (
        WHERE data_quality_status = 'CLEAN'
    ) AS clean_records,

    COUNT(*) FILTER (
        WHERE data_quality_status = 'INCONSISTENT'
    ) AS inconsistent_records,

    ROUND(
        SUM(active_energy_wh) / 1000.0,
        2
    ) AS total_active_energy_kwh,

    ROUND(
        AVG(global_active_power),
        2
    ) AS average_active_power_kw

FROM meter_readings_enriched

WHERE reading_timestamp >= '2008-07-01'
  AND reading_timestamp < '2008-10-01'

GROUP BY
    DATE_TRUNC('month', reading_timestamp)

ORDER BY
    consumption_month;
