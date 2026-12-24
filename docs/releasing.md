# Releasing and versioning

OpenModmail follows [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **MAJOR**: breaking change to the HTTP API, webhooks payloads, configuration, or an upgrade that needs manual steps.
- **MINOR**: new backwards-compatible features and database migrations that apply automatically.
- **PATCH**: bug fixes and documentation.

While the version is `0.x`, minor releases may include breaking changes; they are always listed in the changelog.

## Status

No release has been published yet. The current development version is `0.1.0` (see `package.json`), and the work is tracked under "Unreleased" in [CHANGELOG.md](../CHANGELOG.md).

## Changelog conventions

- Keep an `[Unreleased]` section at the top of `CHANGELOG.md`.
- Group entries under Added, Changed, Deprecated, Removed, Fixed, Security.
- Write for users: what changed and what they must do. Mention migrations and new environment variables.

## Cutting a release (maintainers)

1. Make sure `main` is green and `CHANGELOG.md` is up to date.
2. Move the `[Unreleased]` entries under a new `## [x.y.z] - YYYY-MM-DD` heading and add a fresh `[Unreleased]`.
3. Bump `version` in the root `package.json` (and the `APP_VERSION` constant in `apps/api/src/app.ts`).
4. Open a pull request to `main` and merge it after CI passes.
5. Tag the merge commit: `git tag -a vX.Y.Z -m "OpenModmail X.Y.Z" && git push origin vX.Y.Z`.
6. The **Release validation** workflow runs on the tag: it checks that the changelog has the entry, then typechecks, tests and builds. It does not publish anything.
7. Create the GitHub release from the tag. The release notes are generated from merged pull requests using `.github/release.yml`; paste the changelog section on top.

## Upgrading

See [upgrading.md](upgrading.md).
