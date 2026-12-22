-- Theme 1 - Sales and billing
--
-- What the store billed, where, when, and at what price.
-- Every query is introduced by a "-- name: <label>" line. scripts/run_queries.py
-- runs them in order and writes one CSV per query into results/.

-- name: revenue_by_country
-- Question: how much has each billing country generated, and from how many invoices?
-- Why it matters: ranks markets by weight, so ad spend and support effort follow real revenue.
SELECT
    BillingCountry        AS country,
    COUNT(*)              AS invoices,
    ROUND(SUM(Total), 2)  AS total_sales
FROM Invoice
GROUP BY BillingCountry
ORDER BY total_sales DESC;

-- name: revenue_share_by_country
-- Question: what share of total revenue does each country represent?
-- Why it matters: a big market and a big share of the business are not the same thing.
SELECT
    BillingCountry                                                   AS country,
    ROUND(SUM(Total), 2)                                             AS total_sales,
    ROUND(SUM(Total) * 100.0 / (SELECT SUM(Total) FROM Invoice), 1)  AS pct_of_total
FROM Invoice
GROUP BY BillingCountry
ORDER BY total_sales DESC;

-- name: us_sales_by_state
-- Question: inside the largest market, which states bill the most?
-- Why it matters: the US is the top country, so state detail is where regional campaigns get decided.
SELECT
    BillingState          AS state,
    COUNT(*)              AS invoices,
    ROUND(SUM(Total), 2)  AS total_sales
FROM Invoice
WHERE BillingCountry = 'USA'
GROUP BY BillingState
ORDER BY total_sales DESC;

-- name: monthly_revenue
-- Question: how does revenue move month by month?
-- Why it matters: shows seasonality, and whether the store is growing or flat.
SELECT
    strftime('%Y-%m', InvoiceDate)  AS month,
    COUNT(*)                        AS invoices,
    ROUND(SUM(Total), 2)            AS total_sales
FROM Invoice
GROUP BY month
ORDER BY month;

-- name: units_and_revenue_by_price
-- Question: how many units sell at each price point, and what do they earn?
-- Why it matters: the catalogue runs on two price points (0.99 music, 1.99 video).
SELECT
    UnitPrice                            AS unit_price,
    SUM(Quantity)                        AS units_sold,
    ROUND(SUM(UnitPrice * Quantity), 2)  AS revenue
FROM InvoiceLine
GROUP BY UnitPrice
ORDER BY unit_price;

-- name: store_totals
-- Question: what are the headline sales numbers for the whole store?
-- Why it matters: one row that anchors every other figure in this analysis.
SELECT
    COUNT(*)                                AS invoices,
    ROUND(SUM(Total), 2)                    AS total_revenue,
    (SELECT SUM(Quantity) FROM InvoiceLine) AS units_sold,
    ROUND((SELECT SUM(Quantity) FROM InvoiceLine) * 1.0 / COUNT(*), 2) AS units_per_invoice
FROM Invoice;

-- name: invoice_value_bands
-- Question: how many invoices fall into each value band?
-- Why it matters: shows whether revenue comes from many small baskets or a few large ones.
SELECT
    CASE
        WHEN Total < 2  THEN 'under 2'
        WHEN Total < 5  THEN '2 to 5'
        WHEN Total < 10 THEN '5 to 10'
        ELSE '10 and over'
    END                   AS invoice_band,
    COUNT(*)              AS invoices,
    ROUND(SUM(Total), 2)  AS total_sales
FROM Invoice
GROUP BY invoice_band
ORDER BY MIN(Total);
