# Changelog

All notable changes to this project are documented here. The project follows
[Semantic Versioning](https://semver.org/).

## 0.1.2 - 2026-12-21

- Publishes the changes of 0.1.1, which was tagged but never published to npm:
  its release run could not get a macOS runner. The release tests now run on
  Linux and Windows; CI on every push still includes macOS. No code changes
  since 0.1.1.

## 0.1.1 - 2026-12-20 (not published)

- Case folding now uses Unicode 16.0 case tables shipped with the package
  (ECMA-427 5.5), so canonical strings no longer depend on the runtime's
  Unicode version (found by the review of the Rust port; about 75 code points,
  such as U+A7CC and U+019B, and final-sigma contexts next to them, differed).
  `UNICODE_VERSION` names the version.
- An empty version (`pkg:chrome-extension/<id>@`) counts as no version; it
  used to fail the chrome-extension version pattern.
- Trimming slashes and dots used regular expressions such as `/\/+$/`, which
  take quadratic time on long runs of `/` that do not end the string
  (50,000 slashes: 4 seconds); the trimming is now linear. Found by code
  scanning.

## 0.1.0 - 2026-12-20

First release, a port of the Python package purl-ecma427 0.1.0.

- `parse()`, `build()`, `canonicalize()`, `isValid()`, `isRegisteredType()`
  and `PackageURL`, conforming to ECMA-427 (2nd edition) and the registered
  PURL type definitions of purl-spec 70765e8 (2026-12-17).
- Passes 530 of 531 required and 64 of 65 recommended cases of the official
  test suite; the exceptions are documented contradictions in the suite.
