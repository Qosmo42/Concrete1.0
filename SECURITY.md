# Security Policy

## Local-Only Processing

BugSnap QA processes all captured user steps, console errors, failed network requests, and screenshots **100% locally** in `chrome.storage.local`. No data is transmitted to external servers.

## Reporting a Vulnerability

If you discover a security issue (such as a PII redaction bypass, permission escalation, or cross-world message validation flaw), please do not open a public issue with exploit details. Contact the maintainer directly at `julianascenzim@gmail.com` with steps to reproduce.
