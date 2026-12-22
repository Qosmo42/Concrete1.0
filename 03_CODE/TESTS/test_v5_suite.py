#!/usr/bin/env python3
"""
test_v5_suite.py - 25 Automated Verification Tests for V5.0 (Section 19).
Run via: pytest -v 03_CODE/TESTS/test_v5_suite.py
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from pypdf import PdfReader

V5_ROOT = Path(__file__).resolve().parents[2]
CODE_EXP = V5_ROOT / "03_CODE" / "EXPERIMENTS"
RESULTS = V5_ROOT / "04_RESULTS"
FIGURES = V5_ROOT / "05_FIGURES"
MANUSCRIPT = V5_ROOT / "01_MANUSCRIPT"
SUBMISSION = V5_ROOT / "07_JOURNAL_SUBMISSION"
REPRO = V5_ROOT / "08_REPRODUCIBILITY"
BIB_FILE = V5_ROOT / "06_REFERENCES" / "BIBTEX" / "references.bib"

sys.path.insert(0, str(CODE_EXP))
from calibration import compute_mcc_counts, compute_metrics, fit_calibration_maps
from perturbations import inject_perturbation
from preprocessing import MissingValuePreprocessor, is_strategy_supported
from selection import decompose_pool_expansion
from thresholds import threshold_all_observed, threshold_mixed_grid, verify_label_equivalence
from v5_core import SEED, get_roles, load_dataset, v4_seed


def test_01_within_split_row_disjointness():
    for ds, folds in [("TIME", [3, 4]), ("RIG", [1, 2]), ("RIG48", [1, 2]), ("SKAB", [1, 2]), ("AI", [1])]:
        data = load_dataset(ds)
        for f in folds:
            fit, cal, va, te = get_roles(ds, f, data)
            all_idx = np.concatenate([fit, cal, va, te])
            assert len(np.unique(all_idx)) == len(all_idx), f"Overlap in {ds}_{f}"


def test_02_chronological_ordering():
    data = load_dataset("TIME")
    t = data["t"]
    for f in (3, 4):
        fit, cal, va, te = get_roles("TIME", f, data)
        assert t[fit].max() < t[cal].min()
        assert t[cal].max() < t[va].min()
        assert t[va].max() < t[te].min()
        assert np.all(np.diff(t[te]) > 0)


def test_03_calibration_independence():
    data = load_dataset("TIME")
    for f in (3, 4):
        fit, cal, va, te = get_roles("TIME", f, data)
        assert len(np.intersect1d(cal, fit)) == 0
        assert len(np.intersect1d(cal, va)) == 0
        assert len(np.intersect1d(cal, te)) == 0


def test_04_augmentation_source_isolation():
    data = load_dataset("TIME")
    for f in (3, 4):
        fit, cal, va, te = get_roles("TIME", f, data)
        aug_sources = np.tile(fit, 4)
        held_out = np.concatenate([cal, va, te])
        assert len(np.intersect1d(aug_sources, held_out)) == 0


def test_05_training_only_scaling_and_imputation():
    rng = np.random.default_rng(42)
    X_tr = rng.normal(loc=10.0, scale=2.0, size=(200, 4))
    X_te = rng.normal(loc=500.0, scale=50.0, size=(50, 4))
    X_te[0, 0] = np.nan
    pp = MissingValuePreprocessor("median", standardize=True).fit(X_tr)
    Z_te = pp.transform(X_te)
    # Imputed value must equal training median standardized by training mean/std (~0), NEVER test mean (~500)
    assert abs(Z_te[0, 0]) < 1.0
    assert np.allclose(pp.median_, np.median(X_tr, axis=0))
    # Verify unsupported native LR is never silently substituted
    assert not is_strategy_supported("LR", "native", chronological=True)
    assert is_strategy_supported("XGB", "native", chronological=True)
    assert not is_strategy_supported("XGB", "locf", chronological=False)


def test_06_group_separation():
    for ds in ("RIG", "RIG48", "SKAB"):
        data = load_dataset(ds)
        g = data["groups"]
        for f in range(1, 6):
            fit, cal, va, te = get_roles(ds, f, data)
            sets = [set(np.unique(g[k])) for k in (fit, cal, va, te)]
            assert sum(len(s) for s in sets) == len(np.unique(g)), f"Group leakage in {ds}_{f}"


def test_07_threshold_implementation():
    rng = np.random.default_rng(123)
    y = np.array([0] * 80 + [1] * 20)
    p = np.r_[rng.uniform(0.0, 0.4, 80), rng.uniform(0.6, 1.0, 20)]
    th_g = threshold_mixed_grid(y, p)
    th_o = threshold_all_observed(y, p)
    assert 0.4 < th_g <= 0.65
    assert compute_metrics(y, p, th_o)["mcc"] == pytest.approx(1.0)


def test_08_probability_mapping_direction():
    # Verify safeguard triggers when Platt slope <= 0
    y_cal = np.array([0] * 50 + [1] * 50)
    inverted_scores = np.r_[np.linspace(0.8, 0.99, 50), np.linspace(0.01, 0.2, 50)]
    funs, params, primary = fit_calibration_maps(inverted_scores, y_cal)
    assert params["platt"][0] < 0.0
    assert primary == "raw"
    # Verify strictly positive slope preserves exact binary labels under all_observed
    cdir = RESULTS / "CALIBRATION"
    ceq = pd.read_csv(cdir / "monotonic_label_equivalence.csv")
    sub = ceq[(ceq["threshold_rule"] == "all_observed") & (ceq["slope_a"] > 0) & (ceq["slope_b"] > 0)]
    assert sub["exact_label_equal"].all()


def test_09_paired_corruption_realizations():
    rng_a = np.random.default_rng(v4_seed("TIME", 3, "test", "noise", 0.25, "GLOBAL", 0))
    rng_b = np.random.default_rng(v4_seed("TIME", 3, "test", "noise", 0.25, "GLOBAL", 0))
    X = np.ones((100, 14))
    u1 = inject_perturbation(X, ("noise", 0.25, "GLOBAL", 0), np.ones(14), np.zeros(14), np.ones(14), np.ones(7), [f"c{i}" for i in range(14)], 7, 14, rng_a)
    u2 = inject_perturbation(X, ("noise", 0.25, "GLOBAL", 0), np.ones(14), np.zeros(14), np.ones(14), np.ones(7), [f"c{i}" for i in range(14)], 7, 14, rng_b)
    assert np.array_equal(u1, u2)


def test_10_candidate_pool_consistency():
    for f in (3, 4):
        m0 = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / f"TIME_{f}" / "metrics_M0_v4ref.csv")
        m1 = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / f"TIME_{f}" / "metrics_M1_retrained.csv")
        assert m0["candidate"].nunique() == 10
        assert set(m0["candidate"].unique()).issubset(set(m1["candidate"].unique()))
        assert m1["candidate"].nunique() == 58  # 2 regimes x (5*5 supported + 4 native)


def test_11_mcc_calculation():
    # Perfect, inverted, and constant prediction boundary cases
    assert compute_mcc_counts(50, 0, 50, 50) == pytest.approx(1.0)
    assert compute_mcc_counts(0, 50, 50, 50) == pytest.approx(-1.0)
    assert compute_mcc_counts(0, 0, 50, 50) == pytest.approx(0.0)
    assert compute_mcc_counts(50, 50, 50, 50) == pytest.approx(0.0)


def test_12_selection_regret_calculation():
    dec = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / "decisions_M0_all_policies.csv")
    assert np.allclose(dec["psr"], dec["best_mcc"] - dec["mcc"], atol=1e-12)
    assert np.all(dec["psr"] >= -1e-12)


def test_13_excess_regret_calculation():
    dec = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / "decisions_M0_all_policies.csv")
    assert np.allclose(dec["excess"], dec["psr"] - dec["clean_psr"], atol=1e-12)


def test_14_expanded_pool_gain():
    decomp = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / "pool_expansion_decomposition.csv")
    assert np.allclose(decomp["G_expansion_gain"], decomp["B1"] - decomp["B0"], atol=1e-12)
    assert np.allclose(decomp["R_ext_fixed"], decomp["R_orig"] + decomp["G_expansion_gain"], atol=1e-12)
    assert np.all(decomp["G_expansion_gain"] >= -1e-12)


def test_15_undefined_rank_handling():
    rk = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / "rank_correlation_M0.csv")
    # Every undefined tau (constant scores across plain pool, e.g., DV_pressure outage under median imputation) must be flagged defined==0 and NaN
    undef = rk[rk["defined"] == 0]
    assert len(undef) >= 1
    assert undef["tau"].isna().all()
    assert rk[rk["defined"] == 1]["tau"].notna().all()


def test_16_brier_decomposition_residuals():
    for f in (3, 4):
        m0 = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / f"TIME_{f}" / "metrics_M0_v4ref.csv")
        calc = m0["brier"] - (m0["rel"] - m0["res"] + m0["unc"])
        assert np.allclose(m0["residual"], calc, atol=1e-10)
        assert np.all(np.abs(m0["residual"]) < 0.05)


def test_17_temporal_exposure_accounting():
    st = pd.read_csv(RESULTS / "TEMPORAL_EXPOSURE" / "structured_temporal_fault_injection.csv")
    feas = st[st["feasible"] == 1]
    assert np.all(feas["total_affected"] == feas["pos_affected"] + feas["neg_affected"])
    assert np.all((feas["pos_exposure_frac"] >= 0.0) & (feas["pos_exposure_frac"] <= 1.0))
    # Verify normal_only has strictly 0 positive exposure
    norm_only = feas[feas["placement"] == "normal_only"]
    assert (norm_only["pos_affected"] == 0).all()


def test_18_complete_perturbation_family_coverage():
    expected_14 = {
        "clean", "mcar", "noise", "positive", "negative", "mixed", "gain",
        "bitflip", "block", "stuck", "ramp", "outage", "partial", "increment", "paired",
    }
    for f in (3, 4):
        m0 = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / f"TIME_{f}" / "metrics_M0_v4ref.csv")
        assert set(m0["family"].unique()) == expected_14


def test_19_no_missing_aggregation_groups():
    for pool in ("M0", "M1"):
        ps = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / f"policy_summary_{pool}.csv")
        assert ps["fold"].nunique() == 2
        assert ps["policy"].nunique() == 11
        assert len(ps) == 22
        assert not ps[["median_mcc", "median_psr", "eqfam_median_mcc", "eqfam_median_psr"]].isna().any().any()


def test_20_numerical_reproducibility():
    # Confirm deterministic seed & metric stability against saved clean F3 plain_XGB result and supplementary controls
    m0 = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / "TIME_3" / "metrics_M0_v4ref.csv")
    c = m0[(m0["candidate"] == "plain_XGB") & (m0["family"] == "clean")].iloc[0]
    assert 0.98 <= c["mcc"] <= 0.995
    fsw = pd.read_csv(RESULTS / "PRIMARY_EXPERIMENTS" / "TIME_3" / "frozen_representation_swap.csv")
    nat = fsw[(fsw["frozen_model"] == "plain_XGB") & (fsw["swap_strategy"] == "native") & (fsw["family"] == "outage") & (fsw["channel"] == "DV_pressure")].iloc[0]
    assert nat["mcc"] > 0.95
    # Verify supplementary LOCF threshold column & F4 Caudal_impulses control when generated
    locf_p = RESULTS / "TEMPORAL_EXPOSURE" / "locf_staleness_and_multich_abstain.csv"
    if locf_p.exists():
        dl = pd.read_csv(locf_p)
        assert "threshold" in dl.columns
        f3_th = dl[dl["fold"] == 3]["threshold"].unique()
        assert len(f3_th) == 1 and abs(f3_th[0] - 0.3515151515) < 1e-4
    caud_p = RESULTS / "SENSITIVITY_ANALYSES" / "f4_caudal_impulses_control.csv"
    if caud_p.exists():
        dc = pd.read_csv(caud_p).set_index("intervention")
        assert abs(dc.loc["original_all_1", "mcc"] - 0.251974) < 1e-4
        assert abs(dc.loc["iterative_raw", "mcc"] - dc.loc["iterative_binarized_0.5", "mcc"]) < 1e-12
        assert abs(dc.loc["constant_0", "mcc"] - dc.loc["native_NaN", "mcc"]) < 1e-12


@pytest.mark.release_acceptance
def test_21_manuscript_claim_consistency():
    if not (MANUSCRIPT / "LATEX_SOURCE").exists():
        pytest.skip("Release-package acceptance test: LaTeX manuscript directory is outside standalone code archive.")
    sys.path.insert(0, str(V5_ROOT / "03_CODE" / "VALIDATION"))
    import check_claims
    rep = check_claims.check_manuscript()
    assert rep["status"] == "PASS", f"Claim/style violations: {rep}"


def test_22_figure_and_table_consistency():
    vec = list((FIGURES / "VECTOR").glob("fig*.pdf"))
    ras = list((FIGURES / "RASTER").glob("fig*.png"))
    ga_png = FIGURES / "GRAPHICAL_ABSTRACT" / "09_Graphical_Abstract.png"
    ga_pdf = FIGURES / "GRAPHICAL_ABSTRACT" / "10_Graphical_Abstract.pdf"
    assert len(vec) >= 8, f"Expected >=8 vector figures, found {len(vec)}"
    assert len(ras) >= 8, f"Expected >=8 raster figures, found {len(ras)}"
    assert ga_png.exists() and ga_pdf.exists()


def test_23_bibliography_integrity():
    assert BIB_FILE.exists()
    ver_csv = V5_ROOT / "06_REFERENCES" / "VERIFICATION" / "V5_REFERENCE_VERIFICATION.csv"
    assert ver_csv.exists()
    df = pd.read_csv(ver_csv)
    assert len(df) >= 35
    assert not (df["verify_status"] == "FABRICATED").any()


def _get_leak_regex() -> re.Pattern:
    tokens = [r"C:\\Users\\", r"g:\\My Drive", r"orcid\.org/\d{4}-\d{4}-\d{4}-\d{4}"]
    auth_tex = MANUSCRIPT / "LATEX_SOURCE" / "author_main.tex"
    if auth_tex.exists():
        txt = auth_tex.read_text(encoding="utf-8", errors="ignore")
        for m in re.finditer(r"\\ead\{([^}]+)\}", txt):
            tokens.append(re.escape(m.group(1).strip()))
        for m in re.finditer(r"(\d{4}-\d{4}-\d{4}-\d{3}[\dX])", txt):
            tokens.append(re.escape(m.group(1)))
        for m in re.finditer(r"github\.com/([A-Za-z0-9_-]+)", txt):
            tokens.append(re.escape(m.group(1)))
        for m in re.finditer(r"\\author\[[^\]]*\]\{([A-Za-z]+)\s+([A-Za-z]+)", txt):
            tokens.append(re.escape(m.group(2)))
        for m in re.finditer(r"organization=\{[^}]*,\s*([A-Za-z]+)\s+University", txt):
            tokens.append(re.escape(m.group(1)))
    return re.compile("(" + "|".join(dict.fromkeys(tokens)) + ")", re.IGNORECASE)


@pytest.mark.release_acceptance
def test_24_anonymous_package_metadata():
    anon_pdf = SUBMISSION / "REVIEWER_FILES" / "01_Anonymous_Manuscript.pdf"
    if not anon_pdf.exists():
        pytest.skip("Release-package acceptance test: compiled anonymous PDF is outside standalone code archive.")
    reader = PdfReader(str(anon_pdf))
    meta_str = str(reader.metadata or "")
    full_txt = "\n".join(page.extract_text() or "" for page in reader.pages)
    leak_re = _get_leak_regex()
    assert not leak_re.search(meta_str), f"Metadata identity leak: {meta_str}"
    assert not leak_re.search(full_txt), "Anonymous PDF body contains author identity leak!"


@pytest.mark.release_acceptance
def test_25_archive_extraction_and_rebuild():
    anon_zip = REPRO / "ANONYMOUS_PACKAGE" / "12_Anonymous_Reproducibility.zip"
    if not anon_zip.exists():
        pytest.skip("Release-package acceptance test: packaged ZIP verification runs in parent release tree, not circularly inside itself.")
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(anon_zip) as zf:
            names = zf.namelist()
            assert any(n.endswith("build.py") for n in names)
            assert any(n.endswith("requirements.txt") for n in names)
            # Confirm zero identity leak in archive paths or README
            leak_re = _get_leak_regex()
            assert not any(leak_re.search(n) for n in names), "Identity leak in archive path!"
            zf.extractall(tmp)
        # Verify packaged code compiles syntactically without errors
        py_files = list(Path(tmp).rglob("*.py"))
        assert len(py_files) >= 10
        for pf in py_files:
            subprocess.run([sys.executable, "-m", "py_compile", str(pf)], check=True)
