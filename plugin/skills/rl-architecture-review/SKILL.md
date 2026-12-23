---
name: rl-architecture-review
description: Assess system design, accumulated complexity, and refactoring tradeoffs across components. Use domain review for unsettled product rules and code review for individual patches.
---

# Architecture Review

Review read-only. Establish the target workflows, operating conditions, scale, and commitments. Keep recommendations conditional where product decisions remain open.

## Trace the design

Follow representative operations from entry to outcome, including significant failures and recovery. Identify the owner of each decision and source of truth. Trace a realistic future change as a developer with little prior context. What must they discover, understand, update in sync, and test? Where could a local change produce unrelated regressions?

Trace significant complexity to its origin. Distinguish domain requirements, technical constraints, historical limits, corrective workarounds, implementation convenience, and anticipated needs. Use history selectively. Check whether the original condition persists and whether later work superseded the mechanism. If a mechanism remains unexplained, identify what would establish its purpose before recommending removal or permanent retention.

Examine how retries, fallbacks, caches, and transformations interact. Look for amplified work and conflicting recovery. Follow local fixes across subsystems to find duplicated decisions or upstream causes. Check whether one correction at the source could replace several workarounds. Check whether tests or documentation preserve incidental behavior.

For parallel implementations or unfinished migrations, identify the intended end state, remaining readers and writers, compatibility obligations, and safe retirement conditions. Check callers, persisted data, build variants, and external use. Missing references alone cannot establish safe removal.

Evaluate build, packaging, validation, diagnostics, documentation, and agent instructions against the risks they address and their ongoing cost in time and context. Check for overlapping safeguards, conflicting instructions, and temporary incident responses applied too broadly. Follow applicable instructions even when recommending revisions.

## Challenge the design

Seek evidence for preserving existing complexity. Explain what specialized behavior protects and what a shortcut would lose. Consider missing structure where a shared rule, type, boundary, or maintained dependency could reduce implicit knowledge or coordination.

For material design questions, sketch the simplest credible alternative. Compare keeping the design, a local fix, and broader consolidation against the same scenario and constraints. Count costs introduced, retained, transferred, and removed, including migration, rollback, verification, coupling, resource use, and ongoing upkeep. Include costs to callers, users, operators, and future developers. Weigh convenience during generation against lifetime ownership and removal costs. Seek measurements for performance claims. Recommend change only when its practical benefit justifies the total cost.

## Report

Group findings by cause and rank by practical benefit, effort, and risk. Cite locations, affected workflows, evidence, tradeoffs, the smallest justified intervention, and a check for improvement. Identify relevant data integrity, security, privacy, and accessibility risks. Separate unresolved product choices from engineering findings. Explain significant decisions to preserve the current design.
