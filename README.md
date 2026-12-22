<div align="center">

# git-ai-lens

**How much of your repo was written by AI coding agents, and how much of it actually survived 14 days?**

Zero dependencies · Zero API keys · 100% local Git forensics · Portable Agent Skill

<img src="assets/badges.svg" alt="Python 3.9+, 0 Dependencies, MIT License, Agent Skill Ready" width="520" />

<br /><br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/demo-card.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/demo-card-light.svg" />
  <img alt="git-ai-lens README card preview" src="assets/demo-card.svg" width="680" />
</picture>

<br />

[Quick Start](#quick-start) · [How It Compares](#how-it-compares) · [README SVG Card](#self-updating-readme-card) · [Agent Skill](#use-as-an-agent-skill) · [Supported Agents](#supported-coding-agents) · [Methodology](#methodology--honest-boundaries)

</div>

---

## Why `git-ai-lens`?

AI coding agents can generate thousands of lines in minutes, but **lines generated** is a vanity metric. What matters is **how much of that code survives real development**.

`git-ai-lens` analyzes your local Git history in milliseconds and answers three concrete questions:

- **Multi-Agent Attribution**: Breaks down commits and lines across **Claude Code, Cursor, GitHub Copilot, OpenAI Codex, Gemini CLI, Aider, Devin, and Windsurf** from verified Git metadata.
- **N-Day Code Survival Rate**: Compares what percentage of AI-authored lines vs. human-authored lines are *not* rewritten or deleted within 14 days (configurable via `--survival-days`).
- **AI Thrash Hotspots**: Flags files caught in repeated 48-hour AI rework loops so you know exactly where to tighten tests, specs, or `AGENTS.md` instructions.

<p align="center">
  <img src="assets/demo-terminal.svg" alt="git-ai-lens terminal output preview" width="760" />
</p>

---

## Quick Start

Requires **Python 3.9+** and **Git**. No `pip` dependencies, no API keys, no Docker.

```bash
# 1. Try the built-in multi-agent demo (takes < 1 second)
python -m git_ai_lens --demo

# 2. Analyze any local Git repository
python -m git_ai_lens /path/to/your/repo

# 3. Export a README SVG card + self-contained interactive HTML report
python -m git_ai_lens /path/to/your/repo --since "90 days ago" --svg assets/ai-lens-card.svg --html report.html
```

Or install directly from GitHub:

```bash
pip install git+https://github.com/Liuese0/git-ai-lens.git
```


Or install locally as a CLI command:

```bash
pip install -e .
git-ai-lens .
```

---

## How It Compares

| Capability | `git-ai-lens` | Static AI Slop Linters | Token / Cost Trackers |
| --- | :---: | :---: | :---: |
| Measures real Git **14-day code survival** (AI vs. Human) | Yes | No | No |
| Detects **48h AI thrash hotspots** (repeated rework loops) | Yes | No | No |
| Supports **8+ coding agents** via verified Git trailers | Yes | N/A | Partial |
| Generates **self-updating GitHub README SVG card** | Yes | Rarely | Partial |
| Exports **zero-CDN interactive HTML report** | Yes | Rarely | No |
| Ships as a portable **Agent Skill (`SKILL.md`)** | Yes | Rarely | No |
| **Zero runtime dependencies** & **100% offline** | Yes | Varies | No |

---

## Self-Updating README Card

Add a live AI Code Survival card to any repository's `README.md` with one command:

```bash
git-ai-lens --init-action
```

This creates `.github/workflows/ai-lens-badge.yml`, which refreshes `assets/ai-lens-card.svg` on every push to `main`. Then embed it in your `README.md`:

```markdown
![AI Code Survival](assets/ai-lens-card.svg)
```

Want a light theme card? Pass `--theme light`.

---

## Use as an Agent Skill

`git-ai-lens` includes a portable **Agent Skill** at [`skills/git-ai-lens/SKILL.md`](skills/git-ai-lens/SKILL.md) compatible with Claude Code, Gemini CLI, Cursor, Codex, and GitHub Copilot.

Copy `skills/git-ai-lens/` into `.agents/skills/` (project) or `~/.claude/skills/` (global), then ask your coding agent:

> *"Run `git-ai-lens` on this repo and inspect the top 3 AI thrash hotspots so we can add missing tests or `AGENTS.md` guardrails."*

---

## Supported Coding Agents

| Coding Agent | Verified Git Signals Detected |
| --- | --- |
| **Claude Code** | `Co-Authored-By: Claude`, `noreply@anthropic.com`, `Generated with Claude Code`, `claude[bot]` |
| **Cursor** | `Co-Authored-By: Cursor`, `cursoragent@cursor.com`, `Cursor Agent` |
| **GitHub Copilot** | `Co-Authored-By: Copilot`, `copilot@github.com`, `copilot-swe-agent` |
| **OpenAI Codex** | `Co-Authored-By: Codex`, `codex@openai.com`, `Generated with Codex` |
| **Gemini CLI** | `Co-Authored-By: Gemini`, `gemini-cli`, `gemini-code-assist` |
| **Aider** | `Co-Authored-By: aider`, `(aider)`, `aider@aider.chat` |
| **Devin** | `Co-Authored-By: Devin`, `devin-ai-integration`, `devin@cognition` |
| **Windsurf** | `Co-Authored-By: Windsurf`, `windsurf@codeium.com`, `cascade@codeium.com` |

Not seeing AI trailers in your repo yet? Print copy-pasteable team configs for Claude Code, VS Code Copilot, Cursor, and Aider:

```bash
git-ai-lens --setup-attribution
```

---

## Methodology & Honest Boundaries

- **Verified by default**: Only commits carrying explicit Git attribution metadata are counted as AI-authored. `git-ai-lens` never guesses or fabricates AI percentages.
- **Transparent opt-in heuristics (`--include-heuristics`)**: Unattributed high-velocity bursts (`+180` lines across `3+` files within 5 minutes, or `+450` lines across `6+` files) are reported separately as informational signals and only included in totals if you explicitly pass `--include-heuristics`.
- **Deterministic survival model**: Uses a chronological per-file line-cohort ledger built from `git log --numstat`. Deletions within `survival_days` of a recent addition reduce that cohort's surviving lines (LIFO), running in milliseconds even on large repositories without slow per-line `git blame` loops.
- **Zero telemetry**: Everything executes locally on your machine. Nothing is sent over the network.

---

## CLI Reference

```text
git-ai-lens [repo] [options]

  --since DATE          Limit commits after date (e.g. "90 days ago", "2026-01-01")
  --max-commits N       Analyze at most N non-merge commits
  --survival-days N     Code survival window in days (default: 14)
  --include-heuristics  Include unattributed high-velocity bursts in AI totals
  --svg PATH            Export GitHub README SVG card
  --theme dark|light    SVG card theme (default: dark)
  --html PATH           Export self-contained interactive HTML report
  --json                Output structured JSON to stdout
  --no-color            Disable ANSI colors
  --demo                Run on a realistic multi-agent sample repo
  --setup-attribution   Print project attribution configs for major coding agents
  --init-action         Create .github/workflows/ai-lens-badge.yml
  --version             Show version and exit
```

---

## Contributing & Community

Contributions, especially new coding agent detectors, survival-model improvements, and SVG themes, are very welcome! See [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md), and [SECURITY.md](SECURITY.md).

```bash
python -m unittest discover -s tests -v
```

If you find `git-ai-lens` useful, consider giving the repo a star so more developers can discover it.

## License

MIT — see [LICENSE](LICENSE).
