# Security Policy

## Local-Only Execution Guarantee

`git-ai-lens` runs 100% locally on your machine using Python's standard library and your local `git` binary:

- **Zero network requests** at runtime.
- **Zero telemetry or analytics**.
- **Zero third-party runtime dependencies**.
- **Read-only Git access** (`git log`, `git config --get remote.origin.url`, `git rev-parse`).

## Reporting a Vulnerability

If you discover a security issue (for example, command injection, path traversal, or HTML/SVG escaping bugs), please open a private security advisory on GitHub rather than posting exploit details in a public issue.
