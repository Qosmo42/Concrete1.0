# Contributing to Project Realignment

Start with a concrete review that went wrong. A good issue includes a short request, the relevant project constraint, what Codex did, and the decision you expected. Include the plugin version and whether you selected a skill explicitly. Remove secrets, private code, personal paths and identifying data.

## Engineering principles

- **Start with the user's workflow.** Distinguish an actual commitment from behavior inherited from a previous implementation. Code, tests and documentation can share the same mistaken assumption.
- **Demonstrate the cost.** Trace a realistic failure or future change. Compare keeping the design, making a local fix and consolidating responsibilities. Include migration, compatibility, maintenance and verification costs.
- **Protect necessary complexity.** Explain what a proposed removal would lose. Unexplained mechanisms need investigation. Missing structure can be as costly as excessive abstraction.
- **Respect the scope of the request.** Review read-only by default. Agreement about product behavior does not authorize edits. Keep unrelated changes separate.
- **Define success before changing anything.** Identify a check that could prove the recommendation wrong. Report actual observations, unresolved decisions and verification gaps.

## Where changes belong

| Path | Responsibility |
| --- | --- |
| [Marketplace](.agents/plugins/marketplace.json) | Registers the installable directory relative to the repository root |
| [Plugin manifest](plugin/.codex-plugin/plugin.json) | Stable identity, version, display text and starter prompts |
| `plugin/skills/<name>/` | One skill's `SKILL.md` and `agents/openai.yaml` |
| [Evaluations](evaluations/README.md) | Fixtures, evaluation runner, scoring guide, release checks and reports |
| [Changelog](CHANGELOG.md) | Changes users and maintainers need to know about |

Codex copies only `plugin/`. Keep runtime links inside it. Edit the source files in this checkout. Local Codex cache files are replaced during installation.

## Style requirements

- Write direct, concrete instructions. State the decision a reviewer must make, the evidence to examine and the condition for stopping. Avoid generic expertise claims, exhaustive checklists and arbitrary quotas.
- Put activation criteria in the skill description. Separate adjacent use cases with a specific example when they overlap. Keep `name`, folder names and existing invocation identifiers stable.
- Keep stage selection, authorization, handoffs and the final report in the coordinator. Put specialist reasoning in the skill that owns it. Each specialist must still work independently.
- Favor a short revision to an existing instruction over a new section. Explain meaningful prompt growth in the pull request. Word counts help spot drift and carry no hard budget.
- Use plain Markdown, descriptive relative links, UTF-8 and LF line endings. Keep YAML metadata and user-facing names consistent. Use runnable examples with synthetic data.
- Keep evaluation tooling compatible with Python 3.9+. Use four-space indentation, descriptive names and standard-library facilities where practical. Keep checks local and isolate writable tests in temporary copies.

## Submit a change

1. Fork the repository, clone your fork and create a focused branch from `main`.
2. Reproduce the problem. For a prompt change, add or adapt a small case that distinguishes the intended judgment from a plausible mistake. Keep the answer key outside the fixture.
3. Make the smallest change that resolves the issue. Preserve the documented user-facing behavior and existing IDs unless a migration is part of the proposal.
4. Follow the [validation guide](evaluations/README.md). Run the relevant activation or behavior cases in fresh sessions. Inspect the diff for accidental fixture edits and private data. Keep scratch output under `evaluations/runs/` or outside the checkout.
5. Open a pull request describing the problem, tradeoffs, evidence before and after, changed prompt lengths and checks you could not run. Include an anonymized reproduction for any remaining failure.

## Prepare a release

Use one version for the plugin. Change the [manifest](plugin/.codex-plugin/plugin.json) and add the matching heading at the top of the [changelog](CHANGELOG.md). Use a patch increment for compatible fixes, a minor increment for new capabilities and a major increment for incompatible workflows. When changing a published prompt, bump the version before running release validation so the previous count record stays intact.

Run the release checks in a clean checkout, install the candidate and compare the installed files. Once the content is final, record the word counts and save a reviewed evaluation report. Preserve earlier reports and distinguish the first result from any retest. Documentation-only changes outside the installed package can use the current version.
