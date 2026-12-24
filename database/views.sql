CREATE OR REPLACE VIEW sales_lines AS
SELECT o.id AS order_id, o.customer_id, o.ordered_on, i.product_id, i.quantity,
       i.quantity * i.unit_price AS revenue
FROM orders o JOIN order_items i ON i.order_id = o.id
WHERE o.status = 'Completed';
CREATE OR REPLACE VIEW order_sales AS
SELECT order_id, customer_id, ordered_on, sum(revenue) AS revenue
FROM sales_lines GROUP BY order_id, customer_id, ordered_on;
