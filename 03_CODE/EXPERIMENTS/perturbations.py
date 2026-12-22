#!/usr/bin/env python3
"""
perturbations.py - V5.0 Sensor Degradation & Gap-Aware Temporal Fault Injection.

Includes:
  1. Exact V4 14-family perturbation schedule and injector (100% backward compatible).
  2. Physical sensor stress variants (Section 7):
     - Unclipped vs training-support-clipped offsets
     - Operating-state-conditioned offsets (e.g. COMP==0 loaded vs COMP==1 unloaded)
     - Fixed physical-unit offsets (bar, deg C, A)
     - Empirical increment sensitivity (quantiles 90/95/99; max_dt 30/60/120/300 s)
  3. Gap-aware temporal fault injection (Section 9):
     - 6 placements: random, onset_aligned, pre_onset, centered, normal_only, partial_overlap
     - 5 durations: 10m, 30m, 1h, 3h, 6h (600, 1800, 3600, 10800, 21600 s)
     - Single-channel vs simultaneous multichannel
     - Full exposure & telemetry-gap accounting without silent truncation
"""
from __future__ import annotations

from typing import Any, Iterator

import numpy as np


def v4_schedule(
    cols: list[str],
    n_analog: int,
    n_perturb_cols: int,
    temporal: bool,
    probes: bool = False,
    stochastic_reps: int = 5,
    include_outage_probes: bool = False,
) -> Iterator[tuple[str, float, str, int]]:
    """
    Generate perturbation schedule tuples: (family, level, channel, rep).
    Matches V4 exactly when stochastic_reps=5 and include_outage_probes=False.
    """
    pcols = cols[:n_perturb_cols]
    if probes:
        for fam, s in [
            ("clean", 0),
            ("noise", 0.15),
            ("positive", 0.5),
            ("negative", 0.5),
            ("mcar", 0.15),
        ]:
            yield fam, s, "GLOBAL", 0
        if include_outage_probes:
            for col in pcols:
                yield "outage", 1, col, 0
        return

    yield "clean", 0, "GLOBAL", 0
    for fam, levels, reps in [
        ("mcar", [0.1, 0.2, 0.3, 0.4], stochastic_reps),
        ("noise", [0.1, 0.25, 0.5], stochastic_reps),
        ("positive", [0.5, 1, 2], 1),
        ("negative", [0.5, 1, 2], 1),
        ("mixed", [0.5, 1, 2], stochastic_reps),
        ("gain", [-0.25, -0.1, 0.1, 0.25], 1),
        ("bitflip", [0.05, 0.1, 0.2], stochastic_reps),
        ("block", [600, 3600, 21600], stochastic_reps),
        ("stuck", [600, 3600, 21600], stochastic_reps),
        ("ramp", [0.5, 1, 2], 1),
    ]:
        if fam == "bitflip" and n_perturb_cols == n_analog:
            continue
        if fam in ("block", "stuck", "ramp") and not temporal:
            continue
        for s in levels:
            for r in range(reps):
                yield fam, s, "GLOBAL", r

    for col in pcols:
        yield "outage", 1, col, 0
    for col in pcols[:n_analog]:
        for s in [-2, -1, 1, 2]:
            yield "partial", s, col, 0
    if temporal and "Oil_temperature" in pcols and "DV_pressure" in pcols:
        for col in pcols[:n_analog]:
            for s in [-1, 1]:
                yield "increment", s, col, 0
        for s in [-1, 1]:
            yield "paired", s, "Oil_temperature+DV_pressure", 0


def compute_empirical_increments(
    X_fit: np.ndarray,
    y_fit: np.ndarray,
    t_fit: np.ndarray,
    n_analog: int,
    n_perturb_cols: int,
    max_dt: int = 120,
    quantile: float = 0.95,
) -> tuple[np.ndarray, int]:
    """
    Compute empirical physical increments d_j from consecutive retained healthy fitting
    observations separated by at most max_dt seconds with unchanged digital state.
    """
    dt_arr = np.diff(t_fit)
    pairs = (dt_arr <= max_dt) & (y_fit[1:] == 0) & (y_fit[:-1] == 0)
    if n_perturb_cols > n_analog:
        pairs = pairs & (np.diff(X_fit[:, n_analog:n_perturb_cols], axis=0) == 0).all(axis=1)
    n_pairs = int(pairs.sum())
    if n_pairs == 0:
        return np.zeros(n_analog, dtype=np.float64), 0
    inc = np.quantile(np.abs(np.diff(X_fit[:, :n_analog], axis=0)[pairs]), quantile, axis=0)
    return inc.astype(np.float64), n_pairs


def inject_perturbation(
    X: np.ndarray,
    cs: tuple[str, float, str, int],
    sd: np.ndarray,
    med: np.ndarray,
    q90: np.ndarray,
    inc: np.ndarray,
    cols: list[str],
    n_analog: int,
    n_perturb_cols: int,
    rng: np.random.Generator,
    t: np.ndarray | None = None,
    run_ids: np.ndarray | None = None,
) -> np.ndarray:
    """
    Apply sensor perturbation cs = (fam, level, sensor, rep).
    Exact V4 parity on MetroPT-3, Hydraulic Rig, AI4I; supports within-run temporal
    block/stuck/ramp injection for SKAB when run_ids is supplied.
    """
    fam, s, sensor, _rep = cs
    u = X.copy()
    n = len(u)
    d = n_perturb_cols
    if fam == "clean":
        return u
    if fam == "mcar":
        u[:, :d][rng.random((n, d)) < s] = np.nan
    elif fam == "noise":
        u[:, :n_analog] += rng.normal(size=(n, n_analog)) * sd[:n_analog] * s
    elif fam in ("positive", "negative", "mixed"):
        sign: Any = 1 if fam == "positive" else -1
        if fam == "mixed":
            sign = rng.choice([-1, 1], n_analog)
            if abs(int(sign.sum())) == n_analog:
                sign[0] *= -1
        u[:, :n_analog] += sign * s * sd[:n_analog]
    elif fam == "gain":
        u[:, :n_analog] += s * (X[:, :n_analog] - med[:n_analog])
    elif fam == "bitflip":
        bits = u[:, n_analog:d]
        m = rng.random(bits.shape) < s
        bits[m] = 1.0 - bits[m]
    elif fam == "outage":
        u[:, cols.index(sensor)] = np.nan
    elif fam in ("partial", "paired", "increment"):
        for col in sensor.split("+"):
            j = cols.index(col)
            u[:, j] += s * (inc[j] if fam == "increment" else sd[j])
    elif fam in ("block", "stuck"):
        assert t is not None
        if run_ids is None:
            assert np.all(np.diff(t) > 0)
            for j in range(d if fam == "block" else n_analog):
                elig = t[t <= t[-1] - s]
                if len(elig) == 0:
                    continue
                start = rng.choice(elig)
                idx = (t >= start) & (t < start + s)
                u[idx, j] = np.nan if fam == "block" else q90[j]
        else:
            # Within-run temporal block/stuck injection (for SKAB multi-run test sets)
            for r_id in np.unique(run_ids):
                rmask = np.flatnonzero(run_ids == r_id)
                tr = t[rmask]
                dur = min(float(s), float(tr[-1] - tr[0]) * 0.5)
                if dur <= 0:
                    continue
                elig = tr[tr <= tr[-1] - dur]
                if len(elig) == 0:
                    continue
                for j in range(d if fam == "block" else n_analog):
                    start = rng.choice(elig)
                    sub = rmask[(tr >= start) & (tr < start + dur)]
                    u[sub, j] = np.nan if fam == "block" else q90[j]
    elif fam == "ramp":
        assert t is not None
        if run_ids is None:
            u[:, :n_analog] += s * sd[:n_analog] * ((t - t[0]) / max(1.0, float(t[-1] - t[0])))[:, None]
        else:
            for r_id in np.unique(run_ids):
                rmask = np.flatnonzero(run_ids == r_id)
                tr = t[rmask]
                span = max(1.0, float(tr[-1] - tr[0]))
                u[rmask, :n_analog] += s * sd[:n_analog] * ((tr - tr[0]) / span)[:, None]
    else:
        raise ValueError(f"Unknown perturbation family: {fam}")
    return u


def apply_physical_offset_variant(
    X: np.ndarray,
    channel_idx: int,
    delta: float,
    variant: str,
    fit_min: float,
    fit_max: float,
    comp_col: np.ndarray | None = None,
) -> np.ndarray:
    """
    Apply controlled physical offset variants (Section 7):
      - unrestricted: raw X[:, j] + delta
      - clipped_train_support: clip(X[:, j] + delta, fit_min, fit_max)
      - state_loaded_only: apply delta only when COMP == 0 (loaded)
      - state_unloaded_only: apply delta only when COMP == 1 (unloaded)
    """
    u = X.copy()
    if variant == "unrestricted":
        u[:, channel_idx] = u[:, channel_idx] + delta
    elif variant == "clipped_train_support":
        u[:, channel_idx] = np.clip(u[:, channel_idx] + delta, fit_min, fit_max)
    elif variant == "state_loaded_only":
        assert comp_col is not None
        mask = comp_col == 0
        u[mask, channel_idx] = u[mask, channel_idx] + delta
    elif variant == "state_unloaded_only":
        assert comp_col is not None
        mask = comp_col == 1
        u[mask, channel_idx] = u[mask, channel_idx] + delta
    else:
        raise ValueError(f"Unknown physical offset variant: {variant}")
    return u


def compute_temporal_window_spec(
    t: np.ndarray,
    y: np.ndarray,
    placement: str,
    duration_s: int,
    rng: np.random.Generator | None = None,
) -> dict[str, Any]:
    """
    Construct a gap-aware temporal intervention window [start_s, end_s) without silent truncation.
    Placements:
      A. random          - uniform over timestamps t <= t[-1] - duration_s
      B. onset_aligned   - begins at recorded failure onset (first positive timestamp)
      C. pre_onset       - begins duration_s/2 before recorded failure onset
      D. centered        - centered on failure window midpoint
      E. normal_only     - placed strictly within normal operation before failure onset
      F. partial_overlap - overlaps first 25% of duration with fault onset (starts 0.75*dur before onset)
    """
    pos_idx = np.flatnonzero(y == 1)
    assert len(pos_idx) > 0
    t_start = int(t[0])
    t_end = int(t[-1])
    t_onset = int(t[pos_idx[0]])
    t_fend = int(t[pos_idx[-1]])
    t_fmid = (t_onset + t_fend) // 2

    if placement == "random":
        assert rng is not None
        elig = t[t <= t_end - duration_s]
        if len(elig) == 0:
            return {"feasible": False, "reason": "window_exceeds_test_span"}
        w_start = int(rng.choice(elig))
    elif placement == "onset_aligned":
        w_start = t_onset
    elif placement == "pre_onset":
        w_start = t_onset - duration_s // 2
    elif placement == "centered":
        w_start = t_fmid - duration_s // 2
    elif placement == "normal_only":
        # Strictly before failure onset with at least 60s buffer before onset
        latest_end = t_onset - 60
        if latest_end - duration_s < t_start:
            return {"feasible": False, "reason": "insufficient_normal_prefix"}
        if rng is not None:
            elig = t[(t >= t_start) & (t <= latest_end - duration_s)]
            if len(elig) == 0:
                return {"feasible": False, "reason": "no_normal_start_timestamps"}
            w_start = int(rng.choice(elig))
        else:
            w_start = (t_start + latest_end - duration_s) // 2
    elif placement == "partial_overlap":
        w_start = t_onset - int(round(0.75 * duration_s))
    else:
        raise ValueError(f"Unknown placement: {placement}")

    w_end = w_start + duration_s
    # Never silently truncate. Check exact boundary feasibility
    if w_start < t_start or w_end > t_end:
        return {
            "feasible": False,
            "reason": f"out_of_bounds:[{w_start},{w_end}]_vs_[{t_start},{t_end}]",
            "w_start": w_start,
            "w_end": w_end,
        }

    mask = (t >= w_start) & (t < w_end)
    idx = np.flatnonzero(mask)
    n_aff = int(len(idx))
    pos_aff = int(y[idx].sum()) if n_aff > 0 else 0
    neg_aff = n_aff - pos_aff
    P_tot = int(y.sum())
    N_tot = int(len(y) - P_tot)

    if n_aff >= 2:
        diffs = np.diff(t[idx])
        max_gap = int(diffs.max())
        n_gaps_60 = int((diffs > 60).sum())
        actual_elapsed = int(t[idx[-1]] - t[idx[0]])
    elif n_aff == 1:
        max_gap = 0
        n_gaps_60 = 0
        actual_elapsed = 0
    else:
        max_gap = duration_s
        n_gaps_60 = 1
        actual_elapsed = 0

    return {
        "feasible": True,
        "reason": "ok",
        "w_start": w_start,
        "w_end": w_end,
        "mask": mask,
        "total_affected": n_aff,
        "pos_affected": pos_aff,
        "neg_affected": neg_aff,
        "pos_exposure_frac": float(pos_aff / max(1, P_tot)),
        "neg_exposure_frac": float(neg_aff / max(1, N_tot)),
        "overall_exposure_frac": float(n_aff / max(1, len(y))),
        "actual_elapsed_s": actual_elapsed,
        "max_internal_gap_s": max_gap,
        "n_gaps_gt_60s": n_gaps_60,
        "entirely_in_gap": bool(n_aff == 0),
    }
