-- Payment failure share by method
SELECT method,avg(CASE WHEN status='Failed' THEN 1 ELSE 0 END) AS failure_share FROM payments GROUP BY method;

-- Payment volume by status
SELECT status,count(*) AS attempts,sum(amount) AS attempted_inr FROM payments GROUP BY status;

-- Cancellation share by month
SELECT date_trunc('month',ordered_on) AS month,avg((status='Cancelled')::int) AS cancelled_share FROM orders GROUP BY 1 ORDER BY 1;

-- Successful receipts by method
SELECT method,sum(amount) AS receipts FROM payments WHERE status='Success' GROUP BY method;

-- Pending payment exposure
SELECT count(*) AS pending,sum(amount) AS pending_inr FROM payments WHERE status='Pending';
