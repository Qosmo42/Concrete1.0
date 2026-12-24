# Changelog

## 0.1.1

- Security fix (CWE-200 / CWE-532): detect secrets in server URLs (`userinfo` passwords and sensitive query parameters such as `?api_key=`, `?token=`) and two-token CLI argument flags (`--api-key <value>`), and redact all secret values from `args`, `url`, and error messages before building reports or serializing `--json` output.
- Redact home directory paths (`~`) in CLI `--json` exports.
- Added security regression tests asserting zero raw secret substrings appear in JSON, SVG, or Markdown exports.
- Credit: Thanks to Rein (`renakunx@gmail.com`) for responsibly reporting this issue.

## 0.1.0

- Initial release of MCPXray for VS Code and CLI.
- Multi-client MCP config discovery across VS Code, Cursor, Claude Code, Claude Desktop, Windsurf, Antigravity, and Gemini CLI.
- Safe read-only static audit + opt-in live JSON-RPC `tools/list` token profiler.
- Context Window Budget Bar (`128k` / `200k` / `1M`), Switchboard server toggles with `.mcpxray.bak` backups, and named profiles.
- Secret leak detection (masked previews), duplicate tool detection, broken path audit, and redacted SVG card export.
- Multi-language dashboard UI (`en`, `tr`, `es`, `de`, `fr`, `pt`, `ja`, `zh`).
