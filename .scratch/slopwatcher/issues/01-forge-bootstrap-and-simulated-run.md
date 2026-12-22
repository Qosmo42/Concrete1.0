# 01: Forge App Bootstrap & Simulated Agent Run on a Jira Issue

**What to build:** Bootstrap the single Jira Forge application (with Issue Panel, Global Page, and Project Page Custom UI entry points), initialize the Forge SQL ledger tables (`agent_runs`, `spend_entries`, `budgets`, `pricing_snapshots`, `audit_events`, `app_settings`) with seeded default **Pricing Snapshots**, and deliver a complete end-to-end **Simulated** **Agent Run** flow from the Jira Issue Panel. A user can open any Jira Issue, pick Claude or Codex, choose a **Backing Model** and deliverable style (plan, code diff, or technical review), launch a **Simulated** run, watch live status updates, receive a formatted deliverable comment posted to the Jira Issue (including token counts, **Backing Model**, USD cost, and `Simulated` **Cost Basis** badge), and inspect the issue's **Agent Run** and **Spend Entry** history.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Forge app manifest defines the Issue Panel, Global Page, and Project Page Custom UI modules plus Forge SQL and required Jira permissions
- [x] Forge SQL schema initializes cleanly using single-statement queries with application-enforced referential integrity (ADR-0001) and seeded default **Pricing Snapshots**
- [x] Issue Panel loads the active Jira Issue context (title, description, comments) and lets the user select **Agent** (Claude/Codex), **Backing Model**, deliverable style, optional instructions, and **Simulated** mode
- [x] Running a **Simulated** **Agent Run** creates an `agent_runs` record, transitions to `COMPLETED`, inserts an immutable `spend_entries` record with `cost_basis = simulated`, logs an **Audit Event**, and posts a formatted comment to the Jira Issue
- [x] Issue Panel displays task-level **Spend Entries** with input, output, and cached token counts, **Backing Model**, USD cost, and a clear `Simulated` badge
- [x] Vitest suites cover the Forge backend resolver seam (with an in-memory SQL test double and stubbed Jira client) and the Issue Panel UI seam
