-- Build the clean trips table from trips_raw.
-- Rules:
--   1. Keep one row per ride_id.
--   2. Drop rides with a missing or unreadable start or end time.
--   3. Drop rides under 1 minute (false starts) or over 24 hours (likely lost or not docked).
--   4. Keep only rides that started from December 2025 to November 2026.
-- Rides with no station name are kept: the times and rider type are still valid.

DROP TABLE IF EXISTS trips;

CREATE TABLE trips AS
WITH ranked AS (
    SELECT
        *,
        ROW_NUMBER() OVER (PARTITION BY ride_id ORDER BY started_at) AS copy_no
    FROM trips_raw
),
timed AS (
    SELECT
        ride_id,
        rideable_type,
        member_casual,
        started_at,
        ended_at,
        start_station_name,
        end_station_name,
        ROUND((julianday(ended_at) - julianday(started_at)) * 24 * 60, 2) AS ride_minutes
    FROM ranked
    WHERE copy_no = 1
)
SELECT
    *,
    strftime('%Y-%m', started_at)               AS ride_month,
    CAST(strftime('%w', started_at) AS INTEGER) AS weekday_no,  -- 0 = Sunday
    CAST(strftime('%H', started_at) AS INTEGER) AS start_hour
FROM timed
WHERE ride_minutes BETWEEN 1 AND 1440
  AND started_at >= '2025-12-01'
  AND started_at <  '2026-12-01';

CREATE INDEX idx_trips_rider_month ON trips (member_casual, ride_month);

-- Check: how many rows were removed?
SELECT
    (SELECT COUNT(*) FROM trips_raw) AS raw_rows,
    (SELECT COUNT(*) FROM trips)     AS clean_rows,
    (SELECT COUNT(*) FROM trips_raw) - (SELECT COUNT(*) FROM trips) AS removed_rows;

-- Check: rider types should be only 'casual' and 'member'.
SELECT member_casual, COUNT(*) AS rides
FROM trips
GROUP BY member_casual;
