-- Top ten customers by sales
SELECT customer_id, sum(revenue) AS sales FROM order_sales GROUP BY 1 ORDER BY sales DESC, customer_id LIMIT 10;

-- Observed lifetime value
SELECT c.id, coalesce(sum(s.revenue),0) AS lifetime_inr FROM customers c LEFT JOIN order_sales s ON s.customer_id=c.id GROUP BY c.id;

-- Repeat purchaser share (%)
SELECT 100.0 * count(*) FILTER (WHERE purchases > 1) / nullif(count(*),0) AS repeat_pct FROM (SELECT customer_id, count(*) AS purchases FROM order_sales GROUP BY 1) buyers;

-- Monthly retention among prior-month buyers
WITH active AS (SELECT DISTINCT customer_id,date_trunc('month',ordered_on) AS month FROM order_sales)
SELECT a.month, count(b.customer_id)::numeric / count(*) AS retained_share FROM active a LEFT JOIN active b ON b.customer_id=a.customer_id AND b.month=a.month+interval '1 month' WHERE a.month < (SELECT max(month) FROM active) GROUP BY a.month ORDER BY a.month;

-- Customers inactive for 90 days at dataset close
SELECT c.id FROM customers c LEFT JOIN order_sales s ON s.customer_id=c.id GROUP BY c.id HAVING max(s.ordered_on) IS NULL OR max(s.ordered_on) < (SELECT max(ordered_on)-90 FROM orders);

-- Days until next completed order
SELECT customer_id, order_id, lead(ordered_on) OVER (PARTITION BY customer_id ORDER BY ordered_on,order_id)-ordered_on AS days_until_next FROM order_sales;
