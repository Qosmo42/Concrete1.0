# Project Realignment

A Codex plugin for reviewing software projects after many rounds of development. It helps you decide which requirements still matter, where complexity has accumulated, and which changes are worth making.

**A general review is read-only.** You get a prioritized plan in chat. Implementation starts only when you explicitly request it. A healthy project can come back with no recommended changes.

[Install](#install) · [Choose a review](#choose-a-review) · [Contribute](CONTRIBUTING.md) · [Validate](evaluations/README.md) · [Changelog](CHANGELOG.md) · [Privacy](PRIVACY.md)

## Install

You need Git and a Codex CLI with `codex plugin` support. The plugin uses Markdown instructions and requires no additional server, API key, or Python environment.

Clone the repository where you want to keep it. Run the following from a terminal.

```sh
git clone https://github.com/RareLight/project-realignment.git
cd project-realignment
codex plugin marketplace add "$PWD"
codex plugin add rl-project-realignment@rl-local
codex plugin list --marketplace rl-local --json
```

Look for `rl-project-realignment@rl-local` with `installed` and `enabled` both set to `true`. Open a fresh Codex chat **in the project you want to review** and select **Project Realignment**.

The local marketplace tracks the checkout directory. Keep it in place. If you move it, repeat the marketplace and installation commands from its new location. The `rl-local` and `rl-` identifiers preserve compatibility with earlier installations.

## Try a review

Start with one workflow you know well. For example, a team has added retries in a network client and again in the calling application. Each layer looks reasonable on its own. Together, they might make nine requests against a three-request budget.

> Review our refresh workflow from the user action through the provider call. Check which retry guarantees we actually need. Rank the smallest worthwhile changes and tell me how to verify them. Keep this read-only.

The coordinator can clarify requirements, trace the design, plan remediation, implement authorized changes, and verify the outcome. It skips stages you've already settled. It should explain what to preserve, which decisions need your input, and how to check whether a change helped.

## Choose a review

| Choose this skill | When you want to know |
| --- | --- |
| [Project Realignment](plugin/skills/rl-project-realignment/SKILL.md) | What should we tackle first across scope, architecture, and code? |
| [Domain & Scope](plugin/skills/rl-invariant-scope-review/SKILL.md) | What must the product support? Which assumptions are unconfirmed? |
| [Architecture Review](plugin/skills/rl-architecture-review/SKILL.md) | Would a simpler design reduce the cost of future changes? |
| [Code Review](plugin/skills/rl-code-review/SKILL.md) | What could break in this implementation or patch? Which tests are missing? |

**Resuming a plan?** Select the coordinator explicitly. In [activation testing](evaluations/reports/v0.3.1.md), Codex sometimes treated a request to resume remediation as a direct coding task. Give it the plan and the precise boundary for edits.

```text
$rl-project-realignment:rl-project-realignment
Implement only step 1 of PLAN.md. Preserve the public API, run the regression
tests, and verify the expected improvement. Leave other steps untouched.
```

## Update or remove

To update, run these commands from your original checkout. Codex installs a separate copy, so repeat the install step after pulling changes.

```sh
git pull --ff-only
codex plugin add rl-project-realignment@rl-local
codex plugin list --marketplace rl-local --json
```

To uninstall the plugin, run `codex plugin remove rl-project-realignment@rl-local`. If this is the only plugin you use from this marketplace, you can also run `codex plugin marketplace remove rl-local`. Your checkout stays intact.

## Contribute

See the [engineering principles and style guide](CONTRIBUTING.md) and [validation instructions](evaluations/README.md). Reports of incorrect skill selection, unnecessary rewrites, and missed constraints are especially helpful. Share a small anonymized example and the outcome you expected.

## License

Copyright © 2026 RareLight. Licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).
