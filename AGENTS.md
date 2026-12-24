# AGENTS.md: VagaXcore Engineering & Local Assistant Guide

## Overview

**VagaXcore** (*Vaga Score · Vagas Core*) is a local-first, ATS-aware job scout targeting **Ubuntu 24.04** and **Windows 11** via `uv`.

- **Code, docstrings, comments, tests, commits, and this file:** English.
- **Web UI and primary `README.md`:** Brazilian Portuguese (`pt-BR`), with English mirror `README.en.md`.
- **`CHANGELOG.md`:** `pt-BR`, because the release notes come from it and are read by the people who use the app.
- **Positioning rule:** VagaXcore's Fit score (0–100) is *transparent local ATS-aware triage* evaluating the **job for the candidate**. **Never** describe it as an official ATS simulator, guarantee of passing proprietary ATS algorithms, or punitive candidate score.
- **Ethical rule:** Never implement mass auto-apply, dishonest keyword stuffing, or logged-in cookie scrapers (`li_at`).

## Architecture

- `src/vagaxcore/core/`: cross-platform primitives (`platform_utils.py`, `_respawn.py`, `storage.py` with `filelock`, `config.py`, `cache.py`, `applications.py`, `location_tiers.py`, `runtime.py`, `freshness.py`, `source_health.py`, `funnel_calibration.py`, `query_catalog.py`, `scheduler.py`).
- `src/vagaxcore/scoring/`: `semantic.py`, `scorer.py`, and level-parameterized `fit_engine.py` (`junior`, `internship`, `mid`).
- `src/vagaxcore/sources/`: no-login public collectors (`gupy`, `solides`, `quickin`, `indeed`, `glassdoor`, `catho`, `linkedin_public`, `programathor`, `trampos`, `meuhome`, optional BYOK `linkedin_posts`), plus `modality.py` and `employer_page.py`.
- `src/vagaxcore/onboarding/`: deterministic CV text/PDF parser and hybrid CLI wizard (`vxcore init`).
- `src/vagaxcore/pipeline.py`: decoupled collect -> deduplicate -> modality -> filter -> freshness -> score -> health -> render pipeline.
- `src/vagaxcore/web/`: hardened Flask server (`server.py`), static JS/CSS, and 4 autonomous PT-BR Jinja2 templates (`hoje`, `vagas`, `candidaturas`, `mercado`).
- `packs/tech-br.yml`: curated PT/EN Tech pack (Backend, Frontend, Fullstack, Mobile, Cloud/DevOps, Data/AI, QA, Security).
- `examples/tech-junior/` & `examples/tech-estagio/`: fictional reference configurations and test fixtures.

## Key Commands

```bash
uv sync --extra dev
uv run ruff check src tests
uv run pytest -v
uv run vxcore init --pack tech-br --non-interactive --data-dir /tmp/vagaxcore-check
uv run vxcore doctor --data-dir /tmp/vagaxcore-check
uv run vxcore run --rerender --no-open --data-dir /tmp/vagaxcore-check
uv run vxcore schedule install --dry-run --data-dir /tmp/vagaxcore-check
```

## Cross-Platform & Security Conventions

- Always specify `encoding="utf-8"` on file reads/writes.
- Always use `vagaxcore.core.platform_utils.atomic_write_text` / `atomic_replace` for persistence.
- Always use `vagaxcore.core.storage.locked` (`filelock`) instead of `fcntl.flock`.
- Never use `shell=True`, `sh -c`, `hashlib.md5`, or `hashlib.sha1`.
- Never commit `data/`, `.env`, or any personal/candidate data.
- Keep Jinja2 `autoescape=True` and escape raw job HTML before highlighting terms.
- When assisting a user locally with their own `data/candidate_profile.yml`, only add skills/evidence truthfully supported by the user's real experience.
- Versions follow SemVer. Before 1.0.0, a new feature or an incompatible change raises the middle number (0.6.1 to 0.7.0); a release with only fixes raises the last one (0.6.1 to 0.6.2).
- Every commit created by an AI agent must include its `Co-authored-by:` trailer after a blank line.
