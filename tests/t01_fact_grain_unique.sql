-- The fact grain is one row per lease per county per product per month.
SELECT lease_key, county_key, product_key, date_key, COUNT_BIG(*) AS rows_at_grain
FROM dw.fact_production_monthly
GROUP BY lease_key, county_key, product_key, date_key
HAVING COUNT_BIG(*) > 1;
