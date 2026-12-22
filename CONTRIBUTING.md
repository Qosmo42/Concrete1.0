# Contributing to `git-ai-lens`

Thanks for your interest in improving `git-ai-lens`!

## Core Principles
1. **Zero runtime dependencies** — Standard library Python 3.9+ only. Keep installation instant and offline-safe.
2. **Evidence over guesswork** — Keep verified Git trailer detection strictly separate from opt-in heuristics.
3. **Fast on real repos** — Avoid slow per-line `git blame` loops on every commit.

## Adding a New Coding Agent Detector
1. Add the verified commit/author regex pattern in `git_ai_lens/detectors.py`.
2. Add a unit test case in `tests/test_analyzer.py`.
3. Update the Supported Coding Agents table in `README.md`.

## Running Tests
```bash
python -m unittest discover -s tests -v
```
