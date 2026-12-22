<p align="center">
  <img src="assets/logo.svg" alt="Extensions" width="420"/>
</p>

<p align="center">
  <a href="https://github.com/tpc-pascal/extensions/stargazers"><img src="https://img.shields.io/github/stars/tpc-pascal/extensions?label=Stars" alt="Stars"></a>
  <a href="https://github.com/tpc-pascal/extensions/actions/workflows/ci.yml"><img src="https://github.com/tpc-pascal/extensions/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License"></a>
</p>

Shared, platform-neutral extensions for AI agents and developer tools.

## Contents

| Category | Purpose |
| --- | --- |
| [`skills/`](skills/) | Reusable workflows and operating guidance |
| [`plugins/`](plugins/) | Host integrations and plugins |
| [`MCPs/`](MCPs/) | Model Context Protocol server definitions and integrations |
| [`mods/`](mods/) | Optional modifications and customizations |
| [`commands/`](commands/) | Reusable agent commands |
| [`prompts/`](prompts/) | Reusable agent prompts and instructions |

Each extension should be usable from any compatible platform. Platform-specific
launchers, aliases, permission files, or client glue belong outside the shared
extension itself.

## Installation

Copy or symlink the required extension into the host's standard extension
location. Read each extension's own README or `SKILL.md` for its usage and
prerequisites. Do not put credentials, tokens, private data, or local state in
this repository.

## Validation

Run the repository check with Python 3:

```bash
python3 scripts/check.py
```

It validates the category layout, `SKILL.md` frontmatter, relative Markdown
links, and the syntax of shipped Python and shell scripts. CI runs the same
check on every push and pull request. Each extension may also document its own
prerequisites and checks; confirm those run in a throwaway directory.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, validation steps, and
selected repository profiles. Participation is covered by the
[Code of Conduct](CODE_OF_CONDUCT.md).

Notable changes are recorded in [CHANGELOG.md](CHANGELOG.md).

## Security

For security concerns, see [SECURITY.md](SECURITY.md). Do not include
credentials or personal data in a report.

## License

[MIT](LICENSE) © tpc-pascal.
