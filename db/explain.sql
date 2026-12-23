-- Exécuter dans l'une des 3 bases de benchmark pour observer les plans SQL.
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, sku, name, price, stock, category_id FROM item
WHERE category_id=100 ORDER BY id LIMIT 50 OFFSET 0;

EXPLAIN (ANALYZE, BUFFERS)
SELECT i.id, i.sku, i.name, c.code
FROM item i JOIN category c ON i.category_id=c.id
WHERE i.category_id=100 ORDER BY i.id LIMIT 50 OFFSET 0;
