# Contributing to Agentguard

Thank you for helping make AI coding agents safer for everyone!

## Development Setup

```bash
python -m pip install -e ".[dev]"
pytest -v
```

## Guidelines

1. Keep code small, readable, and Python 3.10+ compatible.
2. **Never run truly destructive commands on your machine.** Always use `agentguard check` (dry-run mode) or `pytest` in a temporary directory.
3. Every new or modified default rule must include at least **5 dangerous** and **5 safe** test cases in `tests/test_checker.py`.
4. Avoid heavy frontend frameworks—the dashboard stays one plain HTML file with vanilla JavaScript and CSS.

## Looking for a First Task?

Check [`docs/good-first-issues.md`](docs/good-first-issues.md) for beginner-friendly issues.
