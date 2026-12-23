-- 070_dw_load.sql
-- Populates the star schema from stg, after the data-quality rules have run.

SET NOCOUNT ON;
SET LANGUAGE us_english;  -- DATENAME below
GO

----------------------------------------------------------------- dim_date
DECLARE @end date = (SELECT DATEFROMPARTS(YEAR(newest_schedule_month) + IIF(MONTH(newest_schedule_month) >= 9, 1, 0), 8, 31)
                     FROM stg.date_range);  -- through the end of the current Texas fiscal year
INSERT dw.dim_date (date_key, [date], [year], month_no, month_name, month_short, year_month, month_start, quarter_no,
                    fiscal_year, fiscal_year_label, fiscal_month_no, fiscal_quarter_no, month_index)
SELECT CONVERT(int, CONVERT(char(8), d.d, 112)), d.d, YEAR(d.d), MONTH(d.d), DATENAME(month, d.d),
       LEFT(DATENAME(month, d.d), 3), CONVERT(char(7), d.d, 126), DATEFROMPARTS(YEAR(d.d), MONTH(d.d), 1),
       DATEPART(quarter, d.d),
       YEAR(d.d) + IIF(MONTH(d.d) >= 9, 1, 0),
       CONCAT('FY', YEAR(d.d) + IIF(MONTH(d.d) >= 9, 1, 0)),
       ((MONTH(d.d) - 9 + 12) % 12) + 1,
       (((MONTH(d.d) - 9 + 12) % 12) / 3) + 1,
       DATEDIFF(month, '1993-01-01', d.d)
FROM (SELECT DATEADD(day, g.value, CAST('1993-01-01' AS date)) AS d
      FROM GENERATE_SERIES(0, DATEDIFF(day, '1993-01-01', @end)) AS g) AS d;
GO

----------------------------------------------------------------- dim_product
INSERT dw.dim_product (product_key, product_code, product_name, product_group, unit, units_per_boe, sort_order) VALUES
    (1, 'OIL',  'Oil',            'Liquids', 'BBL', 1, 1),
    (2, 'COND', 'Condensate',     'Liquids', 'BBL', 1, 2),
    (3, 'GAS',  'Gas well gas',   'Gas',     'MCF', 6, 3),
    (4, 'CSGD', 'Casinghead gas', 'Gas',     'MCF', 6, 4);
GO

----------------------------------------------------------------- dim_county
-- Every county that has a lease-county series, plus all nineteen PUF counties.
INSERT dw.dim_county (county_key, county_no, county_name, county_fips, district_code, is_puf_county, puf_acres, scope_label)
SELECT CAST(c.county_no AS smallint), c.county_no, c.county_name_display,
       IIF(TRY_CONVERT(int, c.county_fips3) IS NULL, NULL, CONCAT('48', RIGHT(CONCAT('000', c.county_fips3), 3))),
       c.district_code, c.is_puf_county, c.puf_acres,
       IIF(c.is_puf_county = 1, 'PUF county', 'Other county')
FROM stg.county AS c
WHERE c.is_puf_county = 1
   OR EXISTS (SELECT 1 FROM stg.series_span AS s WHERE s.county_no = c.county_no);
GO

----------------------------------------------------------------- dim_operator
INSERT dw.dim_operator (operator_key, operator_no, operator_name, name_variants, name_source, p5_status_code)
SELECT m.operator_no, RIGHT(CONCAT('000000', m.operator_no), 6),
       COALESCE(NULLIF(MAX(m.canonical_name), N''), CONCAT(N'Operator ', RIGHT(CONCAT('000000', m.operator_no), 6))),
       COUNT(*), MAX(m.canonical_from), MAX(r.p5_status_code)
FROM dq.operator_name_map AS m
OUTER APPLY (SELECT TOP (1) x.p5_status_code FROM stg.operator_register AS x
             WHERE x.operator_no = m.operator_no ORDER BY x._source_row) AS r
WHERE m.run_id = $(RunId)
GROUP BY m.operator_no;

INSERT dw.dim_operator (operator_key, operator_no, operator_name, name_variants, name_source, p5_status_code)
VALUES (-1, 'NONE', N'Unknown operator', 0, 'unknown', NULL);
GO

----------------------------------------------------------------- dim_lease
WITH named AS (
    SELECT lease_id, lease_name, field_name,
           ROW_NUMBER() OVER (PARTITION BY lease_id ORDER BY cycle_month DESC, _source_row DESC) AS rn
    FROM stg.county_lease_month
    WHERE reject_rule IS NULL AND lease_name <> N''
), span AS (
    SELECT lease_id, MIN(cycle_month) AS first_month, MAX(cycle_month) AS last_month
    FROM stg.county_lease_month WHERE reject_rule IS NULL
    GROUP BY lease_id
), boe AS (
    SELECT p.lease_id, p.county_no,
           ROW_NUMBER() OVER (PARTITION BY p.lease_id
                              ORDER BY SUM(p.volume * IIF(p.product_code IN ('GAS', 'CSGD'), 1.0 / 6, 1.0)) DESC, p.county_no) AS rn
    FROM stg.county_lease_product_month AS p
    WHERE p.reject_rule IS NULL
    GROUP BY p.lease_id, p.county_no
)
INSERT dw.dim_lease (lease_key, oil_gas_code, lease_type, district_no, district_code, lease_no, lease_id, lease_name,
                     field_name, primary_county_key, primary_county_name, first_month, last_month, on_lease_register)
SELECT k.lease_id, k.oil_gas_code, IIF(k.oil_gas_code = 'O', 'Oil lease', 'Gas well'),
       k.district_no, d.district_code, k.lease_no,
       CONCAT(k.oil_gas_code, '-', d.district_code, '-', k.lease_no),
       COALESCE(n.lease_name, N'(no name reported)'), n.field_name,
       CAST(b.county_no AS smallint), pc.county_name_display, s.first_month, s.last_month,
       IIF(EXISTS (SELECT 1 FROM stg.regulatory_lease AS r
                   WHERE r.oil_gas_code = k.oil_gas_code AND r.district_no = k.district_no AND r.lease_no = k.lease_no), 1, 0)
FROM stg.lease_key AS k
JOIN span AS s ON s.lease_id = k.lease_id
JOIN stg.district AS d ON d.district_no = k.district_no
JOIN boe AS b ON b.lease_id = k.lease_id AND b.rn = 1
JOIN stg.county AS pc ON pc.county_no = b.county_no
LEFT JOIN named AS n ON n.lease_id = k.lease_id AND n.rn = 1;
GO

----------------------------------------------------------------- facts
INSERT dw.fact_production_monthly WITH (TABLOCK)
    (date_key, lease_key, county_key, product_key, operator_key, volume, report_filed, spike_flag, _source_row)
SELECT CONVERT(int, CONVERT(char(8), p.cycle_month, 112)), p.lease_id, CAST(p.county_no AS smallint), pr.product_key,
       COALESCE(o.operator_key, -1), p.volume, IIF(p.report_filed = 'Y', 1, 0),
       IIF(sf.lease_id IS NULL, 0, 1), p._source_row
FROM stg.county_lease_product_month AS p
JOIN dw.dim_product AS pr ON pr.product_code = p.product_code
LEFT JOIN dw.dim_operator AS o ON o.operator_key = p.operator_no
LEFT JOIN stg.spike_flag AS sf
    ON sf.lease_id = p.lease_id AND sf.county_no = p.county_no AND sf.product_code = p.product_code
   AND sf.cycle_month = p.cycle_month
WHERE p.reject_rule IS NULL
  AND NOT (ISNULL(p.report_filed, 'N') <> 'Y' AND p.volume = 0);

-- Column store alongside the rowstore key, for the aggregate queries the
-- report and the validation step run.
CREATE NONCLUSTERED COLUMNSTORE INDEX ncci_fact_production_monthly ON dw.fact_production_monthly
    (date_key, lease_key, county_key, product_key, operator_key, volume, report_filed, spike_flag);

INSERT dw.fact_completeness_monthly (date_key, county_key, series_expected, series_reported, series_unfiled, series_gap)
SELECT CONVERT(int, CONVERT(char(8), month_start, 112)), CAST(county_no AS smallint), COUNT(*),
       SUM(IIF(status = 'reported', 1, 0)), SUM(IIF(status = 'unfiled', 1, 0)), SUM(IIF(status = 'gap', 1, 0))
FROM stg.series_month_status
GROUP BY month_start, county_no;
GO

EXEC dq.usp_log_count $(RunId), 'dw', 'dw.dim_date';
EXEC dq.usp_log_count $(RunId), 'dw', 'dw.dim_county';
EXEC dq.usp_log_count $(RunId), 'dw', 'dw.dim_operator';
EXEC dq.usp_log_count $(RunId), 'dw', 'dw.dim_lease';
EXEC dq.usp_log_count $(RunId), 'dw', 'dw.dim_product';
EXEC dq.usp_log_count $(RunId), 'dw', 'dw.fact_production_monthly';
EXEC dq.usp_log_count $(RunId), 'dw', 'dw.fact_completeness_monthly';
GO
