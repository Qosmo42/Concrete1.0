"""Attribution setup guide & GitHub Actions workflow generator."""

from __future__ import annotations

from pathlib import Path

SETUP_GUIDE_TEXT = """
Enable Verified AI Attribution in Your Coding Agents
====================================================
Commit these project-level config files so your team gets accurate,
verified git-ai-lens reports across every developer machine:

1. Claude Code  ->  .claude/settings.json
-----------------------------------------
{
  "attribution": {
    "commit": "Co-Authored-By: Claude <noreply@anthropic.com>",
    "pr": "Generated with Claude Code"
  }
}

2. GitHub Copilot (VS Code 1.110+)  ->  .vscode/settings.json
-------------------------------------------------------------
{
  "git.addAICoAuthor": "all"
}

3. Cursor  ->  Settings -> Git
------------------------------
Keep "Attribute commits to Cursor" enabled (adds:
  Co-Authored-By: Cursor <cursoragent@cursor.com>).

4. Aider  ->  .aider.conf.yml
-----------------------------
attribute-co-authored-by: true

5. Auto-update your README SVG card on every push
-------------------------------------------------
Run:
  git-ai-lens --init-action
""".strip()

GITHUB_ACTION_YAML = """name: Update AI Code Survival Card

on:
  push:
    branches: [main, master]
  schedule:
    - cron: "0 0 * * 1"
  workflow_dispatch:

permissions:
  contents: write

jobs:
  update-ai-lens:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - uses: actions/setup-python@v5
        with:
          python-version: "3.11"

      - name: Generate git-ai-lens SVG card
        run: |
          pip install --quiet git+https://github.com/Liuese0/git-ai-lens.git
          python -m git_ai_lens --svg assets/ai-lens-card.svg --theme dark

      - name: Commit updated SVG card
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          git add assets/ai-lens-card.svg
          git diff --cached --quiet || git commit -m "chore: update git-ai-lens README card"
          git push
"""


def write_github_action(repo_root: Path) -> Path:
    target = repo_root / ".github" / "workflows" / "ai-lens-badge.yml"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(GITHUB_ACTION_YAML, encoding="utf-8")
    return target
