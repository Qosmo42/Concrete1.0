---
name: git-ai-lens
description: Audit any Git repository for AI coding agent share, N-day code survival rate (AI vs. Human), and AI thrash hotspots. Use when asked to measure AI-authored code quality, find high-churn AI files, or generate an AI survival badge/report.
---

# git-ai-lens Agent Skill

Use this skill to run deterministic, local Git forensics on the current repository without any external API keys or dependencies.

## Workflow

1. Run `python -m git_ai_lens . --json` (or `git-ai-lens . --json` if installed) from the repository root.
2. Inspect the JSON fields:
   - `summary.ai_line_share_pct` and `summary.ai_commit_share_pct`
   - `summary.ai_survival_rate_pct` vs. `summary.human_survival_rate_pct`
   - `agents[]` for per-agent breakdown
   - `thrash_hotspots[]` for files with repeated 48-hour AI rework loops
3. If `summary.ai_commits == 0`, tell the user no verified AI Git trailers were found and offer the output of `python -m git_ai_lens --setup-attribution`.
4. For the top 3 files in `thrash_hotspots`, inspect those files and recommend concrete engineering improvements (missing tests, ambiguous interfaces, or targeted `AGENTS.md` / `CLAUDE.md` rules) to stop the rework loop.
5. Optionally generate a shareable report (`--html ai-lens-report.html`) or README badge (`--svg assets/ai-lens-card.svg`) if requested.
