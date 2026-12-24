CREATE INDEX IF NOT EXISTS orders_customer_date ON orders(customer_id, ordered_on);
CREATE INDEX IF NOT EXISTS orders_date ON orders(ordered_on);
CREATE INDEX IF NOT EXISTS items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS items_product ON order_items(product_id);
CREATE INDEX IF NOT EXISTS payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS shipments_order ON shipments(order_id);
