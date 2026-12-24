-- Late delivery share
SELECT avg((delivered_on>promised_on)::int) AS late_share FROM shipments WHERE delivered_on IS NOT NULL;

-- Delivery lead time by state
SELECT state,avg(delivered_on-ordered_on) AS days FROM shipments s JOIN orders o ON o.id=s.order_id JOIN customers c ON c.id=o.customer_id GROUP BY state;

-- Outstanding shipments
SELECT count(*) AS outstanding FROM shipments WHERE delivered_on IS NULL;

-- Delay distribution
SELECT greatest(0,delivered_on-promised_on) AS days_late,count(*) FROM shipments WHERE delivered_on IS NOT NULL GROUP BY 1 ORDER BY 1;
