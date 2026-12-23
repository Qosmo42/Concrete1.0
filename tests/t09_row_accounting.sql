-- Every source row is accounted for at every stage:
--   raw rows  = staged rows
--   staged rows not rejected x 2 products = product rows
--   product rows = fact rows + DQ03 rejects + unfiled zero-volume rows (not production)
WITH n AS (
    SELECT
        (SELECT COUNT_BIG(*) FROM raw.og_county_lease_cycle)                                    AS raw_rows,
        (SELECT COUNT_BIG(*) FROM stg.county_lease_month)                                       AS stg_rows,
        (SELECT COUNT_BIG(*) FROM stg.county_lease_month WHERE reject_rule IS NULL)             AS stg_kept,
        (SELECT COUNT_BIG(*) FROM stg.county_lease_product_month)                               AS product_rows,
        (SELECT COUNT_BIG(*) FROM stg.county_lease_product_month WHERE reject_rule IS NOT NULL) AS product_rejected,
        (SELECT COUNT_BIG(*) FROM stg.county_lease_product_month
         WHERE reject_rule IS NULL AND ISNULL(report_filed, 'N') <> 'Y' AND volume = 0)         AS unfiled_zero,
        (SELECT COUNT_BIG(*) FROM dw.fact_production_monthly)                                   AS fact_rows
)
SELECT * FROM n
WHERE raw_rows <> stg_rows
   OR product_rows <> 2 * stg_kept
   OR product_rows <> fact_rows + product_rejected + unfiled_zero;
