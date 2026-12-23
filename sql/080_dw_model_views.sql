-- 080_dw_model_views.sql
-- What the Power BI semantic model imports, and the lease-decline table.

SET NOCOUNT ON;
GO

-- The model covers the nineteen PUF counties only. The warehouse keeps the
-- other county rows of multi-county leases (needed for DQ08); the model does not.
CREATE OR ALTER VIEW dw.v_model_production AS
SELECT f.date_key, f.lease_key, f.county_key, f.product_key, f.operator_key, f.volume, f.report_filed, f.spike_flag
FROM dw.fact_production_monthly AS f
JOIN dw.dim_county AS c ON c.county_key = f.county_key
WHERE c.is_puf_county = 1;
GO

CREATE OR ALTER VIEW dw.v_model_completeness AS
SELECT x.date_key, x.county_key, x.series_expected, x.series_reported, x.series_unfiled, x.series_gap
FROM dw.fact_completeness_monthly AS x
JOIN dw.dim_county AS c ON c.county_key = x.county_key
WHERE c.is_puf_county = 1;
GO

-- Data currency.
-- In steady state about one in eight scheduled lease-county months in these
-- counties has no filed report at all (chronic non-filing, DQ06), so "share of
-- expected reports filed" never approaches 100% and cannot say when a month is
-- done. What changes in the newest months is the number of filed reports: late
-- filings arrive over the following months. So:
--   filing ratio(m)       = filed lease-county reports in m (PUF counties)
--                           / median of the same count over the 12 months before m
--   latest complete month = newest month, up to RRC's newest production month,
--                           whose filing ratio is at least 0.99
-- "Last 12 months" and decline measures stop at the latest complete month so
-- late filings do not read as a production drop.
DROP TABLE IF EXISTS dw.filing_progress;
WITH r AS (
    SELECT d.month_start, SUM(x.series_reported) AS reported
    FROM dw.v_model_completeness AS x
    JOIN dw.dim_date AS d ON d.date_key = x.date_key
    GROUP BY d.month_start
)
SELECT r.month_start, r.reported, b.median_prior_12,
       CAST(r.reported / NULLIF(b.median_prior_12, 0) AS decimal(9, 4)) AS filing_ratio
INTO dw.filing_progress
FROM r
OUTER APPLY (SELECT DISTINCT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY p.reported) OVER () AS median_prior_12
             FROM r AS p
             WHERE p.month_start BETWEEN DATEADD(month, -12, r.month_start) AND DATEADD(month, -1, r.month_start)) AS b;
GO

DROP TABLE IF EXISTS dw.data_currency;
SELECT
    (SELECT MAX(run_id) FROM dq.run_log)                                         AS build_run_id,
    SYSUTCDATETIME()                                                             AS built_at_utc,
    r.newest_production_month,
    r.extract_date                                                               AS rrc_extract_date,
    (SELECT MAX(month_start) FROM dw.filing_progress
     WHERE filing_ratio >= 0.99 AND month_start <= r.newest_production_month)   AS latest_complete_month,
    (SELECT filing_ratio FROM dw.filing_progress
     WHERE month_start = r.newest_production_month)                             AS newest_month_filing_ratio,
    CAST(N'Newest month whose filed lease reports are at least 99% of the median of the previous 12 months'
         AS nvarchar(200))                                                       AS complete_month_rule
INTO dw.data_currency
FROM stg.date_range AS r;
GO

-- Lease decline as of the latest complete month (L):
--   recent   = average monthly BOE over L-2 .. L
--   year ago = average monthly BOE over L-14 .. L-12
--   decline  = recent / year ago - 1   (negative = declining)
-- Only leases averaging at least 300 BOE a month a year earlier (about 10 BOE a
-- day) are scored; below that, percentages are noise.
-- Peers: leases of the same type (oil lease or gas well) whose primary county
-- is the same. Peer median by PERCENTILE_CONT.
-- PUF-county production only, consistent with the model.
DROP TABLE IF EXISTS dw.lease_decline;
DECLARE @L date = (SELECT latest_complete_month FROM dw.data_currency);
WITH m AS (
    SELECT f.lease_key, d.month_start, SUM(CAST(f.volume AS decimal(19, 4)) / p.units_per_boe) AS boe
    FROM dw.v_model_production AS f
    JOIN dw.dim_date    AS d ON d.date_key = f.date_key
    JOIN dw.dim_product AS p ON p.product_key = f.product_key
    WHERE d.month_start BETWEEN DATEADD(month, -14, @L) AND @L
    GROUP BY f.lease_key, d.month_start
), a AS (
    SELECT lease_key,
           SUM(IIF(month_start BETWEEN DATEADD(month, -2, @L) AND @L, boe, 0)) / 3.0                                  AS boe_avg_recent,
           SUM(IIF(month_start BETWEEN DATEADD(month, -14, @L) AND DATEADD(month, -12, @L), boe, 0)) / 3.0            AS boe_avg_year_ago
    FROM m
    GROUP BY lease_key
), s AS (
    SELECT a.lease_key, l.lease_type, l.primary_county_key, a.boe_avg_recent, a.boe_avg_year_ago,
           CAST(a.boe_avg_recent / a.boe_avg_year_ago - 1 AS float) AS decline_pct
    FROM a JOIN dw.dim_lease AS l ON l.lease_key = a.lease_key
    WHERE a.boe_avg_year_ago >= 300
)
SELECT s.lease_key, @L AS as_of_month, s.lease_type, s.primary_county_key AS peer_county_key,
       CAST(s.boe_avg_recent AS decimal(19, 2))   AS boe_avg_recent,
       CAST(s.boe_avg_year_ago AS decimal(19, 2)) AS boe_avg_year_ago,
       s.decline_pct,
       COUNT(*) OVER (PARTITION BY s.lease_type, s.primary_county_key) AS peer_leases,
       PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY s.decline_pct)
           OVER (PARTITION BY s.lease_type, s.primary_county_key)  AS peer_median_decline_pct
INTO dw.lease_decline
FROM s;
GO
ALTER TABLE dw.lease_decline ADD decline_vs_peer_pts AS (decline_pct - peer_median_decline_pct);
ALTER TABLE dw.lease_decline ALTER COLUMN lease_key int NOT NULL;
GO
ALTER TABLE dw.lease_decline ADD CONSTRAINT pk_lease_decline PRIMARY KEY (lease_key);
GO

-- For the model's data-quality page: the rules and this build's results, the
-- monthly filing progress, and the reconciliation by year. All small.
CREATE OR ALTER VIEW dw.v_model_dq_rules AS
SELECT r.rule_id, r.name, r.action, r.checked_at, r.description,
       rr.rows_checked, rr.rows_failed,
       CAST(1.0 * rr.rows_failed / NULLIF(rr.rows_checked, 0) AS decimal(12, 8)) AS share_failed,
       rr.detail, rr.run_id
FROM dq.[rule] AS r
JOIN dq.rule_result AS rr ON rr.rule_id = r.rule_id
WHERE rr.run_id = (SELECT MAX(run_id) FROM dq.rule_result);
GO

CREATE OR ALTER VIEW dw.v_model_filing_progress AS
SELECT CONVERT(int, CONVERT(char(8), month_start, 112)) AS date_key, reported, median_prior_12, filing_ratio
FROM dw.filing_progress
WHERE month_start <= (SELECT newest_production_month FROM stg.date_range);
GO

CREATE OR ALTER VIEW dw.v_model_reconciliation_yearly AS
SELECT YEAR(cycle_month) AS [year],
       COUNT_BIG(*) AS lease_months,
       SUM(IIF(status = 'reconciled', 1, 0)) AS volumes_agree,
       SUM(IIF(status <> 'reconciled', 1, 0)) AS volumes_differ,
       SUM(IIF(presence = 'both' AND status = 'reconciled', 1, 0)) AS in_both_identical,
       SUM(IIF(presence <> 'both' AND status = 'reconciled', 1, 0)) AS one_table_only_zero_volume
FROM stg.reconciliation
GROUP BY YEAR(cycle_month);
GO

EXEC dq.usp_log_count $(RunId), 'dw', 'dw.lease_decline';
GO
