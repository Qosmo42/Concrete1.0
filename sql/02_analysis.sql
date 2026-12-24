-- Business question: how do casual riders and annual members use the bikes differently?
-- Table: trips (ride_id, rideable_type, member_casual, started_at, ended_at,
--   start_station_name, end_station_name, ride_minutes, ride_month, weekday_no, start_hour)

-- Q1. What share of rides does each rider type make?
SELECT
    member_casual,
    COUNT(*) AS rides,
    ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct_of_rides
FROM trips
GROUP BY member_casual;

-- Q2. What is the average ride length for each rider type?
SELECT
    member_casual,
    ROUND(AVG(ride_minutes), 1) AS avg_minutes
FROM trips
GROUP BY member_casual;
-- Q3. How many rides does each rider type take on each weekday?
SELECT
    member_casual,
    weekday_no,
    COUNT(*) AS rides
FROM trips
GROUP BY member_casual, weekday_no
ORDER BY member_casual, weekday_no;
-- Q4. How do rides change by month for each rider type?
SELECT
    member_casual,
    ride_month,
    COUNT(*) AS rides
FROM trips
GROUP BY member_casual, ride_month
ORDER BY member_casual, ride_month;
-- Q5. Which hours are busiest for each rider type? Compare weekdays with weekends.
SELECT
    member_casual,
    CASE WHEN weekday_no IN (0, 6) THEN 'weekend' ELSE 'weekday' END AS day_type,
    start_hour,
    COUNT(*) AS rides
FROM trips
GROUP BY member_casual, day_type, start_hour
ORDER BY member_casual, day_type, start_hour;
-- Q6. Which bike type does each rider type prefer? Show percentages.
SELECT
    member_casual,
    rideable_type,
    COUNT(*) AS rides,
    ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY member_casual), 1) AS pct_of_group
FROM trips
GROUP BY member_casual, rideable_type
ORDER BY member_casual, rides DESC;
-- Q7. What are the top 10 start stations for casual riders? Leave out missing names.
SELECT
    start_station_name,
    COUNT(*) AS casual_rides
FROM trips
WHERE member_casual = 'casual'
  AND start_station_name IS NOT NULL
GROUP BY start_station_name
ORDER BY casual_rides DESC
LIMIT 10;
-- Q8. Rank the top 5 start stations within each rider type.
WITH station_counts AS (
    SELECT
        member_casual,
        start_station_name,
        COUNT(*) AS rides
    FROM trips
    WHERE start_station_name IS NOT NULL
    GROUP BY member_casual, start_station_name
),
ranked AS (
    SELECT
        *,
        ROW_NUMBER() OVER (PARTITION BY member_casual ORDER BY rides DESC) AS station_rank
    FROM station_counts
)
SELECT member_casual, station_rank, start_station_name, rides
FROM ranked
WHERE station_rank <= 5
ORDER BY member_casual, station_rank;
-- Q9. What is the month-over-month change in casual rides?
WITH monthly AS (
    SELECT ride_month, COUNT(*) AS rides
    FROM trips
    WHERE member_casual = 'casual'
    GROUP BY ride_month
)
SELECT
    ride_month,
    rides,
    LAG(rides) OVER (ORDER BY ride_month) AS previous_month,
    ROUND(100.0 * (rides - LAG(rides) OVER (ORDER BY ride_month))
        / LAG(rides) OVER (ORDER BY ride_month), 1) AS pct_change
FROM monthly
ORDER BY ride_month;
-- Q10. Which stations have the highest share of casual riders,
--     among stations with at least 1,000 rides? These are places to advertise membership.
SELECT
    start_station_name,
    COUNT(*) AS total_rides,
    SUM(CASE WHEN member_casual = 'casual' THEN 1 ELSE 0 END) AS casual_rides,
    ROUND(100.0 * SUM(CASE WHEN member_casual = 'casual' THEN 1 ELSE 0 END) / COUNT(*), 1) AS casual_pct
FROM trips
WHERE start_station_name IS NOT NULL
GROUP BY start_station_name
HAVING COUNT(*) >= 1000
ORDER BY casual_pct DESC
LIMIT 10;