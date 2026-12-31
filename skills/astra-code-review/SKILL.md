---
name: astra-code-review
description: Run a high-signal code review focused on correctness, regressions, edge cases, and security rather than style nitpicks.
---

# Astra Code Review

Review diffs in strict priority order:

1. **Correctness & data loss:** Off-by-one errors, null/undefined traps, broken error handling, partial writes, or silent fallbacks.
2. **Concurrency & state:** Race conditions, stale closures, unclosed handles, missing retries/timeouts.
3. **Security & permissions:** Injection, auth bypass, secret leakage, unvalidated external input.
4. **Performance cliffs:** N+1 queries, unbounded loops, O(n²) hot paths, oversized payloads.

Skip formatting nitpicks already handled by linters. For every finding, include: exact file + line, concrete failure scenario, and minimal fix.
