---
name: astra-persistent-run
description: Set up a safe, verifiable long-running GPT-6.3 Astra Persistent mode run (/goal + /persistent or Responses API 24h deadline).
---

# Astra Persistent Run

Persistent mode only works well when Astra can tell for itself whether an attempt succeeded.

Before launching `/persistent` or `deadline: "24h"`:
1. **Define a machine-checkable exit condition.** Example: `pytest tests/ -q` exits 0 with 0 skipped tests and benchmark latency < 120ms.
2. **Pin a rollback point.** Ensure the working tree is clean or on a dedicated branch so failed experiments can be reverted cleanly.
3. **Set hard guardrails.** State which directories are read-only and forbid destructive commands, credential edits, or external network writes without confirmation.
4. **Require progress milestones.** Log what hypothesis each iteration tested and why it was kept or discarded.
