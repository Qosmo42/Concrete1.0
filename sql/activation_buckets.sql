-- The same elapsed time, bucketed, so the shape is visible next to the percentiles.
WITH elapsed AS (
    SELECT signup.user_id,
           (julianday(first_report.at) - julianday(signup.at)) * 24.0 AS hours
    FROM (SELECT user_id, MIN(ts) AS at FROM events WHERE event = 'signed_up' GROUP BY user_id) AS signup
    JOIN (SELECT user_id, MIN(ts) AS at FROM events WHERE event = 'report_run' GROUP BY user_id) AS first_report
      ON first_report.user_id = signup.user_id
)
SELECT CASE
           WHEN hours < 1    THEN '1. under 1 hour'
           WHEN hours < 24   THEN '2. same day'
           WHEN hours < 72   THEN '3. 1 to 3 days'
           WHEN hours < 168  THEN '4. 3 to 7 days'
           ELSE                   '5. over a week'
       END      AS bucket,
       COUNT(*) AS users
FROM elapsed
GROUP BY bucket
ORDER BY bucket;
