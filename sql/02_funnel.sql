-- Signup -> first lesson -> activated (3+ lessons in first 7 days) -> paid instalment 3, by channel
WITH first_week AS (
  SELECT u.user_id, u.channel,
         SUM(e.event_name = 'lesson_complete' AND julianday(e.event_date) - julianday(u.signup_date) < 7) AS lessons
  FROM users u JOIN events e USING(user_id) GROUP BY u.user_id, u.channel)
SELECT channel,
       COUNT(*) AS signups,
       ROUND(100.0 * SUM(lessons >= 1) / COUNT(*), 1) AS first_lesson_pct,
       ROUND(100.0 * SUM(lessons >= 3) / COUNT(*), 1) AS activated_pct,
       ROUND(100.0 * SUM(lessons >= 3 AND p.status = 'paid') / COUNT(*), 1) AS activated_and_paid3_pct
FROM first_week f JOIN payments p ON p.user_id = f.user_id AND p.instalment_no = 3
GROUP BY channel ORDER BY activated_pct DESC;
