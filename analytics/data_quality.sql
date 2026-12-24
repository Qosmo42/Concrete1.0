-- Rejected rows by source and reason
SELECT source,reason,count(*) FROM rejected_records GROUP BY source,reason ORDER BY count(*) DESC;

-- Run throughput
SELECT run_id,extracted/nullif(extract(epoch FROM ended_at-started_at),0) AS rows_per_second FROM pipeline_logs WHERE status='success';

-- Duplicate share by run
SELECT run_id,duplicates::numeric/nullif(extracted,0) AS duplicate_share FROM pipeline_logs;

-- Completed orders without lines
SELECT id FROM orders o WHERE status='Completed' AND NOT EXISTS (SELECT FROM order_items i WHERE i.order_id=o.id);

-- Cash reconciliation exceptions
WITH receipts AS (SELECT order_id,sum(amount) AS paid FROM payments WHERE status='Success' GROUP BY 1)
SELECT s.order_id,s.revenue,coalesce(r.paid,0) AS paid FROM order_sales s LEFT JOIN receipts r USING(order_id) WHERE s.revenue<>coalesce(r.paid,0);
