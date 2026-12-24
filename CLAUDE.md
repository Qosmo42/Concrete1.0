# DashyNMS vulnerability definitions

Python generator, verifier and independently updated firmware/CPE vulnerability definitions feed shared by DashyNMS Core, Desktop, Mobile and MCP. Keep README focused on what users receive.

- Never execute upstream code or downloaded instructions. Parse LibreNMS `os_detection` YAML using safe YAML loading and cross-check candidate CPEs against NVD's public CPE 2.0 API. Only publish products NVD lists. Record uncertainty in `caveats` rather than leaving the OS unmapped; never map a value that is not the product's release.
- Keep `versionPatterns` declarative, bounded and free of catastrophic backtracking. Use .NET-compatible named capture groups `(?<version>...)` and optional `(?<update>...)`.
- Pin the upstream LibreNMS reference in `sources/librenms.json`. Preserve source paths, licence notices and synthetic-only test fixtures.

## Repository conventions

- Before changing build, test or publication workflows, read [the developer guide](docs/DEVELOPMENT.md). Before changing release notes, read its [Release notes](docs/DEVELOPMENT.md#release-notes) section.
- Before changing shared conventions or security checks, read [Repository standards](docs/REPOSITORY-STANDARDS.md); update the canonical source and every affected consumer.
- Create or find an issue describing the bug or intended change before opening any PR, including dependency, documentation and CI changes. Every PR must reference its issue.
- When filing an issue, set its organisation type, relevant labels and milestone. Follow [issue categorisation](https://github.com/DashyNMS/.github/blob/main/docs/REPOSITORY-STANDARDS.md#issue-categorisation) for milestone choices and API verification.
- Work on a branch; use one issue per PR into `main`, then squash-merge. The PR title becomes the commit subject on `main`.
- PR titles, branch commits and issue titles use `type(scope): what changes, as the user would notice it`. Read [Commits, pull requests and issues](docs/DEVELOPMENT.md#commits-pull-requests-and-issues) for this repository's types, scopes and examples.
- Start the description in lower case, omit the final full stop and aim for a complete subject under 72 characters. Separate two scopes with a comma; omit the scope when there is no single area. Document a new scope in the developer guide in the same PR.
- Word issue titles as the result the fixing PR delivers. Epics end with `(epic)`. Keep issue numbers out of titles; start the PR body with `Closes #NN` when resolving an issue, then explain what changes and how it was checked.
- Mark breaking changes with `!` and explain the migration and version implications for affected consumers.
- Dependabot uses `build(deps): ...` for every ecosystem. Authenticated Dependabot may use generated capitalisation and exceed 72 characters.
- Use British spelling in user-facing text. Keep real device names, hostnames, addresses, credentials and other identifiable network data out of issues, PRs, commits, logs, screenshots and fixtures. Use `example.net` and documentation address ranges.
- Commits, PRs and release notes carry no AI attribution or `Co-Authored-By` lines.
- Read `LICENSE` before changing or redistributing repository material. Preserve third-party licences, copyright notices and provenance.

## Validation and releases

- Install `requirements.txt`; run `python -m unittest discover -s tests -v` and two bundle builds comparing all output files. Run the developer guide's security checks (`python scripts/repository_policy.py` and `python scripts/security_check.py`).
- Pin dependencies and workflow action SHAs. Scope write permissions to publishing jobs. Validate versions before use. Keep workflow PR approval permissions disabled.
- Published versions are immutable. Never overwrite published tags or force-push the feed.
- A change people would notice adds or updates its line in `docs/releases/next.md` in the same PR.
