
SELECT
    DATE_TRUNC('month', reading_timestamp) AS month,

    ROUND(SUM(active_energy_wh) / 1000.0, 2)
        AS total_energy_kwh,

    ROUND(SUM(sub_metering_1) / 1000.0, 2)
        AS kitchen_energy_kwh,

    ROUND(SUM(sub_metering_2) / 1000.0, 2)
        AS laundry_energy_kwh,

    ROUND(SUM(sub_metering_3) / 1000.0, 2)
        AS water_heating_ac_energy_kwh,

    ROUND(
        SUM(
            active_energy_wh
            - total_sub_metering_wh
        ) / 1000.0,
        2
    ) AS other_energy_kwh,

    ROUND(
        100.0 * SUM(sub_metering_1)
        / NULLIF(SUM(active_energy_wh), 0),
        2
    ) AS kitchen_contribution_pct,

    ROUND(
        100.0 * SUM(sub_metering_2)
        / NULLIF(SUM(active_energy_wh), 0),
        2
    ) AS laundry_contribution_pct,

    ROUND(
        100.0 * SUM(sub_metering_3)
        / NULLIF(SUM(active_energy_wh), 0),
        2
    ) AS water_heating_ac_contribution_pct,

    ROUND(
        100.0 * SUM(
            active_energy_wh - total_sub_metering_wh
        ) / NULLIF(SUM(active_energy_wh), 0),
        2
    ) AS other_contribution_pct

FROM clean_meter_readings

GROUP BY DATE_TRUNC('month', reading_timestamp)

ORDER BY month;
