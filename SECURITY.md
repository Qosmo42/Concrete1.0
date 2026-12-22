# Security Policy

## Scope & Honest Limits

Agentguard is a local risk-reduction guardrail for AI coding agents. It is **not** a complete sandbox or cryptographic security boundary. Determined obfuscation or commands hidden inside external scripts can bypass pattern-based checks.

## Reporting a Vulnerability

If you find a serious bypass in a default rule, a dashboard XSS issue, or a hook failure that silently permits blocked commands:

1. Do **not** post exploit details publicly if the issue puts users at risk.
2. Report it privately to the repository maintainer (via GitHub Security Advisories once the repository is published).
3. Include a minimal safe reproduction using `agentguard check` (never a live destructive command).

We aim to acknowledge reports within 72 hours and ship a fix with regression tests in `tests/test_checker.py`.
