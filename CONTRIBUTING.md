# Contributing to Snapthyr

Reproduce issues with temporary files. Strip names, paths, secrets and customer data from logs. Use the [private reporting process](SECURITY.md) for security issues.

Use Python 3.14 in a fresh virtual environment. From the repository root run

```sh
python -m pip install -c requirements-lock.txt -r requirements-dev.txt ruff==0.17.8
python -m pip check
ruff check .
ruff format --check .
node --check snapthyr/static/app.js
python -m pytest -q
```

For a change to backup or recovery, add a regression test covering failures. Check that earlier points remain accessible and failures cannot overwrite existing data. Keep CI offline from cloud services. Use `python tests/benchmark.py --help` to inspect the local benchmark.

## Windows release checklist

1. On Windows x64 use a clean environment with the locked runtime dependencies, PyInstaller 6.22.3 and setuptools. Run `python tools/build_windows.py`. Verify the ZIP and SHA-256 file under `dist`. Review the included third-party notices.
2. Run the extracted executable with a new `--home` path. Check that the catalogue starts empty, then test first-run MFA, backup of a temporary folder, version comparison and a restore from the replica.
3. Export a kit. Unlock it on a clean workspace without the original catalogue and compare its contents with the original input. Verify a wrong key fails and an existing output cannot be overwritten.
4. Review the staged file list for sensitive data, check dependency advisories and confirm CI results on the exact release commit. Document deployment gaps in the release notes.

Submit only changes you have the right to contribute under the [project license](LICENSE.md). Keep third-party attribution with the relevant files.
