-- Fact totals equal the staged totals for every county and product: nothing was
-- lost or double counted between stg and dw. Staged rows rejected by a rule are
-- excluded on both sides (they are in dq.rejects).
WITH s AS (
    SELECT CAST(county_no AS smallint) AS county_key, product_code, SUM(volume) AS volume, COUNT_BIG(*) AS n
    FROM stg.county_lease_product_month
    WHERE reject_rule IS NULL AND NOT (ISNULL(report_filed, 'N') <> 'Y' AND volume = 0)
    GROUP BY county_no, product_code
), f AS (
    SELECT f.county_key, p.product_code, SUM(f.volume) AS volume, COUNT_BIG(*) AS n
    FROM dw.fact_production_monthly AS f JOIN dw.dim_product AS p ON p.product_key = f.product_key
    GROUP BY f.county_key, p.product_code
)
SELECT COALESCE(s.county_key, f.county_key) AS county_key, COALESCE(s.product_code, f.product_code) AS product_code,
       s.volume AS staged_volume, f.volume AS fact_volume, s.n AS staged_rows, f.n AS fact_rows
FROM s FULL JOIN f ON f.county_key = s.county_key AND f.product_code = s.product_code
WHERE s.volume IS NULL OR f.volume IS NULL OR s.volume <> f.volume OR s.n <> f.n;
