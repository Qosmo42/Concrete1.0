-- Theme 4 - Employees and support
--
-- The team behind the store: who supports which customers, and how the work is spread.
-- Every query is introduced by a "-- name: <label>" line. scripts/run_queries.py
-- runs them in order and writes one CSV per query into results/.

-- name: customers_per_support_rep
-- Question: how many customers is each support rep responsible for?
-- Why it matters: an uneven book of business shows up as uneven response times.
SELECT
    e.FirstName || ' ' || e.LastName  AS employee,
    e.Title                           AS title,
    COUNT(c.CustomerId)               AS customers,
    ROUND(COUNT(c.CustomerId) * 100.0 / (SELECT COUNT(*) FROM Customer WHERE SupportRepId IS NOT NULL), 1) AS pct_of_customers
FROM Employee e
LEFT JOIN Customer c ON c.SupportRepId = e.EmployeeId
GROUP BY e.EmployeeId
ORDER BY customers DESC;

-- name: revenue_per_support_rep
-- Question: how much revenue sits under each rep's customers?
-- Why it matters: shows whether a heavy book is also a valuable one.
SELECT
    e.FirstName || ' ' || e.LastName  AS employee,
    COUNT(DISTINCT c.CustomerId)      AS customers,
    COUNT(i.InvoiceId)                AS invoices,
    ROUND(COALESCE(SUM(i.Total), 0), 2) AS revenue
FROM Employee e
LEFT JOIN Customer c ON c.SupportRepId = e.EmployeeId
LEFT JOIN Invoice i  ON i.CustomerId = c.CustomerId
GROUP BY e.EmployeeId
ORDER BY revenue DESC;

-- name: employee_directory
-- Question: who is on the team, in what role, reporting to whom?
-- Why it matters: the store's structure in one table, including staff who carry no customers.
SELECT
    e.EmployeeId                      AS employee_id,
    e.FirstName || ' ' || e.LastName  AS employee,
    e.Title                           AS title,
    COALESCE(m.FirstName || ' ' || m.LastName, '-') AS reports_to,
    e.City                            AS city,
    e.Country                         AS country,
    date(e.HireDate)                  AS hire_date
FROM Employee e
LEFT JOIN Employee m ON m.EmployeeId = e.ReportsTo
ORDER BY e.EmployeeId;

-- name: headcount_summary
-- Question: how many people work at the store, and when did the earliest start?
-- Why it matters: context for the customer-to-staff ratio.
SELECT
    COUNT(*)                AS employees,
    COUNT(DISTINCT Title)   AS roles,
    date(MIN(HireDate))     AS earliest_hire
FROM Employee;
