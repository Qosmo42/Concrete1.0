-- Hours from signup to the first report run, as percentiles. SQLite has no
-- percentile function, so the row at rank round(p * n) is picked directly.
WITH elapsed AS (
    SELECT signup.user_id,
           (julianday(first_report.at) - julianday(signup.at)) * 24.0 AS hours
    FROM (SELECT user_id, MIN(ts) AS at FROM events WHERE event = 'signed_up' GROUP BY user_id) AS signup
    JOIN (SELECT user_id, MIN(ts) AS at FROM events WHERE event = 'report_run' GROUP BY user_id) AS first_report
      ON first_report.user_id = signup.user_id
),
ranked AS (
    SELECT hours,
           ROW_NUMBER() OVER (ORDER BY hours) AS rank,
           COUNT(*)    OVER ()                AS total
    FROM elapsed
),
percentiles(label, p) AS (
    VALUES ('p50', 0.50), ('p75', 0.75), ('p90', 0.90)
)
SELECT percentiles.label,
       ROUND(ranked.hours, 1) AS hours
FROM percentiles
JOIN ranked ON ranked.rank = CAST(ROUND(percentiles.p * ranked.total) AS INTEGER)
ORDER BY percentiles.p;
