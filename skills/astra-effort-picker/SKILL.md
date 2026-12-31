---
name: astra-effort-picker
description: Choose the right GPT-6.3 Astra reasoning effort (low, medium, high, xhigh, max) or 24h Persistent mode for the current task.
---

# Astra Effort Picker

Match effort to failure cost — never default to `max`:

- **`low`:** Formatting, renames, single-file copy edits, simple lookups.
- **`medium` (default):** Feature implementation, bug fixes, PR reviews, UI builds. Highest score-to-cost ratio on OpenAI's benchmarks.
- **`high` / `xhigh`:** Race conditions, subtle state bugs, cross-module refactors, tricky SQL/query plans.
- **`max`:** Security audits, formal invariants, difficult algorithm proofs where a single wrong assumption is costly.
- **Persistent mode (`/persistent` + `/goal` or API `deadline: "24h"`):** Multi-hour migrations, test-driven rewrites, or optimization loops with a clear automated pass/fail check. Always omit fixed `reasoning.effort` when using Persistent mode.
