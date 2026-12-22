# 05: Roles, Pricing Snapshots & Audit Log Governance

**What to build:** Enforce the three-tier **Role** model (`Admin`, `Manager`, `Member`) server-side and in the UI, add the Admin Settings screen for **Role** overrides, versioned **Pricing Snapshots**, optional per-project repo workspace paths, and LiteLLM health status, and deliver a searchable, filterable **Audit Event** log viewer.

**Blocked by:** 01: Forge App Bootstrap & Simulated Agent Run on a Jira Issue, 03: Budgets, Budget Holds & Hard-Cap Enforcement

**Status:** resolved

- [x] Server-side **Role** resolution maps Jira Site/Org Admins to `Admin`, Jira Project Admins to `Manager`, and others to `Member`, honoring `Admin`-configured **Role** overrides in Forge SQL
- [x] Server-side resolvers enforce **Role** boundaries: `Member` sees only their own spend and own rank (never other employees' spend or org-wide audit logs); `Manager` is restricted to projects they administer; `Admin` has full org access
- [x] Admin Settings allows viewing and updating versioned **Pricing Snapshots** (per-million input, output, cached token rates per **Backing Model**) without mutating historical **Spend Entries**
- [x] Admin Settings allows managing **Role** overrides, configuring optional per-project repo workspace paths on Forge Remote, and inspecting LiteLLM Gateway connectivity status
- [x] Every governance and spend action (run lifecycle, **Budget** changes, warnings/blocks, **Pricing Snapshot** edits, **Role** overrides, report publishes) is recorded as an append-only **Audit Event**
- [x] Audit Log screen lets Admins search and filter **Audit Events** by actor, event type, date range, **Project**, and **Jira Issue**
- [x] Vitest tests verify **Role** authorization enforcement across resolvers and UI gating for `Admin`, `Manager`, and `Member`
