# Changelog

All notable changes to `git-ai-lens` will be documented in this file.

## [0.1.0] - 2026-12-20

### Added
- Verified Git trailer attribution detectors for 8+ AI coding agents (Claude Code, Cursor, GitHub Copilot, OpenAI Codex, Gemini CLI, Aider, Devin, Windsurf).
- Deterministic N-day Code Survival Rate engine comparing AI-authored vs. human-authored lines.
- 48-hour AI Thrash Hotspot detector identifying files with repeated AI rework loops.
- ANSI terminal dashboard (`render_cli.py`), dark/light GitHub README SVG card (`render_svg.py`), zero-CDN interactive HTML report (`render_html.py`), and JSON export (`--json`).
- Built-in `--demo` multi-agent sample repository generator, `--setup-attribution` team config guide, and `--init-action` GitHub Actions workflow generator.
- Portable Agent Skill (`skills/git-ai-lens/SKILL.md`) for Claude Code, Gemini CLI, Cursor, Codex, and Copilot.
