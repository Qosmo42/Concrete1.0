-- The same funnel split by acquisition channel, which is where the useful
-- difference shows up: referral users activate far more often than paid search.
WITH steps(step_order, step) AS (
    VALUES (1, 'signed_up'), (2, 'workspace_created'), (3, 'report_run'), (4, 'subscribed')
),
signups AS (
    SELECT user_id, MIN(channel) AS channel
    FROM events
    WHERE event = 'signed_up'
    GROUP BY user_id
),
reached AS (
    SELECT steps.step_order, steps.step, signups.channel, COUNT(DISTINCT signups.user_id) AS users
    FROM steps
    JOIN events  ON events.event = steps.step
    JOIN signups ON signups.user_id = events.user_id
    GROUP BY steps.step_order, steps.step, signups.channel
),
sized AS (
    SELECT step_order, step, channel, users,
           MAX(CASE WHEN step_order = 1 THEN users END) OVER (PARTITION BY channel) AS channel_signups
    FROM reached
)
SELECT channel, step_order, step, users,
       ROUND(100.0 * users / channel_signups, 1) AS pct_of_channel_signups
FROM sized
ORDER BY channel, step_order;
