-- Weekly action list: no lesson for 14+ days, among users who joined in the last 60 days (as of 2026-06-30)
WITH last_seen AS (
  SELECT user_id, MAX(event_date) AS last_lesson FROM events
  WHERE event_name = 'lesson_complete' AND event_date <= '2026-06-30' GROUP BY user_id)
SELECT u.user_id, u.channel, u.signup_date, l.last_lesson,
       CAST(julianday('2026-06-30') - julianday(COALESCE(l.last_lesson, u.signup_date)) AS INT) AS idle_days,
       RANK() OVER (ORDER BY julianday(COALESCE(l.last_lesson, u.signup_date))) AS priority
FROM users u LEFT JOIN last_seen l USING(user_id)
WHERE u.signup_date >= date('2026-06-30', '-60 day')
  AND julianday('2026-06-30') - julianday(COALESCE(l.last_lesson, u.signup_date)) >= 14
ORDER BY priority, u.user_id LIMIT 20;
