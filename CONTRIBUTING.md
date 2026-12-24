# Contributing to Deciplain

Thank you for helping. This page explains how to set up a development copy, what the tests need, and what a change
must keep true.

## Development setup (Linux)

```sh
python3 -m venv --system-site-packages .venv      # system site packages: the distribution's python3-dbus
.venv/bin/python -m pip install -r requirements.txt
(cd frontend && npm ci && npm run build)
.venv/bin/python -m backend.doctor
.venv/bin/python -m backend.orchestrator_launcher  # or --no-browser
```

Interface work: `npm run dev` in `frontend/` serves the interface with hot reload; the API still comes from the local
server. Run `npm run build` before running the tests, because some tests check the built files.

## Tests

```sh
.venv/bin/python -m unittest discover -s tests
```

The tests are deterministic and offline: they use local stand-in servers and synthetic data
(`tests/synthetic_fixtures.py`). They need no AI provider, no key, no account, no Notion and no network. They do need
`git` and a working bubblewrap sandbox, as on a normal desktop. Where unprivileged user namespaces are blocked (most
containers; Ubuntu's AppArmor default) many sandbox tests fail instead of skipping, because they check that Deciplain
refuses to run anything unsandboxed. Continuous integration (`.github/workflows/ci.yml`) enables the namespaces on its
runner, runs a privacy scan and the tests on Python 3.11, 3.12 and 3.13, and builds the release archive.

Never add a test that calls a real provider, needs a key or costs money.

## What every change must keep true

- **No limits on the user.** No usage limits, budgets, message limits, spending caps or recurring payment prompts.
  Provider choice stays open: any OpenAI-compatible or Anthropic-compatible address, keys optional where the provider
  needs none. Never switch a user from a free model to a paid one, and never invent a price.
- **Permissions stay narrow.** Execution needs the user's signed permission; a provider, model or folder change must
  never widen an existing permission. Do not weaken the session, step-up, trusted-device or sandbox checks to make a
  feature work.
- **Keys stay bound.** A key is only sent to the address it was saved for; never log, export or display one.
- **Honest reporting.** Do not report a check as a successful run, or an estimate as a reported cost.
- **Internal identifiers.** The internal role ids `luna` and `sol`, and the `luna-sol-*` identifiers listed in
  `tests/test_deciplain_branding.py`, are part of stored data and signatures; renaming them breaks existing
  installations. Public text uses Guide and Architect (`integration/role_names.py`, `frontend/src/roleNames.ts`).

## Pull requests

- Keep a change focused, and say what it changes and how you tested it.
- Add or update tests for behaviour you change.
- Run `python3 tools/export_public_tree.py --scan .` before you push: it finds personal paths, e-mail addresses and
  secret-looking values.
- Contributions are accepted under the Apache License 2.0 (see `LICENSE`), the license of the project.
- The name and logo are covered by `TRADEMARKS.md`, not by the code license.

## Reporting problems

Bugs and ideas: open an issue with what you did, what happened, what you expected, and the output of
`deciplain doctor` (it contains no keys). Remove anything private before posting.

Security problems: do not open a public issue; follow `SECURITY.md`.
