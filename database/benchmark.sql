-- Run on a disposable copy. ROLLBACK restores the two secondary indexes.
BEGIN;
ANALYZE orders;
ANALYZE order_items;
DROP INDEX orders_customer_date;
DROP INDEX items_order;
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE customer_id = 17;
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM order_items WHERE order_id = 425;
CREATE INDEX orders_customer_date ON orders(customer_id, ordered_on);
CREATE INDEX items_order ON order_items(order_id);
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE customer_id = 17;
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM order_items WHERE order_id = 425;
ROLLBACK;
