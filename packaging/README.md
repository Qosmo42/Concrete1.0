# Packaging

How the downloadable packages are built. GitHub Actions builds all of them (`.github/workflows/build.yml`) on free
GitHub-hosted runners, and `release.yml` attaches them to a GitHub Release with `SHA256SUMS.txt`. Every package
carries its own Python, so users never install Python or run developer scripts.

| Package | Built by | Runtime inside |
|---|---|---|
| `Deciplain-<version>-windows-x64-experimental-setup.exe` | `windows/build_bundle.py`, then Inno Setup 6.7.4 with `windows/deciplain.iss` | Python embeddable package from python.org, pinned by SHA-256 |
| `Deciplain-<version>-macos-<arm64\|x86_64>-experimental.dmg` | `macos/build_app.sh` (on macOS) | python-build-standalone, pinned by SHA-256 |
| `deciplain-<version>.tar.gz` | `tools/build_release.sh` | The system's Python; `install.sh` creates a private environment |

Shared helpers in `common/`:

- `stage_app.py` copies the application files into a package;
- `make_icons.py` makes the `.ico` and `.icns` icons from `brand/png`;
- `smoke_test.py` checks a built package with its own Python: diagnostics, then starting, checking and stopping the
  server.

`release_notes.py` writes the release notes from `CHANGELOG.md`.

The Windows installer and the macOS app are **not code-signed**. No paid certificate or Apple Developer ID is used.
The macOS app is ad-hoc signed only. Windows and macOS builds are labelled *experimental* in their file names and
release notes until they are verified on real desktops (see `docs/reference/platform-support.md`).

## Building locally

```sh
(cd frontend && npm ci && npm run build)                       # all packages need the built interface
python packaging/windows/build_bundle.py . build/win           # Windows folder (runs on Windows or Linux)
iscc /DAppVersion=$(cat VERSION) /DBundleDir=build\win\Deciplain packaging\windows\deciplain.iss   # on Windows
sh packaging/macos/build_app.sh . dist arm64 "$(cat VERSION)"  # on a Mac
```
