-- Staging: rename columns, cast types, drop obviously broken rows.
-- One row per valid trip. No business logic here.

with source as (

    select * from {{ source('raw', 'green_trips') }}

),

renamed as (

    select
        source_month || '-' || file_row_number              as trip_id,
        source_month,
        VendorID                                            as vendor_id,
        lpep_pickup_datetime                                as pickup_at,
        lpep_dropoff_datetime                               as dropoff_at,
        PULocationID                                        as pickup_zone_id,
        DOLocationID                                        as dropoff_zone_id,
        coalesce(payment_type, 5)::integer                  as payment_type_id,  -- null = unknown
        passenger_count::integer                            as passenger_count,
        trip_distance                                       as trip_distance_miles,
        fare_amount,
        tip_amount,
        tolls_amount,
        total_amount
    from source

)

select *
from renamed
-- keep only trips that started inside the month of the file they came from
where strftime(pickup_at, '%Y-%m') = source_month
  and dropoff_at >= pickup_at
  and dropoff_at < pickup_at + interval 1 day
  and trip_distance_miles between 0 and 500
  and total_amount >= 0
  and tip_amount >= 0
