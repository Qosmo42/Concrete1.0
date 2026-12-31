---
name: astra-brief
description: Frame a non-trivial task into a tight goal, scope boundary, and verifiable done check before spending Astra tokens.
---

# Astra Task Brief

Before editing files on any multi-file task, write a 5-line brief:

1. **Goal:** One sentence stating the observable outcome.
2. **In scope:** Exact files or modules allowed to change.
3. **Out of scope:** Adjacent refactors or dependencies you will NOT touch.
4. **Done check:** Exact command(s) that must pass (tests, typecheck, build, or curl check).
5. **Approval boundary:** Any destructive, irreversible, or external step that requires asking first.

Keep the brief under 120 words. Start executing immediately once the brief is clear unless an approval boundary is hit.
