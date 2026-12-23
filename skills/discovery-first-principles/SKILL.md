---
name: discovery-first-principles
description: Reframe a design problem when inherited assumptions restrict the solution space.
---
Write the outcome without naming the existing implementation. Identify what must be conserved, what may be discarded, and the units of cost. For each binding constraint cite its origin or label it assumed. An approach already tried and closed is a TABOO, not a constraint: record it on the idea board with its origin. Derive a lower bound if possible.
Remove one assumption at a time. Construct a mechanism that works without it, then restore all real constraints. Give a counterexample that would invalidate the mechanism.
Example: a dashboard needs an exact current count. Full historical replay is optional if reversible deltas and a consistent initial snapshot exist. Test a late deletion before accepting.
