---
name: astra-security-audit
description: Audit a codebase or PR for auth, injection, secret exposure, and agent permission-boundary risks.
---

# Astra Security Audit

Inspect the target against five concrete checklists:

1. **Secrets & credentials:** Scan for hardcoded keys, tokens in logs, committed `.env` files, or secrets echoed to stdout.
2. **AuthN / AuthZ:** Verify every mutating endpoint and tool call enforces authentication and object-level authorization.
3. **Input boundaries:** Check SQL/NoSQL queries, shell invocations, file paths (path traversal), HTML rendering (XSS), and URL fetches (SSRF).
4. **Dependency & supply chain:** Flag unpinned scripts, `curl | sh` without integrity checks, or overly broad CI permissions.
5. **Agent safety:** Ensure automated tools require explicit confirmation before destructive or externally visible actions.
