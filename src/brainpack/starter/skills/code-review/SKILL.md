---
name: code-review
description: Review a diff, branch or pull request for real bugs, security issues and risky changes, ranked by severity with concrete fixes. Use when the user asks to review code, check a PR, "look over my changes", or before merging.
---

# Code review

1. Get the change: `git diff` (staged + unstaged) or the branch vs its base; read surrounding code for context.
2. Look for, in order: correctness bugs, security (injection, authz, secrets, unsafe deserialisation), data loss, concurrency, error handling, API/contract breaks, missing tests for changed behaviour.
3. Verify each finding by reading the code path; drop anything you cannot point to a line for.
4. Report a table: severity (blocker / should-fix / nit), file:line, problem, concrete failure scenario, fix.
5. End with what you did not check. Do not rewrite the code unless asked.
