-- Are there duplicates, orphans or events before signup?
SELECT (SELECT COUNT(*) - COUNT(DISTINCT user_id) FROM users) AS duplicate_users,
       (SELECT COUNT(*) FROM events e LEFT JOIN users u USING(user_id) WHERE u.user_id IS NULL) AS orphan_events,
       (SELECT COUNT(*) FROM events e JOIN users u USING(user_id) WHERE e.event_date < u.signup_date) AS early_events;
