# 06: On-Demand Confluence Spend Reports

**What to build:** Enable Admins and Managers to publish formatted **Spend Reports** on demand to any chosen Confluence Space directly from the Global and Project Dashboards using Confluence REST API v2 from the single Jira Forge app. Published pages present executive KPIs, **Cost Basis** breakdown (`Actual`, `Estimated`, `Simulated`), top Projects, top Agents and Backing Models, scoped Employee Rankings, and active Budget alerts, returning a direct link to the Confluence page and logging a `report.published` **Audit Event**.

**Blocked by:** 04: Global & Project Dashboards, Trends & Employee Rankings, 05: Roles, Pricing Snapshots & Audit Log Governance

**Status:** resolved

- [x] Forge manifest includes Confluence REST API v2 scopes (`read:space:confluence`, `write:page:confluence`) and backend lists accessible Confluence Spaces
- [x] Publish Report modal in Global and Project Dashboards lets Admins/Managers select date range, scope (org-wide for Admins; administered projects for Managers), target Confluence Space, and whether to include `Simulated` runs
- [x] Publishing creates a well-formatted Confluence Storage Format page containing executive KPIs, **Cost Basis** breakdown, top Projects, top **Agents** and **Backing Models**, **Role**-scoped Employee Rankings, and **Budget** status/alerts
- [x] UI displays the direct link to the newly published Confluence page and handles Confluence API/permission errors gracefully
- [x] Publishing records a `report.published` **Audit Event** with page URL, scope, date range, and actor; `Member` users are blocked from publishing reports
- [x] Vitest tests cover Confluence REST API v2 payload generation, **Role** enforcement, `Simulated` toggle handling, and error paths
