-- Did the onboarding nudge lift activation? Two-proportion z-score (|z| > 1.96 = significant at 5%)
WITH act AS (
  SELECT u.user_id, u.variant,
         SUM(e.event_name = 'lesson_complete' AND julianday(e.event_date) - julianday(u.signup_date) < 7) >= 3 AS activated
  FROM users u JOIN events e USING(user_id) GROUP BY u.user_id, u.variant),
s AS (SELECT variant, COUNT(*) AS n, SUM(activated) AS x FROM act GROUP BY variant)
SELECT c.n AS control_users, t.n AS nudge_users,
       ROUND(100.0*c.x/c.n, 2) AS control_pct, ROUND(100.0*t.x/t.n, 2) AS nudge_pct,
       ROUND((1.0*t.x/t.n - 1.0*c.x/c.n) /
             sqrt((1.0*(c.x+t.x)/(c.n+t.n)) * (1 - 1.0*(c.x+t.x)/(c.n+t.n)) * (1.0/c.n + 1.0/t.n)), 2) AS z_score
FROM s c JOIN s t ON c.variant = 'control' AND t.variant = 'nudge';
