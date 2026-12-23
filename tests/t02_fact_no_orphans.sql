-- Every fact and completeness row resolves to a row in every dimension it references.
SELECT 'date' AS dimension, f.date_key AS orphan_key FROM dw.fact_production_monthly AS f
WHERE NOT EXISTS (SELECT 1 FROM dw.dim_date AS d WHERE d.date_key = f.date_key)
UNION ALL
SELECT 'lease', f.lease_key FROM dw.fact_production_monthly AS f
WHERE NOT EXISTS (SELECT 1 FROM dw.dim_lease AS d WHERE d.lease_key = f.lease_key)
UNION ALL
SELECT 'county', f.county_key FROM dw.fact_production_monthly AS f
WHERE NOT EXISTS (SELECT 1 FROM dw.dim_county AS d WHERE d.county_key = f.county_key)
UNION ALL
SELECT 'product', f.product_key FROM dw.fact_production_monthly AS f
WHERE NOT EXISTS (SELECT 1 FROM dw.dim_product AS d WHERE d.product_key = f.product_key)
UNION ALL
SELECT 'operator', f.operator_key FROM dw.fact_production_monthly AS f
WHERE NOT EXISTS (SELECT 1 FROM dw.dim_operator AS d WHERE d.operator_key = f.operator_key)
UNION ALL
SELECT 'lease primary county', l.primary_county_key FROM dw.dim_lease AS l
WHERE NOT EXISTS (SELECT 1 FROM dw.dim_county AS d WHERE d.county_key = l.primary_county_key)
UNION ALL
SELECT 'completeness date', c.date_key FROM dw.fact_completeness_monthly AS c
WHERE NOT EXISTS (SELECT 1 FROM dw.dim_date AS d WHERE d.date_key = c.date_key)
UNION ALL
SELECT 'completeness county', c.county_key FROM dw.fact_completeness_monthly AS c
WHERE NOT EXISTS (SELECT 1 FROM dw.dim_county AS d WHERE d.county_key = c.county_key);
