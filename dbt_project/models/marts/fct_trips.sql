-- Fact: one row per trip. Incremental: a new run only inserts trips that are
-- newer than the newest trip already in the table (e.g. next month's file).

{{
    config(
        materialized='incremental',
        unique_key='trip_id',
        incremental_strategy='delete+insert'
    )
}}

select
    trip_id,
    pickup_date,
    pickup_at,
    dropoff_at,
    pickup_hour,
    pickup_zone_id,
    dropoff_zone_id,
    payment_type_id,
    passenger_count,
    trip_distance_miles,
    duration_minutes,
    fare_amount,
    tip_amount,
    tip_ratio,
    total_amount
from {{ ref('int_trips_enriched') }}

{% if is_incremental() %}
where pickup_at > (select max(pickup_at) from {{ this }})
{% endif %}
