# Contributing

Thanks for helping! Please:
1. Open an issue describing the change (bug, new data source, new analysis).
2. Keep scripts runnable from `pipeline/` and idempotent (re-running must not corrupt outputs).
3. Never commit data, credentials or personal paths — run `python tools/check_secrets.py` before pushing.
4. For analysis changes, state which results change and why, and keep the caveats about causal claims.
