
SELECT
    source_row_number,
    reading_timestamp,

    global_active_power,

    ROUND(active_energy_wh, 4)
        AS active_energy_wh,

    sub_metering_1,
    sub_metering_2,
    sub_metering_3,

    ROUND(total_sub_metering_wh, 4)
        AS total_sub_metering_wh,

    ROUND(
        total_sub_metering_wh - active_energy_wh,
        4
    ) AS energy_difference_wh

FROM meter_readings_enriched

WHERE reading_timestamp >= TIMESTAMP '2008-08-01'
  AND reading_timestamp < TIMESTAMP '2008-09-01'
  AND data_quality_status = 'INCONSISTENT'

ORDER BY energy_difference_wh DESC

LIMIT 30;
