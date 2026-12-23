-- Base de test uniquement : effacement volontaire et reproductible des données du benchmark.
BEGIN;
TRUNCATE TABLE item, category RESTART IDENTITY;
INSERT INTO category(code,name,description,updated_at)
SELECT 'CAT-' || lpad(i::text,4,'0'), 'Category ' || i, '', TIMESTAMP '2024-01-01 00:00:00'
FROM generate_series(1,2000) i ORDER BY i;
INSERT INTO item(sku,name,price,stock,description,category_id,updated_at)
SELECT 'SKU-' || lpad(i::text,6,'0'), 'Item ' || i,
       ((i * 73) % 100000)::numeric / 100 + 1, (i*11)%500, '',
       ((i-1)/50)+1, TIMESTAMP '2024-01-01 00:00:00'
FROM generate_series(1,100000) i ORDER BY i;
COMMIT;
ANALYZE category;
ANALYZE item;
SELECT 'categories' AS table_name, count(*) FROM category
UNION ALL SELECT 'items', count(*) FROM item;
