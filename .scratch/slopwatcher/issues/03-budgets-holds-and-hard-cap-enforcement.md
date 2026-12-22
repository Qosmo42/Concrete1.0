# 03: Budgets, Budget Holds & Hard-Cap Enforcement

**What to build:** Deliver full **Budget** governance across all four **Budget Scopes** (`Jira Issue` lifetime cap; `Employee`, `Agent`, and `Project` calendar-monthly UTC caps) with strictest-limit-wins evaluation, in-flight **Budget Holds** to prevent concurrent overspending, configurable soft warning thresholds (default 80%), runtime **Effective Ceiling** enforcement in LiteLLM (`max_budget`) and Claude Agent SDK (`maxBudgetUsd`), and a Budget Controls UI in Jira.

**Blocked by:** 01: Forge App Bootstrap & Simulated Agent Run on a Jira Issue, 02: Forge Remote Service, Auth & LiteLLM/Gemini Live Execution

**Status:** resolved

- [x] Users with appropriate permissions can create, edit, and deactivate **Budgets** for `Jira Issue`, `Employee`, `Agent`, and `Project` scopes with USD limit, warning threshold (default 80%), and hard-cap toggle
- [x] Pre-flight evaluation checks all applicable **Budgets** using strictest-limit-wins (`available = limit - period_spend - active_holds`) and blocks the **Agent Run** before launch if any hard-capped **Budget** has `available <= 0`, identifying the blocking **Budget** and recording a `budget.blocked` **Audit Event**
- [x] Starting an **Agent Run** places a temporary **Budget Hold** in Forge SQL so simultaneous runs cannot race past a hard cap; the hold is released on completion, failure, or automatically after 15 minutes if stale
- [x] Computed **Effective Ceiling** is passed to Forge Remote and enforced via LiteLLM virtual-key `max_budget` and Claude Agent SDK `maxBudgetUsd`, with capped runs recorded clearly as `CAPPED`
- [x] Crossing a soft warning threshold displays a warning banner in the UI and records a `budget.warning` **Audit Event** without blocking execution
- [x] **Simulated** runs do not consume real **Budget** allocations by default
- [x] Vitest tests cover strictest-limit-wins, concurrent **Budget Hold** blocking, 15-minute stale-hold expiry, soft warning alerts, and runtime ceiling propagation
