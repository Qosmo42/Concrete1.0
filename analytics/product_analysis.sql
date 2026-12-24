-- Units sold per product
SELECT product_id,sum(quantity) AS units FROM sales_lines GROUP BY 1 ORDER BY units DESC;

-- Category revenue
SELECT c.name,sum(s.revenue) AS sales FROM sales_lines s JOIN products p ON p.id=s.product_id JOIN categories c ON c.id=p.category_id GROUP BY c.id ORDER BY sales DESC;

-- Revenue tiers by product
SELECT product_id,dense_rank() OVER (ORDER BY sum(revenue) DESC) AS revenue_rank FROM sales_lines GROUP BY product_id;

-- First three catalog entries per category
SELECT * FROM (SELECT name,category_id,row_number() OVER (PARTITION BY category_id ORDER BY id) AS sequence FROM products) catalog WHERE sequence<=3;

-- Products without completed sales
SELECT id,name FROM products p WHERE NOT EXISTS (SELECT FROM sales_lines s WHERE s.product_id=p.id);
