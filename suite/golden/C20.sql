WITH RECURSIVE pairs AS (
  SELECT s.id AS sale_id, s.qty AS want, r.id AS receipt_id, r.unit_cents AS unit,
         ROW_NUMBER() OVER (ORDER BY s.day, s.id, r.day DESC, r.id DESC) AS n,
         ROW_NUMBER() OVER (PARTITION BY s.id ORDER BY r.day DESC, r.id DESC) AS k
  FROM sales s JOIN receipts r ON r.sku = s.sku AND r.day <= s.day
), start AS (
  SELECT COALESCE((SELECT json_group_object(id, qty) FROM receipts), '{}') AS stock
), walk AS (
  SELECT 0 AS n, stock, 0 AS need, 0 AS took, 0 AS unit, NULL AS sale_id FROM start
  UNION ALL
  SELECT p.n,
         json_set(w.stock, '$."' || p.receipt_id || '"', json_extract(w.stock, '$."' || p.receipt_id || '"') - MIN(CASE WHEN p.k = 1 THEN p.want ELSE w.need END, json_extract(w.stock, '$."' || p.receipt_id || '"'))),
         CASE WHEN p.k = 1 THEN p.want ELSE w.need END - MIN(CASE WHEN p.k = 1 THEN p.want ELSE w.need END, json_extract(w.stock, '$."' || p.receipt_id || '"')),
         MIN(CASE WHEN p.k = 1 THEN p.want ELSE w.need END, json_extract(w.stock, '$."' || p.receipt_id || '"')),
         p.unit, p.sale_id
  FROM walk w JOIN pairs p ON p.n = w.n + 1
)
SELECT s.id AS sale_id, COALESCE(SUM(w.took), 0) AS filled_qty, COALESCE(SUM(w.took * w.unit), 0) AS cost_cents
FROM sales s LEFT JOIN walk w ON w.sale_id = s.id
GROUP BY s.id
ORDER BY s.id
