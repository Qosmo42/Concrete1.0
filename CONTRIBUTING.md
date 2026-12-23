# Contributing

Thanks for your interest. This is a small, personal project (v0.x); contributions are welcome but reviewed on a best-effort basis.

## Before you start
- Open an **issue** first for anything non-trivial (new skill, new check, new visual in the template).
- Read `docs/limitations.md`: it says what is verified and what is not. A contribution must not claim more than it can prove.
- Read `AGENTS.md` (the rules the orchestrator follows) and `docs/architecture.md`.

## Ground rules
1. **Read-only on the source model.** Nothing may write to a user's model or report. Output always goes to a new folder.
2. **No real data, no customer names, no corporate paths or connection strings** in code, docs, tests or examples. Use the synthetic model in `examples/synthetic-model/`.
3. **Evidence over claims.** Every check in the tester carries an evidence class (`static`, `tmdl-parser`, `cli-validate`, `dax-source`, `dax-generated`, `not-run`). Never report a visual as rendered or a file as opening in Desktop unless a person confirmed it.
4. **Deterministic transformations only.** PBIR/TMDL edits are made by scripts, not by hand-written JSON. Generated ids must stay deterministic (re-running gives identical files).
5. Standard library only (Python 3.12); no new runtime dependencies without discussion.

## Development
```powershell
python tests/make_synthetic_model.py
python -m unittest discover -s tests -v
```
Some tests need the `powerbi-report-author` CLI (they are skipped without it) and some checks need Power BI Desktop (reported as "not run", never as a failure).
Keep output paths **short** (e.g. `C:\Users\<you>\pbv-poc\<name>`): long paths break PBIR/TMDL.

## Before you open a pull request
- Tests pass: `python -m unittest discover -s tests`.
- If you add behaviour, add a test, and a **negative** case if it is a safety guard.
- Update `docs/limitations.md` if you change what is verified.
- Fill in the pull request template, including a short summary **in your own words**.

## Versioning
Semantic versioning (`MAJOR.MINOR.PATCH`), see `docs/releasing.md`. The version lives in `scripts/pbv/__init__.py` and is mirrored in `CHANGELOG.md`.

## Conduct
By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
