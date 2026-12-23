-- 11 · Funnel diagnostic queries
-- Hypothetical schema. Map the column names to your CRM export (Salesforce
-- OpportunityHistory / OpportunityFieldHistory, HubSpot deal stage history, etc.).
-- Written in ANSI-style SQL (CTEs, CASE, EXTRACT, window-free aggregates).
-- Tested on PostgreSQL 16. Snowflake and BigQuery accept the conversion query
-- as written; the aging query needs the date-difference line swapped (see note).
--
-- Expected tables
--   opportunities(
--     opportunity_id    VARCHAR PRIMARY KEY,
--     created_at        DATE,          -- date the opp entered S1 (not record creation if reps pre-create)
--     segment           VARCHAR,       -- e.g. 'SMB' | 'MM' | 'ENT'
--     source            VARCHAR,       -- e.g. 'Inbound' | 'SDR' | 'AE' | 'Partner'
--     amount            NUMERIC,       -- ACV in USD
--     is_closed         BOOLEAN,
--     is_won            BOOLEAN,
--     closed_at         DATE
--   )
--   opportunity_stage_history(
--     opportunity_id    VARCHAR,
--     stage_order       INTEGER,       -- 1 = S1 Discovery ... 5 = S5 Negotiation
--     stage_name        VARCHAR,
--     entered_at        DATE,
--     exited_at         DATE           -- NULL while the opp sits in the stage
--   )
--
-- Rule that makes the numbers honest: an opp "reached" stage k if it ever
-- entered any stage >= k. Skipped stages count as reached. Regressions do not
-- un-reach a stage.

------------------------------------------------------------------------------
-- QUERY 1: Cohort stage conversion (the one to run every week)
-- Set max_created_date so every cohort included is at least as old as your
-- 80th-percentile sales cycle. Immature cohorts understate late-stage conversion.
------------------------------------------------------------------------------
WITH params AS (
    SELECT DATE '2026-06-30' AS max_created_date
),
cohort AS (
    SELECT
        o.opportunity_id,
        CAST(EXTRACT(YEAR FROM o.created_at) AS INTEGER) * 10
          + CAST(EXTRACT(QUARTER FROM o.created_at) AS INTEGER) AS cohort_yq,  -- 20262 = 2026 Q2
        o.segment,
        o.source,
        o.amount,
        o.is_won
    FROM opportunities o
    CROSS JOIN params p
    WHERE o.created_at <= p.max_created_date
),
max_stage AS (
    SELECT
        c.opportunity_id,
        c.cohort_yq,
        c.segment,
        c.source,
        c.amount,
        c.is_won,
        COALESCE(MAX(h.stage_order), 1) AS max_stage_reached
    FROM cohort c
    LEFT JOIN opportunity_stage_history h
           ON h.opportunity_id = c.opportunity_id
    GROUP BY c.opportunity_id, c.cohort_yq, c.segment, c.source, c.amount, c.is_won
),
reached AS (
    SELECT
        cohort_yq,
        segment,
        source,
        COUNT(*)                                                   AS s1_reached,
        SUM(CASE WHEN max_stage_reached >= 2 OR is_won THEN 1 ELSE 0 END) AS s2_reached,
        SUM(CASE WHEN max_stage_reached >= 3 OR is_won THEN 1 ELSE 0 END) AS s3_reached,
        SUM(CASE WHEN max_stage_reached >= 4 OR is_won THEN 1 ELSE 0 END) AS s4_reached,
        SUM(CASE WHEN max_stage_reached >= 5 OR is_won THEN 1 ELSE 0 END) AS s5_reached,
        SUM(CASE WHEN is_won THEN 1 ELSE 0 END)                     AS won,
        SUM(CASE WHEN is_won THEN amount ELSE 0 END)                AS won_amount
    FROM max_stage
    GROUP BY cohort_yq, segment, source
)
SELECT
    cohort_yq,
    segment,
    source,
    s1_reached,
    s2_reached,
    s3_reached,
    s4_reached,
    s5_reached,
    won,
    ROUND(1.0 * s2_reached / NULLIF(s1_reached, 0), 3) AS conv_s1_s2,
    ROUND(1.0 * s3_reached / NULLIF(s2_reached, 0), 3) AS conv_s2_s3,
    ROUND(1.0 * s4_reached / NULLIF(s3_reached, 0), 3) AS conv_s3_s4,
    ROUND(1.0 * s5_reached / NULLIF(s4_reached, 0), 3) AS conv_s4_s5,
    ROUND(1.0 * won        / NULLIF(s5_reached, 0), 3) AS conv_s5_won,
    ROUND(1.0 * won        / NULLIF(s1_reached, 0), 3) AS s1_to_won,
    ROUND(1.0 * won_amount / NULLIF(won, 0), 0)        AS avg_won_acv
FROM reached
ORDER BY cohort_yq, segment, source;

------------------------------------------------------------------------------
-- QUERY 2: Stage aging for open opportunities
-- Flags opps sitting in a stage longer than that stage's SLA.
-- Date difference: PostgreSQL uses (date - date). Snowflake: DATEDIFF('day', h.entered_at, CURRENT_DATE).
-- BigQuery: DATE_DIFF(CURRENT_DATE(), h.entered_at, DAY).
------------------------------------------------------------------------------
WITH stage_sla AS (
    SELECT 1 AS stage_order, 14 AS sla_days UNION ALL
    SELECT 2, 21 UNION ALL
    SELECT 3, 30 UNION ALL
    SELECT 4, 21 UNION ALL
    SELECT 5, 30
),
current_stage AS (
    SELECT
        h.opportunity_id,
        h.stage_order,
        h.stage_name,
        h.entered_at,
        CURRENT_DATE - h.entered_at AS days_in_stage
    FROM opportunity_stage_history h
    JOIN opportunities o
      ON o.opportunity_id = h.opportunity_id
    WHERE h.exited_at IS NULL
      AND o.is_closed = FALSE
)
SELECT
    cs.stage_order,
    cs.stage_name,
    COUNT(*)                                                         AS open_opps,
    SUM(CASE WHEN cs.days_in_stage > s.sla_days THEN 1 ELSE 0 END)   AS over_sla,
    ROUND(1.0 * SUM(CASE WHEN cs.days_in_stage > s.sla_days THEN 1 ELSE 0 END)
          / NULLIF(COUNT(*), 0), 3)                                   AS pct_over_sla,
    MAX(s.sla_days)                                                  AS sla_days
FROM current_stage cs
JOIN stage_sla s
  ON s.stage_order = cs.stage_order
GROUP BY cs.stage_order, cs.stage_name
ORDER BY cs.stage_order;

------------------------------------------------------------------------------
-- QUERY 3: Pipeline velocity inputs by segment (trailing closed cohort)
-- velocity_per_day = opps * win_rate * avg_won_acv / avg_cycle_days
-- Uses opps CLOSED in the window so win rate and cycle come from the same set.
------------------------------------------------------------------------------
WITH params AS (
    SELECT DATE '2026-01-01' AS window_start,
           DATE '2026-06-30' AS window_end
),
closed AS (
    SELECT
        o.segment,
        o.is_won,
        o.amount,
        o.closed_at - o.created_at AS cycle_days   -- swap for DATEDIFF / DATE_DIFF outside PostgreSQL
    FROM opportunities o
    CROSS JOIN params p
    WHERE o.is_closed = TRUE
      AND o.closed_at BETWEEN p.window_start AND p.window_end
)
SELECT
    segment,
    COUNT(*)                                                          AS closed_opps,
    ROUND(1.0 * SUM(CASE WHEN is_won THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 3) AS win_rate,
    ROUND(AVG(CASE WHEN is_won THEN amount END), 0)                   AS avg_won_acv,
    ROUND(AVG(CASE WHEN is_won THEN cycle_days END), 1)               AS avg_won_cycle_days,
    ROUND(COUNT(*)
          * (1.0 * SUM(CASE WHEN is_won THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0))
          * AVG(CASE WHEN is_won THEN amount END)
          / NULLIF(AVG(CASE WHEN is_won THEN cycle_days END), 0), 0)  AS velocity_per_day
FROM closed
GROUP BY segment
ORDER BY segment;
