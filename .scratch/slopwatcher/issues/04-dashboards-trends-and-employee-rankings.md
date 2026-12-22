# 04: Global & Project Dashboards, Trends & Employee Rankings

**What to build:** Build the full Global Dashboard (`jira:globalPage`) and Project Dashboard (`jira:projectPage`) analytics experience backed by Forge SQL aggregations. Users get KPI summary cards, interactive spending trend charts over selectable date ranges (7d, 30d, 90d, custom) broken down by **Agent**, **Backing Model**, **Project**, and **Cost Basis**, a filterable task-level spending table, an Employee Rankings leaderboard, and a default-off `Include Simulated` toggle so real spend totals stay clean.

**Blocked by:** 01: Forge App Bootstrap & Simulated Agent Run on a Jira Issue, 03: Budgets, Budget Holds & Hard-Cap Enforcement

**Status:** resolved

- [x] Global Dashboard displays KPI cards for total real spend, active **Agent Runs**, total tokens, cached token savings, and active **Budget** alerts
- [x] Interactive trend charts support 7d, 30d, 90d, and custom date ranges with breakdowns by **Agent**, **Backing Model**, **Project**, and **Cost Basis** (`Actual`, `Estimated`, `Simulated`)
- [x] Task-level spending table supports filtering by date range, **Project**, **Agent**, **Backing Model**, **Cost Basis**, and run status
- [x] Employee Rankings leaderboard displays total spend, run count, average cost per **Jira Issue**, and **Budget** utilization
- [x] Project Dashboard automatically scopes all KPIs, charts, task-level spend, budgets, and rankings to the active Jira Project
- [x] `Simulated` **Spend Entries** are excluded from all totals and charts by default and appear only when the explicit `Include Simulated` toggle is enabled
- [x] Vitest tests cover Forge SQL aggregation resolvers (including `Simulated` isolation) and React dashboard screen rendering
