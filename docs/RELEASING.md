# Releasing Frosted Fluorite

Frosted Fluorite is published at
[andy10115/frosted-fluorite](https://github.com/andy10115/frosted-fluorite).

## Preparing a release

1. Update the package and lockfile version, Preferences version label and
   compatibility/diagnostic report versions together.
2. Update the changelog and add a release note at
   `docs/releases/v<version>.md`.
3. Run the full build, both test suites, and packaging script.
4. Verify the ZIP has the correct plugin name and version, the canonical
   repository field, and its SHA-256 checksum.

## Publishing

Choose one method:

- Push the corresponding version tag (for example, `v0.5.20`).
- Push the version-bump commit directly to `main` with the explicit
  `[release]` marker in its commit message. After the build and tests succeed,
  Actions creates the version tag and release at that exact commit. This
  avoids a separate manual tagging step; existing tags are never reused
  by this route.

Ordinary pushes to `main` and pull requests build and test only. The release
workflow attaches the Decky ZIP and SHA-256 checksum and uses the prepared
release notes if present.

Keep the ZIP structure unchanged so Decky recognizes the installed plugin.
If publishing manually, attach the packaged Decky ZIP and checksum, not the
automatically generated GitHub source archive. Do not commit `node_modules/`,
`dist/`, or `release/`.

## Showcase media

The documentation media are not distributed in the Decky installer.
The screenshots are resized WebP copies of the supplied captures. The
walkthrough is a 1080p H.264/AAC MP4, with an embedded GitHub video attachment
and a repository MP4 fallback. Review screenshots and recordings for
personal account or device information before public release.
