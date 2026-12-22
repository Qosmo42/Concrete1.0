# Contributing

Keep the local path usable with stock Python. Preserve the separation between preparation, optional paid transport and offline export. Never run live billable requests in tests.

## Reproduce a change

Use Python 3.11 or later and FFmpeg on PATH. Work in a virtual environment. From the repository root run

```sh
python -B -X utf8 -m unittest discover -s tests -v
python -m cue_direct demo ../smoke
```

After editing the template or samples, regenerate the checked-in `demo.html` from the checkout with `python -B -m cue_direct.demo`. Open that file locally. It references the recordings in `cue_direct/samples/`. Optional browser tests need [Playwright](https://playwright.dev/python/docs/intro), Chromium and a build of FFmpeg with libvpx.

```sh
python -m pip install playwright
python -m playwright install chromium
python -B tests/browser_smoke.py chromium
```

The repository uses a public file allowlist in `.gitignore`. Add a narrow exception for intentional new source files. Run `git status` and inspect the complete patch. Use synthetic recordings and fictional cues in tests. Include a reproducer, expected behavior and a regression test with a change. Do not attach jobs, user recordings, API keys or account information.

## Check a source distribution

Use a fresh checkout. Build dependencies may need network access.

```sh
python -m pip install build twine ruff
ruff check cue_direct cue_direct.py tests
python -m build
python -m twine check --strict dist/*
```

Install the wheel in a clean environment, leave the checkout and run `cue-direct doctor` and `cue-direct demo --english`. Check the wheel and source archive against the review template and the exact [credited sample set](cue_direct/samples/CREDITS.md). Reject unlisted recordings, private jobs and credentials. Open the demo offline, switch clips and verify both tracks before updating the screenshot. See [the test workflow](.github/workflows/ci.yml) for the platform matrix.

Contributions are made under the project's [MIT license](LICENSE).
