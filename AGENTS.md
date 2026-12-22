# Working on macos-skills

This repository publishes standalone instructions for agents that help people operate their own Macs. Treat examples and fixtures as documentation. Editing or testing a skill does not authorize applying its examples to the contributor's machine.

## Start here

1. Read [README.md](README.md) for user promises and [RESEARCH.md](RESEARCH.md) for provenance and gaps. Inspect the current working tree and preserve unrelated edits.
2. Follow [skills/AGENTS.md](skills/AGENTS.md) for skill authoring and [tests/AGENTS.md](tests/AGENTS.md) for validation. Instructions in a narrower directory refine this guide.
3. Prefer expanding one capability over adding another skill entry point. Keep the public catalog, research evidence and scenario matrix aligned with changed behavior.
4. Distinguish a source edit from installing, publishing or changing a Mac. Keep testing inside a disposable workspace. Avoid credentials, private paths, device IDs, screenshots of personal data and raw settings dumps.

## Review checklist

- Check official documentation for version-sensitive controls. Verify command syntax against the target Mac's manual where possible. Record what you observed and which conditions remain untested.
- Check every relative link and run `uv run tests/check.py` from the root. Alternatively use `python3 tests/check.py` with Python 3.9+ and PyYAML 6. The test itself needs no network. A first dependency install may.
- Run `npx skills add . --list` with a reviewed CLI. Expect `macos` and `macos-displaylink`. Use a temporary project for installation checks.
- Review one realistic request, a denied-access case and a rollback case per changed guide. Distinguish simulated behavior from a verified live outcome in the handoff.

## Release boundaries

The distribution unit is a single folder under skills/. Never require these contributor files at runtime. Keep host-specific metadata optional. Check licensing and ownership before release. Leave publishing, tagging and installation in real agent profiles to separately authorized work.
