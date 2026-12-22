# Security Policy

defenderskills is designed for defensive, offline, read-only work. This document states the guarantees the project tests for and the limits analysts should keep in mind.

## Security guarantees

1. **100% offline and read-only.** Runtime modules never open network connections, send telemetry, require API keys, or modify evidence. Files are opened for reading only, untrusted payloads are never executed, and attachments are hashed rather than opened.
2. **Workspace path confinement for MCP tools.** Every path supplied to `triage_eml`, `summarize_log`, and `build_timeline` passes through `_safe_path()`, which resolves the candidate path (including symlinks) and requires it to stay under the configured `--root`. Absolute paths outside the root, `..` traversal, and escaping symlinks are rejected. `get_skill` additionally accepts only kebab-case skill names.
3. **Defanged indicators by default.** Extracted IPs, domains, and URLs are defanged (`[.]`, `hxxp`, `hxxps`, `fxp`) unless the caller explicitly requests raw output. Email addresses stay searchable and are not clickable URLs.
4. **Zero third-party runtime dependencies.** The package uses only the Python standard library (`email`, `ipaddress`, `hashlib`, `json`, `re`, `datetime`).
5. **CI zero-network gate.** GitHub Actions scans `src/defenderskills/` for outbound-network patterns and runs the test suite on Linux, macOS, and Windows across Python 3.10, 3.12, and 3.13.

## Limits

- The CLI reads files that the invoking user can already read. Do not point it at evidence you are not authorized to inspect.
- `summarize_log` defaults to the first 50,000 non-empty lines per file, and `build_timeline` has no built-in line cap. Very large exports consume local memory and CPU.
- Analyzers are deterministic helpers, not a sandbox. YAML frontmatter parsing supports the simple single-line key/value format used by skills, not the full YAML specification.
- Findings are triage aids. Containment, account changes, blocking, notifications, and legal or privacy decisions always require explicit human approval.

## Supported versions

| Version | Supported |
| :--- | :--- |
| 0.1.x | Yes |

## Reporting a vulnerability

Please do not open a public issue for a vulnerability. Use GitHub's private vulnerability reporting for `joe-shenouda/defenderskills` or email `info@shenouda.nl` with the affected version, reproduction steps, and impact. Please allow time for a fix before public disclosure.
