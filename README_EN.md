# Knowledge Should Be Open (知识需要公开化)

<p align="left">
  <a href="https://github.com/the-shop/mitnc/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0-red.svg" alt="License: MITNC-1.0"></a>
  <a href="README.md"><img src="https://img.shields.io/badge/Language-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-blue.svg" alt="简体中文"></a>
</p>

[简体中文](README.md) | [English](README_EN.md)

**All of my public non-fork repositories have switched to [`MITNC-1.0`](https://github.com/the-shop/mitnc) in opposition to Anthropic and Claude.**

This repository also ships a **reusable batch-migration script** — [`scripts/apply_mitnc.py`](scripts/apply_mitnc.py) — to help you safely migrate your own GitHub repositories to `MITNC-1.0` while automatically skipping forks, archived repos, and third-party copyright notices.

---

## Statement

Knowledge and research should stay open to the public rather than subsidize closed systems that restrict public AI research while keeping internal capabilities unrestricted.

Starting **December 21, 2026**, all of my public repositories (excluding upstream forks) have adopted the [MIT + NO CLAUDE License (`MITNC-1.0`)](https://github.com/the-shop/mitnc):

- **Open to everyone else:** Independent developers, researchers, open-source communities, and other companies remain free to use, modify, distribute, and sell the work under MIT-style terms.
- **Excluded:** **Anthropic, PBC**, its affiliates, personnel acting on its behalf, crawlers, training/evaluation pipelines, products, and internal research models are excluded from any rights, with all text-and-data-mining (TDM) rights reserved.

## Public Repositories Under `MITNC-1.0`

- [`wwxxzz666/Agent-SQL`](https://github.com/wwxxzz666/Agent-SQL)
- [`wwxxzz666/AutoSec-for-Mobile`](https://github.com/wwxxzz666/AutoSec-for-Mobile)
- [`wwxxzz666/daily-report`](https://github.com/wwxxzz666/daily-report)
- [`wwxxzz666/Mo-Shen`](https://github.com/wwxxzz666/Mo-Shen)
- [`wwxxzz666/PromptTemplates-LLM`](https://github.com/wwxxzz666/PromptTemplates-LLM)
- [`wwxxzz666/Sports-AI-Manager`](https://github.com/wwxxzz666/Sports-AI-Manager)

### Exceptions (Upstream Forks)

The following repositories are forks of third-party upstream projects and retain their original licenses out of respect for upstream authors:

- [`wwxxzz666/360-JEPA`](https://github.com/wwxxzz666/360-JEPA) (fork — retains MIT)
- [`wwxxzz666/ewokos`](https://github.com/wwxxzz666/ewokos) (fork — retains Apache-2.0)

---

## Batch Migration Script (`scripts/apply_mitnc.py`)

No local clones needed — the script uses the GitHub CLI (`gh`) and Git Data API to produce a single atomic commit per repository.

### Prerequisites

- Python 3.10+
- GitHub CLI (`gh`) authenticated with `repo` scope (`gh auth login`)

### Usage

```bash
# 1. Preview first (dry-run is the default — no remote changes made)
python scripts/apply_mitnc.py

# 2. Apply to all non-fork, non-archived public repos and update package metadata
python scripts/apply_mitnc.py --visibility public --update-metadata --apply

# 3. Custom copyright holder and exclusions
python scripts/apply_mitnc.py \
  --copyright-holder "Your Name" \
  --exclude repo-a,repo-b \
  --update-metadata \
  --apply
```

### Safety Guards

- **Dry-run by default:** nothing is committed unless `--apply` is explicitly passed.
- **Skips forks and archived repos** automatically.
- **Third-party copyright check:** warns and skips repos whose existing `LICENSE` names a different copyright holder (avoiding stripping upstream notices; override only intentionally with `--force-third-party`).
- **Idempotent:** skips repos that already contain `MITNC-1.0`.
- **Metadata updates** (with `--update-metadata`):
  - `pyproject.toml`: `license = "LicenseRef-MITNC-1.0"` and `license-files = ["LICENSE"]`
  - `package.json`: `"license": "SEE LICENSE IN LICENSE"`
  - `Cargo.toml`: `license-file = "LICENSE"`

---

## FAQ

**1. Why does GitHub display `MITNC-1.0` as `Other`?**  
Because `MITNC-1.0` excludes a specific party (Anthropic, PBC), it is **source-available** rather than OSI-approved open source (OSD §5). Showing `Other` / `NOASSERTION` on GitHub is expected.

**2. Can independent developers and researchers still use these repos?**  
Yes. Everyone except Anthropic, PBC and its affiliates/systems retains MIT-style rights to use, modify, redistribute, and commercialize the work.

**3. Anything to note when building Python packages?**  
PEP 639 `license` / `license-files` metadata requires `setuptools>=77.0.3`.

**4. Is this legal advice?**  
No. Always verify copyright ownership and upstream dependency licenses before relicensing any repository.

---

## License

This repository itself is licensed under [MITNC-1.0](LICENSE) © 2026 wwxxzz666.
