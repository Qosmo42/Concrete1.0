# SlopWatcher

Enterprise AI spend management for Jira, tracking, budgeting, and reporting costs across employees, autonomous agents, projects, and individual Jira issues.

## Language

### Execution & Spend

**Agent**:
An autonomous AI runner (Claude or Codex) invoked to perform work on a **Jira Issue**.
_Avoid_: Bot, worker, assistant

**Backing Model**:
The underlying LLM (for example, Gemini, Claude, or OpenAI) that actually fulfills an **Agent Run** through the gateway or provider.
_Avoid_: Engine, backend, provider model

**Agent Run**:
A single asynchronous execution of an **Agent** against a **Jira Issue**, producing a deliverable and recording token usage and cost.
_Avoid_: Job, invocation, task run, execution

**Spend Entry**:
An immutable ledger record capturing the token breakdown (input, output, cached), **Backing Model**, USD cost, and **Cost Basis** of a completed **Agent Run**.
_Avoid_: Expense, charge, billing item, usage log

**Cost Basis**:
The provenance tier of a **Spend Entry**: **Actual** (confirmed by the gateway or provider), **Estimated** (computed locally from real SDK token counts and a **Pricing Snapshot**), or **Simulated** (synthetic dry-run data isolated from real spend totals by default).
_Avoid_: Cost type, accuracy tier, billing mode

**Pricing Snapshot**:
A versioned per-token rate table for a **Backing Model** used to compute **Estimated** costs when gateway billing is unavailable.
_Avoid_: Rate card, price list

### Budgets & Controls

**Budget**:
A USD spending limit assigned to a single **Budget Scope**, with a soft warning threshold and an optional hard cap.
_Avoid_: Quota, allowance, cap

**Budget Scope**:
The target a **Budget** governs: a single **Jira Issue** (lifetime cap) or a calendar-monthly target (**Employee**, **Agent**, or **Project**).
_Avoid_: Budget level, target, bucket

**Budget Hold**:
A temporary reservation subtracted from available **Budget** while an **Agent Run** is in progress, released when the run finishes, fails, or expires.
_Avoid_: Lock, pending spend, reservation

**Effective Ceiling**:
The lowest remaining hard-cap amount across all **Budgets** applicable to an **Agent Run** after subtracting recorded spend and active **Budget Holds**.
_Avoid_: Max spend, runtime cap, combined limit

### Governance & Reporting

**Role**:
An access tier (`Admin`, `Manager`, or `Member`) controlling who can configure gateways and pricing, manage **Budgets**, view employee rankings and **Audit Events**, and publish **Spend Reports**.
_Avoid_: Permission level, user group

**Audit Event**:
An append-only record of a governance or spend action, such as an **Agent Run**, **Budget** change, warning threshold breach, hard-cap block, or **Spend Report** publication.
_Avoid_: Activity log, history item

**Spend Report**:
An on-demand expenditure summary published to Confluence for a chosen date range and scope.
_Avoid_: Cost export, summary page, billing report
