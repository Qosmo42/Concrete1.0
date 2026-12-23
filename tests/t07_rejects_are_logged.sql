-- Nothing is removed silently: every staged row a rule rejected has a row in
-- dq.rejects for the latest run, under the same rule.
DECLARE @run int = (SELECT MAX(run_id) FROM dq.run_log);
SELECT s._source_row, s.reject_rule
FROM stg.county_lease_month AS s
WHERE s.reject_rule IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dq.rejects AS r
                  WHERE r.run_id = @run AND r.rule_id = s.reject_rule AND r._source_row = s._source_row)
UNION ALL
SELECT p._source_row, p.reject_rule
FROM stg.county_lease_product_month AS p
WHERE p.reject_rule IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dq.rejects AS r
                  WHERE r.run_id = @run AND r.rule_id = p.reject_rule AND r._source_row = p._source_row);
