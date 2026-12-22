# Sensor Degradation, Missing-Value Handling and Model-Selection Regret in Industrial Fault-State Classification (Code & Experimental Results Archive)

**Author:** Ercan Erkalkan, PhD (Vocational School of Technical Sciences, Marmara University, Istanbul, Türkiye; ORCID: `0000-0001-9259-7112`)  
**Release:** `v5.0.0` (21 December 2026)  
**Scope:** Executable experimental codebase, data-preparation and checksum provenance scripts, automated verification tests, and complete numerical experimental results (`04_RESULTS/`). Manuscript text, LaTeX sources, and journal submission documents are intentionally excluded from this repository.

## Archive Contents
- `03_CODE/DATA_PREPARATION/`: Deterministic, idempotent OS-independent LF (`\n`) data reconstruction for UCI MetroPT-3 (`prepare.py`), UCI Condition Monitoring of Hydraulic Systems, SKAB pinned to commit `b2c0d46c2971dcbfe71e26087b6d231998bb91c2` (`prepare_skab.py`), and AI4I 2020.
- `03_CODE/EXPERIMENTS/` & `03_CODE/ANALYSIS/`: Complete modular pipeline covering **1,274 core model fits** (`EXP-01` through `EXP-10`) plus **37 supplementary control/audit fits** (`EXP-11`, total **1,311 verified fits**):
  - Frozen representation swaps vs. 58 retrained missing-value pipelines (`median`, `mean`, `native`, `median_ind`, `locf`, `iterative`, `abstain`) and exact pool-expansion decomposition (`R_ext = R_orig + G_fz`).
  - Physical sensor distributions, `H1 -0.266 bar` support-violation and clipping/state/fixed-unit/$d_j$ sensitivity audits, F3-F4 operating-condition shift baselines, and the F4 `Caudal_impulses` constant digital channel control.
  - Gap-aware temporal fault injection (6 placements x 5 durations, 10 min to 6 h), 14-channel simultaneous outage with LOCF staleness caps and abstention, and strictly causal online gap-resetting alarm confirmation.
  - Probability calibration (4 mappings x 6 validation-only threshold rules, `B=10/15/20` reliability triples, exact predicted-label equivalence verification).
  - Multi-seed uncertainty separation (10 training seeds x 20 common-random-number perturbation draws crossed two-way random-effects ANOVA + 10-seed frozen swap).
  - Multi-system benchmarks: UCI Hydraulic Systems (144-group vs. non-target 48-group + stability stratification), 34-run SKAB water-circulation loop, and AI4I 2020.
- `03_CODE/VISUALIZATION/`: Deterministic matplotlib scripts (`figures.py`, `graphical.py`) regenerating all plots directly from `04_RESULTS/`.
- `03_CODE/VALIDATION/` & `03_CODE/TESTS/`: Single-command driver (`build.py`), invariant verification (`verify.py`), clean-directory rerun harness (`fresh_rerun_check.py`), and standalone `pytest` unit test suite (`test_v5_suite.py`).
- `04_RESULTS/`: Complete verified CSV/JSON result ledgers and machine-readable evidence ledger (`V5_EVIDENCE_LEDGER.json`).
- `00_CURRENT_STATE/V5_EXPERIMENT_STATUS.csv`: Execution log and module-by-module fit inventory.
- `02_DATA/`: Dataset provenance (`DATA_PROVENANCE.md`), upstream licenses (`LICENSE_DATA.md`), and raw download instructions (`RAW_DATA_INSTRUCTIONS.md`).

## Quick Start

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 1. Reconstruct checksummed public datasets (set V5_RAW_CACHE_DIR if offline) and verify all invariants + standalone tests:
python 03_CODE/DATA_PREPARATION/prepare.py
python 03_CODE/DATA_PREPARATION/prepare_skab.py
python 03_CODE/VALIDATION/verify.py
pytest -v -m "not release_acceptance" 03_CODE/TESTS/test_v5_suite.py

# 2. Re-run aggregation, statistics, and deterministic plots from bundled 04_RESULTS/:
python 03_CODE/VALIDATION/build.py --reports-only

# 3. Full end-to-end reproduction from public UCI / SKAB archives:
python 03_CODE/VALIDATION/build.py --full --workers 4
```

## Public Dataset Provenance
1. **UCI MetroPT-3 Air Compressor Dataset:** https://doi.org/10.24432/C5VW3R (CC BY 4.0)
2. **UCI Condition Monitoring of Hydraulic Systems:** https://doi.org/10.24432/C5CW21 (CC BY 4.0)
3. **Skoltech Anomaly Benchmark (SKAB):** https://doi.org/10.34740/KAGGLE/DSV/1693952 (GPL-3.0, pinned commit `b2c0d46c2971dcbfe71e26087b6d231998bb91c2`)
4. **UCI AI4I 2020 Predictive Maintenance Dataset:** https://doi.org/10.24432/C5HS5C (CC BY 4.0)

## Versioning & Archival Integrity
- Historical release `v4.1.0` remains preserved in Git history and on Zenodo at https://doi.org/10.5281/zenodo.25460009 (Concept DOI: https://doi.org/10.5281/zenodo.25460008).
- Release `v5.0.0` archives only the updated experimental code, verification suite, data provenance, and numerical results (excluding manuscript files).

## License
- Code and scripts: MIT License (`LICENSE`).
- Datasets: Governed by original upstream licenses (`02_DATA/LICENSES/LICENSE_DATA.md`).
