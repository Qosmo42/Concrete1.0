
-- ==========================================
-- SMART METER DATA TRANSFORMATIONS
-- ==========================================

-- STEP 1: ENRICH THE STAGING DATA

CREATE OR REPLACE TABLE meter_readings_enriched AS

WITH calculated_readings AS (

    SELECT

        source_row_number,
        reading_timestamp,

        global_active_power,
        global_reactive_power,
        voltage,
        global_intensity,

        sub_metering_1,
        sub_metering_2,
        sub_metering_3,

        -- Convert average kW into Wh for one minute
        global_active_power * (1000.0 / 60.0)
            AS active_energy_wh,

        -- Calculate combined sub-metering energy
        CASE
            WHEN sub_metering_1 IS NOT NULL
             AND sub_metering_2 IS NOT NULL
             AND sub_metering_3 IS NOT NULL

            THEN
                sub_metering_1
                + sub_metering_2
                + sub_metering_3

            ELSE NULL
        END AS total_sub_metering_wh

    FROM staging_meter_readings

),

quality_flags AS (

    SELECT *,

        -- Check whether all measurements are present
        CASE
            WHEN reading_timestamp IS NOT NULL
             AND global_active_power IS NOT NULL
             AND global_reactive_power IS NOT NULL
             AND voltage IS NOT NULL
             AND global_intensity IS NOT NULL
             AND sub_metering_1 IS NOT NULL
             AND sub_metering_2 IS NOT NULL
             AND sub_metering_3 IS NOT NULL

            THEN TRUE
            ELSE FALSE
        END AS is_complete,

        -- Check individual measurement validity
        CASE
            WHEN global_active_power IS NOT NULL
             AND global_reactive_power IS NOT NULL
             AND voltage IS NOT NULL
             AND global_intensity IS NOT NULL
             AND sub_metering_1 IS NOT NULL
             AND sub_metering_2 IS NOT NULL
             AND sub_metering_3 IS NOT NULL

            THEN
                global_active_power >= 0
                AND global_reactive_power >= 0
                AND voltage BETWEEN 180 AND 260
                AND global_intensity >= 0
                AND sub_metering_1 >= 0
                AND sub_metering_2 >= 0
                AND sub_metering_3 >= 0

            ELSE NULL
        END AS is_valid,

        -- Check consistency between energy measurements
        CASE
            WHEN global_active_power IS NOT NULL
             AND sub_metering_1 IS NOT NULL
             AND sub_metering_2 IS NOT NULL
             AND sub_metering_3 IS NOT NULL

            THEN
                (
                    sub_metering_1
                    + sub_metering_2
                    + sub_metering_3
                ) <= (
                    global_active_power * (1000.0 / 60.0)
                    + 0.01
                )

            ELSE NULL
        END AS is_consistent

    FROM calculated_readings

)

SELECT *,

    CASE

        WHEN NOT is_complete
            THEN 'INCOMPLETE'

        WHEN NOT is_valid
            THEN 'INVALID'

        WHEN NOT is_consistent
            THEN 'INCONSISTENT'

        ELSE 'CLEAN'

    END AS data_quality_status

FROM quality_flags;


-- STEP 2: CREATE CLEAN ANALYTICAL TABLE

CREATE OR REPLACE TABLE clean_meter_readings AS

SELECT *

FROM meter_readings_enriched

WHERE data_quality_status = 'CLEAN';


-- STEP 3: CREATE QUALITY EXCEPTIONS TABLE

CREATE OR REPLACE TABLE quality_exceptions AS

SELECT *

FROM meter_readings_enriched

WHERE data_quality_status != 'CLEAN';
