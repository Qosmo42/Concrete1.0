# Contributing

Fork the repository and open a focused pull request explaining the user-visible change. Keep runtime and development dependencies at zero and behavior deterministic. Add regression tests for non-trivial changes.

Run `npm test`, `npm run benchmark`, `node scripts/docs-snapshot.mjs --check`, and `npm pack --dry-run`. Preserve Node 18.3.0 compatibility and the existing script import restrictions. Do not add root Markdown files beyond the existing documented set.

When updating the package version, use `npm version` or update `package-lock.json` alongside `package.json`. Dependabot proposes weekly updates to pinned GitHub Actions and npm metadata; review the version comment and commit SHA together.

## Adding a rule or detector

Rule packs live in `rules/<lang>-slop.json`. Each pack has `language`, `editorial` (replacements, split connectives, rhetorical hooks) and `patterns`; every pattern needs a stable `id` such as `EN076` or `ID075` that is never reused, a `type` such as `SLOP_PHRASE` or `BORROWED_AUTHORITY`, a JavaScript regular expression `pattern`, and a one-sentence `fixInstruction`.

1. Add the fixture first: `evals/cases/pack-<lang>-<ID>.md` with a sentence that contains the phrase. `node tests/pack-fixtures-test.mjs` fails while the rule is missing and passes once it is added.
2. Add the rule to the pack. Keep additions to ten or twenty rules per PR; a new rule must not change a score on the existing corpus.
3. Do not duplicate a pattern or editorial entry across packs: `tests/test-runner.mjs` rejects exact duplicates between languages.
4. Regenerate the README rules table with `node scripts/docs-snapshot.mjs --write`, then run `npm test`.
5. Analyzer code changes belong in `scripts/core/` or `scripts/utils/`. Do not use wall-clock time or randomness; the determinism test runs the same document in two separate processes and compares the full JSON reports.

## Adding a language pack

Copy an existing pack in `rules/` to `rules/<lang>-slop.json`, set `language` to the ISO 639-1 code, and translate the editorial hints rather than the regex structure where the language needs different patterns (Indonesian, for example, adds nominalization and passive-voice rules). Add at least one fixture per new rule under `evals/cases/` and run `node tests/pack-fixtures-test.mjs` and `npm test`. The demo language list, README rules table, and locale metadata are generated or asserted by tests: run `node scripts/docs-snapshot.mjs --write` and fix any locale test that names the old pack count.

## Workflow pinning

Every action in `.github/workflows/*.yml` and in the composite `action.yml` must be pinned to a full 40-character commit SHA with the version in a trailing comment (`uses: actions/checkout@<sha> # v4.2.2`). `tests/supply-chain-test.mjs` checks this; a tag or branch reference fails CI. Keep `github/codeql-action` init and analyze on the same version.

## Commit style

Use a concise imperative subject, optionally with a scope: `fix(glob): skip dot-directories during wildcard expansion`, `test: add language pack fixture`, `docs: explain rule pack fields`. One logical change per pull request; do not mix a version bump with a behavior change.

## Security

The tool processes text locally and makes no network requests. See `SECURITY.md` in the repository root for the reporting scope, supported versions, and how to report a vulnerability through GitHub private vulnerability reporting: https://github.com/yanstd888/humanizer-lint/security/advisories/new

Do not open a public issue for a vulnerability.
