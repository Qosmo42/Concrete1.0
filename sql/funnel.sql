-- How many users reach each step, and how much of the previous step survives.
WITH steps(step_order, step) AS (
    VALUES (1, 'signed_up'), (2, 'workspace_created'), (3, 'report_run'), (4, 'subscribed')
),
reached AS (
    SELECT steps.step_order,
           steps.step,
           COUNT(DISTINCT events.user_id) AS users
    FROM steps
    LEFT JOIN events ON events.event = steps.step
    GROUP BY steps.step_order, steps.step
)
SELECT step_order,
       step,
       users,
       ROUND(100.0 * users / FIRST_VALUE(users) OVER (ORDER BY step_order), 1) AS pct_of_signups,
       ROUND(100.0 * users / LAG(users) OVER (ORDER BY step_order), 1)          AS pct_of_previous_step
FROM reached
ORDER BY step_order;
