-- 050_dq_rules.sql
-- Runs the data-quality rules defined in dq.[rule] (005). DQ07 (spikes) needs a
-- rolling median and runs in scripts/pipeline/dq07_spikes.py right after this.
--
-- Reject rules mark stg rows (reject_rule) and copy them, with the full raw row
-- as JSON, to dq.rejects. Flag rules write to dq.flag and never remove a row.
-- Every rule writes one dq.rule_result row: what was checked, what failed.

SET NOCOUNT ON;

-- Keep detail rows for the latest run only; summaries are kept for every run.
DELETE dq.rejects           WHERE run_id <> $(RunId);
DELETE dq.flag              WHERE run_id <> $(RunId);
DELETE dq.operator_name_map WHERE run_id <> $(RunId);
-- Idempotent if this script is re-run inside the same run.
DELETE dq.rejects           WHERE run_id = $(RunId);
DELETE dq.flag              WHERE run_id = $(RunId);
DELETE dq.operator_name_map WHERE run_id = $(RunId);
DELETE dq.rule_result       WHERE run_id = $(RunId);
UPDATE stg.county_lease_month SET reject_rule = NULL WHERE reject_rule IS NOT NULL;
GO

-- Readable natural key for any lease: O-08-12345 (oil/gas code, district, lease number).
CREATE OR ALTER VIEW stg.v_lease_code AS
SELECT lease_id, oil_gas_code, district_no, lease_no,
       CONCAT(oil_gas_code, '-', district_no, '-', lease_no) AS lease_code
FROM stg.lease_key;
GO

------------------------------------------------------------------------- DQ01
-- Malformed source lines (any table) and county-lease rows that do not parse.
INSERT dq.rejects (run_id, rule_id, source_table, _source_row, natural_key, reason, payload)
SELECT $(RunId), 'DQ01', m.source_table, m._source_row, NULL,
       CONCAT(N'line has ', m.field_count, N' fields, header has ', m.expected_field_count),
       (SELECT m.line_text AS line FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)
FROM raw.malformed_line AS m;

UPDATE stg.county_lease_month SET reject_rule = 'DQ01' WHERE parse_problem IS NOT NULL;

INSERT dq.rejects (run_id, rule_id, source_table, _source_row, natural_key, reason, payload)
SELECT $(RunId), 'DQ01', N'OG_COUNTY_LEASE_CYCLE', s._source_row,
       CONCAT(s.oil_gas_code, '-', s.district_no, '-', s.lease_no, '|', s.county_no, '|', CONVERT(char(6), s.cycle_month, 112)),
       s.parse_problem,
       (SELECT r.* FROM raw.og_county_lease_cycle AS r WHERE r._source_row = s._source_row FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)
FROM stg.county_lease_month AS s
WHERE s.reject_rule = 'DQ01';

INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail)
SELECT $(RunId), 'DQ01',
       (SELECT COUNT_BIG(*) FROM stg.county_lease_month) + (SELECT COUNT_BIG(*) FROM raw.malformed_line),
       (SELECT COUNT_BIG(*) FROM stg.county_lease_month WHERE reject_rule = 'DQ01') + (SELECT COUNT_BIG(*) FROM raw.malformed_line),
       CONCAT(N'malformed source lines: ', (SELECT COUNT_BIG(*) FROM raw.malformed_line),
              N'; county-lease rows that did not parse: ', (SELECT COUNT_BIG(*) FROM stg.county_lease_month WHERE reject_rule = 'DQ01'));
GO

------------------------------------------------------------------------- DQ05
-- County or district codes that do not resolve against the RRC reference tables.
UPDATE s SET reject_rule = 'DQ05'
FROM stg.county_lease_month AS s
WHERE s.reject_rule IS NULL
  AND (NOT EXISTS (SELECT 1 FROM stg.county AS c WHERE c.county_no = s.county_no)
       OR NOT EXISTS (SELECT 1 FROM stg.district AS d WHERE d.district_no = s.district_no));

INSERT dq.rejects (run_id, rule_id, source_table, _source_row, natural_key, reason, payload)
SELECT $(RunId), 'DQ05', N'OG_COUNTY_LEASE_CYCLE', s._source_row,
       CONCAT(s.oil_gas_code, '-', s.district_no, '-', s.lease_no, '|', s.county_no, '|', CONVERT(char(6), s.cycle_month, 112)),
       CONCAT_WS(N'; ',
           IIF(NOT EXISTS (SELECT 1 FROM stg.county AS c WHERE c.county_no = s.county_no), CONCAT(N'county ', s.county_no, N' not in GP_COUNTY'), NULL),
           IIF(NOT EXISTS (SELECT 1 FROM stg.district AS d WHERE d.district_no = s.district_no), CONCAT(N'district ', s.district_no, N' not in GP_DISTRICT'), NULL)),
       (SELECT r.* FROM raw.og_county_lease_cycle AS r WHERE r._source_row = s._source_row FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)
FROM stg.county_lease_month AS s
WHERE s.reject_rule = 'DQ05';

INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail)
SELECT $(RunId), 'DQ05',
       (SELECT COUNT_BIG(*) FROM stg.county_lease_month WHERE reject_rule IS NULL OR reject_rule = 'DQ05'),
       (SELECT COUNT_BIG(*) FROM stg.county_lease_month WHERE reject_rule = 'DQ05'),
       NULL;
GO

------------------------------------------------------------------------- DQ02
-- Duplicate lease-county-month rows: keep the lowest source line, reject the rest.
DROP TABLE IF EXISTS #dup;
SELECT s._source_row, s.lease_id, s.county_no, s.cycle_month, s.oil_bbl, s.gas_mcf, s.cond_bbl, s.csgd_mcf,
       ROW_NUMBER() OVER (PARTITION BY s.lease_id, s.county_no, s.cycle_month ORDER BY s._source_row) AS rn,
       MIN(s._source_row) OVER (PARTITION BY s.lease_id, s.county_no, s.cycle_month) AS kept_row
INTO #dup
FROM stg.county_lease_month AS s
WHERE s.reject_rule IS NULL
  AND EXISTS (SELECT 1 FROM stg.county_lease_month AS x
              WHERE x.lease_id = s.lease_id AND x.county_no = s.county_no AND x.cycle_month = s.cycle_month
                AND x.reject_rule IS NULL AND x._source_row <> s._source_row);

UPDATE s SET reject_rule = 'DQ02'
FROM stg.county_lease_month AS s
JOIN #dup AS d ON d._source_row = s._source_row AND d.rn > 1;

INSERT dq.rejects (run_id, rule_id, source_table, _source_row, natural_key, reason, payload)
SELECT $(RunId), 'DQ02', N'OG_COUNTY_LEASE_CYCLE', d._source_row,
       CONCAT(l.lease_code, '|', d.county_no, '|', CONVERT(char(6), d.cycle_month, 112)),
       CONCAT(N'duplicate of source line ', d.kept_row, N'; volumes ',
              IIF(d.oil_bbl = k.oil_bbl AND d.gas_mcf = k.gas_mcf AND d.cond_bbl = k.cond_bbl AND d.csgd_mcf = k.csgd_mcf,
                  N'identical', N'conflicting')),
       (SELECT r.* FROM raw.og_county_lease_cycle AS r WHERE r._source_row = d._source_row FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)
FROM #dup AS d
JOIN #dup AS k ON k._source_row = d.kept_row
JOIN stg.v_lease_code AS l ON l.lease_id = d.lease_id
WHERE d.rn > 1;

INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail)
SELECT $(RunId), 'DQ02',
       (SELECT COUNT_BIG(*) FROM stg.county_lease_month WHERE reject_rule IS NULL OR reject_rule = 'DQ02'),
       (SELECT COUNT_BIG(*) FROM stg.county_lease_month WHERE reject_rule = 'DQ02'),
       CONCAT(N'conflicting duplicates: ',
              (SELECT COUNT_BIG(*) FROM dq.rejects WHERE run_id = $(RunId) AND rule_id = 'DQ02' AND reason LIKE N'%conflicting'));
GO

-- DQ07 (scripts/pipeline/dq07_spikes.py) fills this; created empty here so the
-- warehouse load can always join to it.
DROP TABLE IF EXISTS stg.spike_flag;
CREATE TABLE stg.spike_flag (
    lease_id        int        NOT NULL,
    county_no       char(3)    NOT NULL,
    product_code    varchar(4) NOT NULL,
    cycle_month     date       NOT NULL,
    volume          bigint     NOT NULL,
    trailing_median float      NOT NULL,
    CONSTRAINT pk_stg_spike_flag PRIMARY KEY (lease_id, county_no, product_code, cycle_month)
);
GO

-------------------------------------------------- product grain + DQ03
-- One row per lease, county, product and month. An oil lease reports oil and
-- casinghead gas; a gas well reports gas and condensate. The other two columns
-- are structurally zero (tests/ asserts this, so nothing is lost here).
DROP TABLE IF EXISTS stg.county_lease_product_month;
SELECT s._source_row, s.lease_id, s.county_no, s.cycle_month, s.operator_no, s.report_filed,
       ISNULL(CAST(v.product_code AS varchar(4)), '') AS product_code, v.volume,  -- ISNULL: created NOT NULL
       CAST(NULL AS char(4)) AS reject_rule
INTO stg.county_lease_product_month
FROM stg.county_lease_month AS s
CROSS APPLY (VALUES ('OIL', s.oil_bbl, 'O'), ('CSGD', s.csgd_mcf, 'O'),
                    ('GAS', s.gas_mcf, 'G'), ('COND', s.cond_bbl, 'G')) AS v (product_code, volume, applies_to)
WHERE s.reject_rule IS NULL AND v.applies_to = s.oil_gas_code;
GO
-- Key columns are created NOT NULL by ISNULL() in the SELECT INTO: altering
-- nullability afterwards rewrites every row, which is slow at this size. The
-- key is added in its own batch so a re-run never compiles it against the old table.
ALTER TABLE stg.county_lease_product_month ADD CONSTRAINT pk_stg_clpm PRIMARY KEY (_source_row, product_code)
    WITH (DATA_COMPRESSION = PAGE);

UPDATE stg.county_lease_product_month SET reject_rule = 'DQ03' WHERE volume < 0;

INSERT dq.rejects (run_id, rule_id, source_table, _source_row, natural_key, reason, payload)
SELECT $(RunId), 'DQ03', N'OG_COUNTY_LEASE_CYCLE', p._source_row,
       CONCAT(l.lease_code, '|', p.county_no, '|', CONVERT(char(6), p.cycle_month, 112), '|', p.product_code),
       CONCAT(p.product_code, N' volume is ', p.volume),
       (SELECT r.* FROM raw.og_county_lease_cycle AS r WHERE r._source_row = p._source_row FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)
FROM stg.county_lease_product_month AS p
JOIN stg.v_lease_code AS l ON l.lease_id = p.lease_id
WHERE p.reject_rule = 'DQ03';

INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail)
SELECT $(RunId), 'DQ03', COUNT_BIG(*), SUM(IIF(reject_rule = 'DQ03', 1, 0)), NULL
FROM stg.county_lease_product_month;
GO

------------------------------------------------------------------------- DQ04
-- Operator name variants under one operator number. Canonical name: the P-5
-- register's name, else the name on the operator's most recent report.
WITH v AS (
    SELECT operator_no, ISNULL(operator_name, N'') AS name_variant, COUNT_BIG(*) AS source_rows,
           MIN(cycle_month) AS first_month, MAX(cycle_month) AS last_month, MAX(_source_row) AS last_row
    FROM stg.county_lease_month
    WHERE reject_rule IS NULL AND operator_no IS NOT NULL
    GROUP BY operator_no, ISNULL(operator_name, N'')
), latest AS (
    SELECT operator_no, name_variant,
           ROW_NUMBER() OVER (PARTITION BY operator_no ORDER BY last_month DESC, last_row DESC) AS rn
    FROM v
)
INSERT dq.operator_name_map (run_id, operator_no, name_variant, canonical_name, canonical_from, source_rows, first_month, last_month)
SELECT $(RunId), v.operator_no, v.name_variant,
       COALESCE(NULLIF(p5.operator_name, N''), l.name_variant),
       IIF(NULLIF(p5.operator_name, N'') IS NULL, 'latest_report', 'p5_register'),
       v.source_rows, v.first_month, v.last_month
FROM v
JOIN latest AS l ON l.operator_no = v.operator_no AND l.rn = 1
OUTER APPLY (SELECT TOP (1) r.operator_name FROM stg.operator_register AS r
             WHERE r.operator_no = v.operator_no ORDER BY r._source_row) AS p5;

INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail)
SELECT $(RunId), 'DQ04',
       COUNT(DISTINCT operator_no),
       (SELECT COUNT(*) FROM (SELECT operator_no FROM dq.operator_name_map WHERE run_id = $(RunId)
                              GROUP BY operator_no HAVING COUNT(*) > 1) AS x),
       CONCAT(N'name variants: ', COUNT(*),
              N'; variants collapsed: ', COUNT(*) - COUNT(DISTINCT operator_no),
              N'; source rows whose operator name was changed by canonicalization: ',
              SUM(IIF(name_variant <> canonical_name, source_rows, 0)))
FROM dq.operator_name_map
WHERE run_id = $(RunId);
GO

------------------------------------------------------------------------- DQ06
-- Month gaps and unfiled reports in each lease-county series. Flag only.
DROP TABLE IF EXISTS stg.month_calendar;
SELECT DATEADD(month, g.value, CAST('1993-01-01' AS date)) AS month_start
INTO stg.month_calendar
FROM GENERATE_SERIES(0, DATEDIFF(month, '1993-01-01', (SELECT newest_schedule_month FROM stg.date_range))) AS g;
GO
ALTER TABLE stg.month_calendar ALTER COLUMN month_start date NOT NULL;
GO
ALTER TABLE stg.month_calendar ADD CONSTRAINT pk_stg_month_calendar PRIMARY KEY (month_start);
GO

-- Spans stop at RRC's newest production month. The dump also carries rows for
-- later schedule months (2026-10 to 2026-12 in the November 2026 dump), all
-- unfiled: slots for reports that are not yet due, not missing reports.
DROP TABLE IF EXISTS stg.series_span;
SELECT ISNULL(lease_id, 0) AS lease_id, ISNULL(county_no, '') AS county_no,
       MIN(cycle_month) AS first_month, MAX(cycle_month) AS last_month,
       DATEDIFF(month, MIN(cycle_month), MAX(cycle_month)) + 1 AS expected_months,
       COUNT_BIG(*) AS present_months,
       SUM(IIF(report_filed = 'N', 1, 0)) AS unfiled_months
INTO stg.series_span
FROM stg.county_lease_month
WHERE reject_rule IS NULL
  AND cycle_month <= (SELECT newest_production_month FROM stg.date_range)
GROUP BY lease_id, county_no;
GO
ALTER TABLE stg.series_span ADD CONSTRAINT pk_stg_series_span PRIMARY KEY (lease_id, county_no);
GO

-- Every expected lease-county-month, with its status. Used here for DQ06 and
-- again in 080 for the completeness fact.
DROP TABLE IF EXISTS stg.series_month_status;
SELECT ISNULL(sp.lease_id, 0) AS lease_id, ISNULL(sp.county_no, '') AS county_no,
       ISNULL(m.month_start, '19000101') AS month_start,
       CAST(CASE WHEN s.lease_id IS NULL THEN 'gap'
                 WHEN s.report_filed = 'N' THEN 'unfiled'
                 ELSE 'reported' END AS varchar(8)) AS status
INTO stg.series_month_status
FROM stg.series_span AS sp
JOIN stg.month_calendar AS m ON m.month_start BETWEEN sp.first_month AND sp.last_month
LEFT JOIN stg.county_lease_month AS s
    ON s.lease_id = sp.lease_id AND s.county_no = sp.county_no AND s.cycle_month = m.month_start
   AND s.reject_rule IS NULL;
GO
ALTER TABLE stg.series_month_status ADD CONSTRAINT pk_stg_sms PRIMARY KEY (lease_id, county_no, month_start)
    WITH (DATA_COMPRESSION = PAGE);

INSERT dq.flag (run_id, rule_id, natural_key, cycle_month, product_code, detail)
SELECT $(RunId), 'DQ06', CONCAT(l.lease_code, '|', x.county_no), x.month_start, NULL,
       IIF(x.status = 'gap', N'gap: no report row for this month', N'not filed: PROD_REPORT_FILED_FLAG = N')
FROM stg.series_month_status AS x
JOIN stg.v_lease_code AS l ON l.lease_id = x.lease_id
WHERE x.status IN ('gap', 'unfiled');

INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail)
SELECT $(RunId), 'DQ06', COUNT_BIG(*), SUM(IIF(status <> 'reported', 1, 0)),
       CONCAT(N'gap months: ', SUM(IIF(status = 'gap', 1, 0)), N'; unfiled months: ', SUM(IIF(status = 'unfiled', 1, 0)),
              N'; series: ', (SELECT COUNT_BIG(*) FROM stg.series_span),
              N'; schedule placeholder rows after the newest production month (not counted): ',
              (SELECT COUNT_BIG(*) FROM stg.county_lease_month
               WHERE reject_rule IS NULL AND cycle_month > (SELECT newest_production_month FROM stg.date_range)))
FROM stg.series_month_status;
GO

------------------------------------------------------------------------- DQ08
-- Reconcile the county split to the lease totals, per lease and month, through
-- RRC's newest production month. Volumes are compared product by product; a
-- month missing from one table counts as zero volume there, so a lease-month
-- that appears in only one table with zero volume agrees (it is recorded in
-- `presence` and in the rule detail, not counted as a failure). A lease-month
-- fails when any product differs by more than 1 unit, or when the lease total
-- appears more than once.
DROP TABLE IF EXISTS stg.reconciliation;
DECLARE @newest date = (SELECT newest_production_month FROM stg.date_range);
WITH c AS (
    SELECT lease_id, cycle_month, SUM(oil_bbl) AS oil, SUM(gas_mcf) AS gas, SUM(cond_bbl) AS cond, SUM(csgd_mcf) AS csgd
    FROM stg.county_lease_month WHERE reject_rule IS NULL AND cycle_month <= @newest
    GROUP BY lease_id, cycle_month
), l AS (
    SELECT lease_id, cycle_month, SUM(oil_bbl) AS oil, SUM(gas_mcf) AS gas, SUM(cond_bbl) AS cond, SUM(csgd_mcf) AS csgd,
           COUNT_BIG(*) AS lease_rows
    FROM stg.lease_month WHERE lease_id IS NOT NULL AND cycle_month IS NOT NULL AND cycle_month <= @newest
    GROUP BY lease_id, cycle_month
)
SELECT ISNULL(COALESCE(c.lease_id, l.lease_id), 0) AS lease_id,
       ISNULL(COALESCE(c.cycle_month, l.cycle_month), '19000101') AS cycle_month,
       c.oil AS county_oil, l.oil AS lease_oil, c.gas AS county_gas, l.gas AS lease_gas,
       c.cond AS county_cond, l.cond AS lease_cond, c.csgd AS county_csgd, l.csgd AS lease_csgd,
       l.lease_rows,
       CAST(CASE WHEN c.lease_id IS NULL THEN 'lease total only'
                 WHEN l.lease_id IS NULL THEN 'county split only'
                 ELSE 'both' END AS varchar(20)) AS presence,
       CAST(IIF(ISNULL(c.oil, 0) + ISNULL(c.gas, 0) + ISNULL(c.cond, 0) + ISNULL(c.csgd, 0)
              + ISNULL(l.oil, 0) + ISNULL(l.gas, 0) + ISNULL(l.cond, 0) + ISNULL(l.csgd, 0) = 0, 1, 0) AS bit) AS zero_volume,
       CAST(CASE
           WHEN l.lease_rows > 1 THEN 'duplicate lease total'
           WHEN ABS(ISNULL(c.oil, 0) - ISNULL(l.oil, 0)) <= 1 AND ABS(ISNULL(c.gas, 0) - ISNULL(l.gas, 0)) <= 1
            AND ABS(ISNULL(c.cond, 0) - ISNULL(l.cond, 0)) <= 1 AND ABS(ISNULL(c.csgd, 0) - ISNULL(l.csgd, 0)) <= 1
               THEN 'reconciled'
           ELSE 'differs' END AS varchar(24)) AS status
INTO stg.reconciliation
FROM c FULL JOIN l ON l.lease_id = c.lease_id AND l.cycle_month = c.cycle_month;
GO
ALTER TABLE stg.reconciliation ADD CONSTRAINT pk_stg_reconciliation PRIMARY KEY (lease_id, cycle_month)
    WITH (DATA_COMPRESSION = PAGE);
GO

INSERT dq.flag (run_id, rule_id, natural_key, cycle_month, product_code, detail)
SELECT $(RunId), 'DQ08', l.lease_code, r.cycle_month, NULL,
       CONCAT(r.status, N' (', r.presence, N'): county split vs lease total: oil ', ISNULL(r.county_oil, 0), N'/',
              ISNULL(r.lease_oil, 0), N', gas ', ISNULL(r.county_gas, 0), N'/', ISNULL(r.lease_gas, 0),
              N', cond ', ISNULL(r.county_cond, 0), N'/', ISNULL(r.lease_cond, 0),
              N', csgd ', ISNULL(r.county_csgd, 0), N'/', ISNULL(r.lease_csgd, 0))
FROM stg.reconciliation AS r
JOIN stg.v_lease_code AS l ON l.lease_id = r.lease_id
WHERE r.status <> 'reconciled';

INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail)
SELECT $(RunId), 'DQ08', COUNT_BIG(*), SUM(IIF(status <> 'reconciled', 1, 0)),
       CONCAT(N'volumes differ: ', SUM(IIF(status = 'differs', 1, 0)),
              N' (of which present in one table only: ', SUM(IIF(status = 'differs' AND presence <> 'both', 1, 0)), N')',
              N'; duplicate lease total: ', SUM(IIF(status = 'duplicate lease total', 1, 0)),
              N'; in both tables and identical: ', SUM(IIF(status = 'reconciled' AND presence = 'both', 1, 0)),
              N'; in one table only with zero volume (agree): ', SUM(IIF(status = 'reconciled' AND presence <> 'both', 1, 0)))
FROM stg.reconciliation;
GO

------------------------------------------------------------------------- DQ09
-- Leases with production that are not on the regulatory lease register.
INSERT dq.flag (run_id, rule_id, natural_key, cycle_month, product_code, detail)
SELECT $(RunId), 'DQ09', l.lease_code, NULL, NULL, N'lease not on OG_REGULATORY_LEASE_DW'
FROM stg.v_lease_code AS l
WHERE EXISTS (SELECT 1 FROM stg.county_lease_month AS s WHERE s.lease_id = l.lease_id AND s.reject_rule IS NULL)
  AND NOT EXISTS (SELECT 1 FROM stg.regulatory_lease AS r
                  WHERE r.oil_gas_code = l.oil_gas_code AND r.district_no = l.district_no AND r.lease_no = l.lease_no);

INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail)
SELECT $(RunId), 'DQ09',
       (SELECT COUNT(DISTINCT lease_id) FROM stg.county_lease_month WHERE reject_rule IS NULL),
       (SELECT COUNT_BIG(*) FROM dq.flag WHERE run_id = $(RunId) AND rule_id = 'DQ09'),
       NULL;
GO

EXEC dq.usp_log_count $(RunId), 'dq', 'dq.rejects';
EXEC dq.usp_log_count $(RunId), 'dq', 'dq.flag';
EXEC dq.usp_log_count $(RunId), 'stg', 'stg.county_lease_product_month';
EXEC dq.usp_log_count $(RunId), 'stg', 'stg.series_month_status';
EXEC dq.usp_log_count $(RunId), 'stg', 'stg.reconciliation';
GO
