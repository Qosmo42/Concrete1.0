# Use Forge SQL as the spend ledger

We store all spend entries, budgets, budget holds, pricing snapshots, and audit events in Atlassian Forge SQL (managed TiDB) rather than Forge KVS/Custom Entities or an external database on Forge Remote. Forge Remote executes agents statelessly and returns token and cost telemetry to Forge to persist.

## Considered Options

- **Forge KVS / Custom Entities**: Native to Forge, but lacks relational `GROUP BY` aggregations needed for employee rankings, spending trends, and filtered audit queries without fragile manual rollup indexes.
- **External database on Forge Remote**: Removes Forge SQL limits (1 GiB prod / 128 MiB dev, no foreign keys), but violates keeping expenditure records in Forge Storage and forfeits Forge-managed tenant isolation and backups.

## Consequences

- Referential integrity across runs, budgets, holds, and audit events must be enforced in application code because Forge SQL does not support foreign key constraints.
- Multi-statement SQL batches are unsupported; each Forge SQL call must execute a single statement.
