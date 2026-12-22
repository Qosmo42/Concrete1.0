---
layout: default
title: Installation
nav_order: 2
---

# Installation

You need an agent that supports Agent Skills. To change settings, the agent needs access to the intended Mac. A local shell handles some operations. Others require a desktop session with UI controls or your participation. A hosted agent without that access can still explain the steps.

## With the Skills CLI

Use Node.js and [the Skills CLI](https://github.com/vercel-labs/skills). The first command lists both skills. The second installs the main skill for your account and prompts for agents.

```sh
npx skills add JohannesBertens/macos-skills --list
npx skills add JohannesBertens/macos-skills --skill macos -g
```

To add the optional dock skill, run `npx skills add JohannesBertens/macos-skills --skill macos-displaylink -g`. To install both together for Codex, Claude Code and GitHub Copilot, use the following command.

```sh
npx skills add JohannesBertens/macos-skills --skill macos macos-displaylink -a codex claude-code github-copilot --copy -g
```

For one project, run the command from that project and omit `-g`. To install local changes use `.` as the source from a checkout. Review prompts before overwriting an existing skill.

## Manual installation

Copy the entire `skills/macos/` folder to **one** supported location for that client. For Codex, check that `~/.agents/skills/macos/` contains `SKILL.md`, `references/`, `scripts/` and `assets/`. For DisplayLink copy the full `skills/macos-displaylink/` folder alongside it.

| Agent | Personal | Inside a project |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills/) | `~/.agents/skills/` | `.agents/skills/` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `~/.claude/skills/` | `.claude/skills/` |
| [GitHub Copilot](https://docs.github.com/en/copilot/concepts/customizations/agent-skills) | `~/.agents/skills/` or `~/.copilot/skills/` | `.agents/skills/` or `.github/skills/` |

Codex and Copilot can share one copy. For another compatible client, use its documented skills directory. The repository's AGENTS.md files guide contributors and are unnecessary for installation.

## Check, update or remove

Upgrading from the earlier split layout? Verify the new package, then retire only the superseded individual capability copies (keep `macos-displaylink`) from this repository to avoid duplicate matches. Preserve local edits.

Start a fresh session. Ask “Use macos to list the saved display timers. Make no changes.” A desktop may report only AC power. If the agent cannot inspect the Mac, expect a clear limitation and a local check you can run.

- List personal CLI installations with `npx skills list -g`.
- To update a copied installation, review the updated checkout and repeat the original install. Preserve any local edits first.
- Remove a single CLI installation with `npx skills remove macos -g`. For manual copies, remove just the matching skill folder. Check whether another client shares it first. Omit `-g` for project installs.
- Removing instructions leaves previously applied settings intact. Use the restore steps from the original session to revert them.
