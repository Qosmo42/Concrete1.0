-- The completeness fact adds up to every expected lease-county-month, its parts
-- add up to its whole, and the date table has no missing days.
SELECT 'completeness total' AS check_name, CAST(SUM(series_expected) AS bigint) AS value,
       (SELECT COUNT_BIG(*) FROM stg.series_month_status) AS expected
FROM dw.fact_completeness_monthly
HAVING SUM(series_expected) <> (SELECT COUNT_BIG(*) FROM stg.series_month_status)
UNION ALL
SELECT 'completeness parts', COUNT_BIG(*), 0
FROM dw.fact_completeness_monthly
WHERE series_expected <> series_reported + series_unfiled + series_gap
HAVING COUNT_BIG(*) > 0
UNION ALL
SELECT 'date table gaps', COUNT_BIG(*), DATEDIFF(day, MIN([date]), MAX([date])) + 1
FROM dw.dim_date
HAVING COUNT_BIG(*) <> DATEDIFF(day, MIN([date]), MAX([date])) + 1;
