---
name: clean-pr-review
description: High-signal pull request review focused on behavioral regressions, edge-case invariants, security boundaries, and missing tests without nitpick noise.
version: 1.0.0
license: Apache-2.0
tags: [code-review, pull-requests, security, testing]
---

# Clean PR Review

Review a diff or pull request like a staff engineer shipping to production: surface real defects, state-transition bugs, security regressions, and missing tests while skipping formatting chatter.

## When to Use

- Reviewing a local branch diff (`git diff main...HEAD`) before opening or merging a pull request.
- Comparing two agent patches side by side in SkimpCode's split panes.
- Auditing overnight Night Shift branches before applying changes to your main checkout.

## Workflow

1. **Map the Blast Radius:** Identify every modified public function, RPC contract, persisted state schema, and database migration in the diff.
2. **Trace Callers Locally First:** Check direct callers and affected tests for changed signatures before spending tokens reading unrelated modules.
3. **Check Failure & Boundary Paths:** Verify null/empty inputs, timeout/retry idempotency, permission checks, and backwards compatibility with persisted data from the prior release.
4. **Verify Test Coverage:** Run the targeted unit or integration tests covering the modified lines. Flag untested error branches explicitly.
5. **Report Ranked Findings:** Group findings strictly into **Blocking** (bugs, data loss, security) and **Non-Blocking** (clarity, follow-up hardening), citing exact file paths and line ranges.

## Guardrails

- Never approve a diff solely because types compile; verify runtime state transitions and edge-case tests.
- Skip style, naming, or formatting comments already enforced by project linters.
- Keep secrets, tokens, and private credentials out of review summaries and public issue comments.
