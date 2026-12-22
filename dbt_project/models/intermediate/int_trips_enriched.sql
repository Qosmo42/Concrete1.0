-- Intermediate: add derived measures we need in several marts.

with trips as (

    select * from {{ ref('stg_green_trips') }}

)

select
    *,
    cast(pickup_at as date)                                    as pickup_date,
    extract(hour from pickup_at)::integer                      as pickup_hour,
    date_diff('second', pickup_at, dropoff_at) / 60.0          as duration_minutes,
    -- tip as a share of the fare; null when there was no fare to tip on
    case when fare_amount > 0 then tip_amount / fare_amount end as tip_ratio
from trips
