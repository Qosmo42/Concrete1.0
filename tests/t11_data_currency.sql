-- Everything "last 12 months" and every decline figure hangs off the latest
-- complete month. It must exist, be no later than the newest production month,
-- and be within 12 months of it; and the decline table must not be empty.
SELECT 'latest complete month' AS check_name, CAST(c.latest_complete_month AS varchar(10)) AS value,
       CAST(c.newest_production_month AS varchar(10)) AS newest
FROM dw.data_currency AS c
WHERE c.latest_complete_month IS NULL
   OR c.latest_complete_month > c.newest_production_month
   OR c.latest_complete_month < DATEADD(month, -12, c.newest_production_month)
UNION ALL
SELECT 'lease decline rows', CAST(COUNT(*) AS varchar(10)), NULL
FROM dw.lease_decline
HAVING COUNT(*) = 0;
