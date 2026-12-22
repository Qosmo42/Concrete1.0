# Contributing

Thanks for helping. Small, focused PRs land fastest.

## Setup

```bash
git clone https://github.com/badu10m-code/karaoke-captions.git
cd karaoke-captions
python -m venv .venv && . .venv/bin/activate
pip install -e .[dev]
pytest
```

## Before you open a PR

- `pytest` passes.
- New behaviour has a test (parsers and ASS output are easy to test; keep
  ffmpeg-touching code thin).
- One feature or fix per PR.
- No vendored fonts or binaries.

## Reporting bugs

Open an issue with the template. Always include: your OS, ffmpeg version
(`ffmpeg -version`), the exact command, and the SRT snippet if it is a
timing issue.
