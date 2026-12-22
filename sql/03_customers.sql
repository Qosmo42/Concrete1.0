-- Theme 3 - Customers
--
-- Who buys, how often, how much, and where they are.
-- Every query is introduced by a "-- name: <label>" line. scripts/run_queries.py
-- runs them in order and writes one CSV per query into results/.

-- name: top_customers_by_spend
-- Question: which customers have spent the most, over how many invoices, at what average invoice value?
-- Why it matters: names the accounts a loyalty programme should protect.
SELECT
    c.FirstName || ' ' || c.LastName  AS customer,
    c.Country                         AS country,
    COUNT(i.InvoiceId)                AS invoices,
    ROUND(SUM(i.Total), 2)            AS total_spend,
    ROUND(SUM(i.Total) / COUNT(i.InvoiceId), 2) AS avg_invoice_value
FROM Customer c
JOIN Invoice i ON i.CustomerId = c.CustomerId
GROUP BY c.CustomerId
ORDER BY total_spend DESC
LIMIT 10;

-- name: customer_base_by_country
-- Question: how many customers does each country hold?
-- Why it matters: a market with revenue but few customers is a pricing story; one with many customers is a reach story.
SELECT
    Country  AS country,
    COUNT(*) AS customers
FROM Customer
GROUP BY Country
ORDER BY customers DESC;

-- name: invoices_per_customer
-- Question: how many invoices does a typical customer have?
-- Why it matters: separates a repeat-buying base from a one-and-done base.
SELECT
    invoice_count,
    COUNT(*) AS customers
FROM (
    SELECT c.CustomerId, COUNT(i.InvoiceId) AS invoice_count
    FROM Customer c
    LEFT JOIN Invoice i ON i.CustomerId = c.CustomerId
    GROUP BY c.CustomerId
)
GROUP BY invoice_count
ORDER BY invoice_count;

-- name: spend_summary
-- Question: what does the average customer spend, and what is the average invoice worth?
-- Why it matters: the two baselines any promotion has to beat.
SELECT
    COUNT(DISTINCT c.CustomerId)                      AS customers,
    ROUND(SUM(i.Total), 2)                            AS total_revenue,
    ROUND(SUM(i.Total) / COUNT(DISTINCT c.CustomerId), 2) AS avg_spend_per_customer,
    ROUND(SUM(i.Total) / COUNT(i.InvoiceId), 2)       AS avg_invoice_value
FROM Customer c
JOIN Invoice i ON i.CustomerId = c.CustomerId;

-- name: customers_without_invoices
-- Question: which registered customers have never been billed?
-- Why it matters: sign-ups that never convert are the cheapest audience to re-target.
SELECT
    c.CustomerId  AS customer_id,
    c.FirstName || ' ' || c.LastName AS customer,
    c.Country     AS country
FROM Customer c
LEFT JOIN Invoice i ON i.CustomerId = c.CustomerId
WHERE i.InvoiceId IS NULL
ORDER BY customer;
