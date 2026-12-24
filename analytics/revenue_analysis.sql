-- day revenue
SELECT date_trunc('day', ordered_on)::date AS period, sum(revenue) AS revenue_inr FROM order_sales GROUP BY 1 ORDER BY 1;

-- week revenue
SELECT date_trunc('week', ordered_on)::date AS period, sum(revenue) AS revenue_inr FROM order_sales GROUP BY 1 ORDER BY 1;

-- month revenue
SELECT date_trunc('month', ordered_on)::date AS period, sum(revenue) AS revenue_inr FROM order_sales GROUP BY 1 ORDER BY 1;

-- Monthly revenue growth (%)
WITH months AS (SELECT date_trunc('month', ordered_on) AS month, sum(revenue) AS sales FROM order_sales GROUP BY 1),
prior AS (SELECT *, lag(sales) OVER (ORDER BY month) AS previous, lag(month) OVER (ORDER BY month) AS last_month FROM months)
SELECT month, CASE WHEN month = last_month + interval '1 month' THEN 100 * (sales - previous) / nullif(previous,0) END AS growth_pct FROM prior ORDER BY month;

-- Daily running revenue and seven-calendar-day mean over active days
WITH daily AS (SELECT ordered_on, sum(revenue) AS sales FROM order_sales GROUP BY 1)
SELECT *, sum(sales) OVER (ORDER BY ordered_on) AS cumulative_sales,
avg(sales) OVER (ORDER BY ordered_on RANGE BETWEEN interval '6 days' PRECEDING AND CURRENT ROW) AS rolling_mean FROM daily ORDER BY ordered_on;

-- Average order value
SELECT avg(revenue) AS average_order_inr FROM order_sales;

-- State sales ranking
SELECT state, sum(revenue) AS sales, rank() OVER (ORDER BY sum(revenue) DESC) AS position FROM customers INNER JOIN order_sales ON customer_id = id GROUP BY state ORDER BY position;
