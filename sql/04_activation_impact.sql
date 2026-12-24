-- Do activated users keep paying?
WITH act AS (
  SELECT u.user_id,
         SUM(e.event_name = 'lesson_complete' AND julianday(e.event_date) - julianday(u.signup_date) < 7) >= 3 AS activated
  FROM users u JOIN events e USING(user_id) GROUP BY u.user_id)
SELECT CASE activated WHEN 1 THEN 'activated' ELSE 'not activated' END AS segment,
       instalment_no, COUNT(*) AS users,
       ROUND(100.0 * AVG(status = 'paid'), 1) AS paid_pct
FROM act JOIN payments USING(user_id) GROUP BY activated, instalment_no ORDER BY activated DESC, instalment_no;
