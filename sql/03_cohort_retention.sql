-- % of each signup month still learning in weeks 1, 4, 8 and 12 (all cohorts have 12 full weeks)
WITH activity AS (
  SELECT DISTINCT u.user_id, strftime('%Y-%m', u.signup_date) AS cohort,
         CAST((julianday(e.event_date) - julianday(u.signup_date)) / 7 AS INT) AS week_no
  FROM users u JOIN events e USING(user_id)),
size AS (SELECT strftime('%Y-%m', signup_date) AS cohort, COUNT(*) AS n FROM users GROUP BY 1)
SELECT cohort, n AS users,
       ROUND(100.0 * SUM(week_no = 1) / n, 1) AS w1,
       ROUND(100.0 * SUM(week_no = 4) / n, 1) AS w4,
       ROUND(100.0 * SUM(week_no = 8) / n, 1) AS w8,
       ROUND(100.0 * SUM(week_no = 12) / n, 1) AS w12
FROM activity JOIN size USING(cohort) GROUP BY cohort, n ORDER BY cohort;
