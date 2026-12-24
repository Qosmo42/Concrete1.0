WITH latest AS (
  SELECT s.*, ROW_NUMBER() OVER (PARTITION BY s.listing_id ORDER BY s.captured_at DESC, s.id DESC) AS rn
  FROM price_snapshots s
), ranked AS (
  SELECT l.part_id, l.vendor_id, la.price_cents,
         ROW_NUMBER() OVER (PARTITION BY l.part_id ORDER BY la.price_cents ASC, l.id ASC) AS pr
  FROM latest la JOIN listings l ON l.id = la.listing_id
  WHERE la.rn = 1 AND la.in_stock = 1
)
SELECT p.id AS part_id, p.name AS part_name, v.name AS vendor_name, r.price_cents
FROM ranked r JOIN parts p ON p.id = r.part_id JOIN vendors v ON v.id = r.vendor_id
WHERE r.pr = 1
ORDER BY p.id;
