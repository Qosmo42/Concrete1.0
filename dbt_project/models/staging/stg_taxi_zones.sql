-- Staging: the zone lookup with clean column names.

select
    LocationID::integer as zone_id,
    Borough             as borough,
    Zone                as zone_name,
    service_zone
from {{ source('raw', 'taxi_zones') }}
