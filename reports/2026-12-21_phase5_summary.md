# Phase 5 Summary — Release Engineering (`phase-5-release-engineering`)

**Date:** 2026-12-21
**Branch:** `phase-5-release-engineering` (branched from `phase-4-privacy-hardening` @ `795b110`)
**Developer PC Specs:** `12th Gen Intel(R) Core(TM) i7-12700H` (14 cores / 20 logical), `16788791296` bytes (~15.64 GiB / 16 GB) RAM, `Microsoft Windows 11 Home Single Language (10.0.26300)`

---

## 1. Commits on `phase-5-release-engineering`

1. `75217c8` — `build(P5.2): single-source version 0.2.0 across pyproject.toml, app, spec, and installer`
2. `965a25b` — `refactor(P5.3): unify FallbackReason StrEnum, tighten exception catches, and surface session error counter`
3. `ecd8290` — `refactor(F21): eliminate all radon D/E/F complexity functions, extract UI controller, split LLM tests, enforce radon gate in CI`
4. `4319d1f` — `build(P5.1): harden occi.spec bundle, add SignTool support, and verify frozen OCCI.exe`
5. `96a5bc2` — `docs(P5.5): add ARCHITECTURE.md, CHANGELOG.md 0.2.0, and update README`
6. `54ad2fb` — `docs(P5.5): align firewall rule name in README and installer doc`

---

## 2. Deliverables Completed (`P5.1`–`P5.5`)

- **`P5.1` (PyInstaller bundle, Inno Setup SignTool, Clean-PC checklist):**
  - Hardened `occi.spec` exclusions (`tools`, `tests`, `pytest`, `coverage`, `mypy`, `ruff`, `black`, `bandit`, `pip_audit`, `radon`).
  - Added optional `#ifdef SignToolName` Authenticode signing configuration to `installer/occi.iss`.
  - `[Measured]` Built clean bundle via `.\.venv\Scripts\pyinstaller.exe --noconfirm --clean occi.spec`: `dist\OCCI\OCCI.exe` (`1,932,979,277` bytes = `1,843.43 MB`, `48` files in `dist\OCCI\_internal\licenses\`, `0` leaked dev directories).
  - `[Measured]` Launched `dist\OCCI\OCCI.exe --check-only` via `Start-Process -Wait -PassThru`: `ExitCode=0`, verified offline guard (`allow_loopback=False`) and manifest (`Verified 31 model file(s)` in `%LOCALAPPDATA%\OCCI\logs\occi.log`).
  - `[Not measured]` Inno Setup 6 (`ISCC.exe=False`), Authenticode signing (`signtool=False`), and clean offline Windows VM run (documented in [reports/2026-12-21_installer_clean_pc.md](2026-12-21_installer_clean_pc.md)).
- **`P5.2` (Single-sourced version `0.2.0`):** Unified version string across `pyproject.toml`, `occi/__init__.py`, `app.py --version` (`OCCI 0.2.0`), `MainWindow`, `occi.spec`, and `installer/occi.iss` (`MyAppVersion`).
- **`P5.3` (Error & fallback observability):** Unified `FallbackReason(StrEnum)` across `occi/events.py` and `occi/system/timing.py`, tightened exception catches, and added `MainWindow._session_error_count` status bar indicator.
- **`P5.4` (Complexity reduction & CI gate, `F21`):** Eliminated all `15` `radon` D/E/F complexity blocks (currently `[Measured]` `0` blocks at grade D or worse across `593` blocks; average complexity `A (4.26)`), extracted `SuggestionPresentationController` (`occi/ui/suggestion_controller.py`), split LLM pipeline tests into `tests/test_number_grounding.py` and `tests/test_llm_eval_checks.py`, and enforced `radon cc occi app.py -n D --total-average` in `.github/workflows/ci.yml`.
- **`P5.5` (Documentation):** Created [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md), [CHANGELOG.md](../CHANGELOG.md) (`0.2.0`), and updated [README.md](../README.md) with CI status badge, current verification commands, and measured-vs-target hardware honesty table.

---

## 3. Phase 5 Verification Gate (`[Measured]` at `54ad2fb`)

- `.\.venv\Scripts\pytest.exe -q`: **281 passed** (`25.88s`, exit `0`)
- `.\.venv\Scripts\coverage.exe run -m pytest -m "not needs_model and not needs_audio" -q`: **280 passed, 1 deselected** (`26.54s`, exit `0`)
- `.\.venv\Scripts\python.exe tools\check_coverage.py`: **86.50%** total `occi/` (`min 85.0%`), **`offline_guard.py` 92.09%** (`min 90.0%`), **`redact.py` 93.24%** (`min 90.0%`)
- `.\.venv\Scripts\python.exe tools\verify_offline.py`: **0 violations** across `52` files in `occi/` + `app.py`
- `.\.venv\Scripts\python.exe tools\lint_packs.py`: **56 cards across 4 packs**, `0` approved reply issues, `0` structural errors, `21` draft cards
- `.\.venv\Scripts\mypy.exe occi app.py`: **Success: no issues found in 52 source files**
- `.\.venv\Scripts\ruff.exe check app.py occi tools tests`: **All checks passed!**
- `.\.venv\Scripts\black.exe --check app.py occi tools tests`: **97 files would be left unchanged.**
- `.\.venv\Scripts\radon.exe cc occi app.py -n D --total-average`: **593 blocks analyzed, Average A (4.26), 0 D/E/F findings**
- `.\.venv\Scripts\bandit.exe -r occi app.py -q`: **exit `0`** (verified at `96a5bc2`)
- `.\.venv\Scripts\pip-audit.exe --progress-spinner off`: **No known vulnerabilities found** (verified at `96a5bc2`)
