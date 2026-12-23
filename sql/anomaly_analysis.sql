
SELECT
    CAST(reading_timestamp AS DATE) AS reading_date,

    ROUND(SUM(active_energy_wh) / 1000.0, 2)
        AS active_energy_kwh,

    ROUND(SUM(sub_metering_1) / 1000.0, 2)
        AS kitchen_energy_kwh,

    ROUND(SUM(sub_metering_2) / 1000.0, 2)
        AS laundry_energy_kwh,

    ROUND(SUM(sub_metering_3) / 1000.0, 2)
        AS climate_energy_kwh,

    ROUND(AVG(global_active_power), 3)
        AS average_active_power_kw,

    ROUND(AVG(voltage), 2)
        AS average_voltage,

    ROUND(AVG(global_intensity), 2)
        AS average_intensity,

    COUNT(*) FILTER (
        WHERE data_quality_status = 'INCONSISTENT'
    ) AS inconsistent_records

FROM meter_readings_enriched

WHERE reading_timestamp >= TIMESTAMP '2008-08-01'
  AND reading_timestamp < TIMESTAMP '2008-09-01'

GROUP BY CAST(reading_timestamp AS DATE)

ORDER BY reading_date;
