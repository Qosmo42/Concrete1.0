---
name: astra-verify-adversarial
description: Try to disprove your own fix or implementation before claiming a task is done.
---

# Adversarial Verification

Never declare a task complete after a single happy-path check.

1. **Run the real check after your final edit** (unit tests, integration tests, build, typecheck, or live CLI invocation).
2. **Try to break your own diagnosis.** Write down one plausible alternative explanation for the bug or one edge case that could still fail, and test it directly.
3. **Check boundaries:** Empty inputs, missing env vars, permission errors, concurrency, and rollback behavior.
4. **Report exact evidence:** Cite the exact command run and its observed exit code/output — never summarize unverified assumptions as passing.
