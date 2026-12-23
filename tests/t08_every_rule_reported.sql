-- Every rule defined in dq.[rule] produced a result in the latest run, and no
-- result claims more failures than rows checked.
DECLARE @run int = (SELECT MAX(run_id) FROM dq.run_log);
SELECT r.rule_id, 'no result for latest run' AS problem
FROM dq.[rule] AS r
WHERE NOT EXISTS (SELECT 1 FROM dq.rule_result AS x WHERE x.run_id = @run AND x.rule_id = r.rule_id)
UNION ALL
SELECT rule_id, 'rows_failed > rows_checked'
FROM dq.rule_result
WHERE run_id = @run AND rows_failed > rows_checked;
