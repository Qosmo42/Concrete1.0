-- Weekly retention matrix: for each signup-week cohort, the share of users who
-- did anything in week N after signing up. Week 0 is the signup week itself.
WITH signup AS (
    SELECT user_id,
           MIN(ts)      AS signed_up_at,
           MIN(channel) AS channel
    FROM events
    WHERE event = 'signed_up'
    GROUP BY user_id
),
cohort AS (
    SELECT user_id,
           channel,
           CAST((julianday(date(signed_up_at)) - julianday(:start_date)) / 7 AS INTEGER) AS cohort_week
    FROM signup
),
activity AS (
    SELECT user_id,
           CAST((julianday(date(ts)) - julianday(:start_date)) / 7 AS INTEGER) AS event_week
    FROM events
),
retained AS (
    SELECT cohort.cohort_week,
           activity.event_week - cohort.cohort_week AS week_number,
           COUNT(DISTINCT cohort.user_id)           AS users
    FROM cohort
    JOIN activity ON activity.user_id = cohort.user_id
    WHERE activity.event_week >= cohort.cohort_week
    GROUP BY cohort.cohort_week, week_number
),
sizes AS (
    SELECT cohort_week, COUNT(*) AS cohort_size FROM cohort GROUP BY cohort_week
)
SELECT retained.cohort_week,
       sizes.cohort_size,
       retained.week_number,
       retained.users,
       ROUND(100.0 * retained.users / sizes.cohort_size, 1) AS pct
FROM retained
JOIN sizes USING (cohort_week)
ORDER BY retained.cohort_week, retained.week_number;
