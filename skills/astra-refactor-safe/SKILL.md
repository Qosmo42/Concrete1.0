---
name: astra-refactor-safe
description: Execute behavior-preserving multi-file refactors or cross-language code migrations cleanly.
---

# Safe Refactor & Code Migration

GPT-6.3 Astra scores 89.6% on Vals Code Migration when given tight verification loops:

1. **Lock current behavior first.** Run existing tests (or add a characterization test) before changing a single line.
2. **Refactor in small, reversible steps.** Separate structural moves from behavior changes so diffs stay auditable.
3. **Preserve public contracts.** Keep exported function signatures, CLI flags, API payloads, and exit codes intact unless the task explicitly changes them.
4. **Re-run the full suite after each step.** If a test fails, fix or revert immediately before moving to the next file.
