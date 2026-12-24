# Security Policy

## Reporting a Vulnerability

If you discover a security issue in MCPXray (for example, accidental secret exposure, unsafe config rewriting, or command execution bugs), please report it privately via GitHub Security Advisories on `VSForce/mcpxray`.

## Security Design Principles

- Static scans never spawn child processes or execute repository code.
- Live introspection (`--live` / **Live X-Ray**) is strictly opt-in, enforces per-server timeouts, and respects VS Code Workspace Trust.
- Raw environment variable values are stripped from report objects and never written to JSON, Markdown, or SVG exports.
- Config modifications always create a `.mcpxray.bak` backup before writing.
