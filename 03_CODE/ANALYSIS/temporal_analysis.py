#!/usr/bin/env python3
"""
temporal_analysis.py - EXP-05 (Gap-Aware Temporal Fault Injection) and
EXP-09 (Episode-Level Operational Diagnostics).

Covers Sections 9 and 13:
  - Raw MetroPT-3 telemetry gap audit in F3 and F4 test & positive windows.
  - Reconstruction of V4 random-placement temporal blocks/stuck-at exposure audit.
  - Structured gap-aware temporal fault injection:
      6 placements: random (5 reps), onset_aligned, pre_onset, centered, normal_only (3 reps), partial_overlap
      5 durations:  10m (600s), 30m (1800s), 1h (3600s), 3h (10800s), 6h (21600s)
      2 fault types: missing_block (NaN), stuck_q90
      Single-channel (DV_pressure, H1, TP2, Oil_temperature) vs simultaneous multichannel (ALL_14 / ALL_7)
      Evaluated across median imputation, native NaN routing, and causal LOCF.
      Never silently truncates; logs feasibility, exposure fractions, internal gaps, and entirely-in-gap flags.
      Explicitly labels onset-aligned/centered interventions as retrospective stress tests.
  - Episode-level operational diagnostics on continuous follow-up chronological predictions:
      time to first positive after onset, within-failure coverage, isolated single-row FPs,
      consecutive-positive persistence rules {1, 3, 5}, temporal merging {20, 60, 300 s},
      observed operating hours (gap-adjusted >60 s vs wall-clock), FP runs per observed operating hour.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "EXPERIMENTS"))
from calibration import compute_metrics, fit_calibration_maps
from perturbations import compute_temporal_window_spec
from preprocessing import MissingValuePreprocessor
from thresholds import threshold_mixed_grid
from v5_core import (
    EVENTS,
    MODELS,
    RESULTS_ROOT,
    SEED,
    get_roles,
    load_dataset,
    log_experiment_status,
    make_model,
    predict_proba_positive,
    sec_to_stamp,
    ts_to_sec,
    utc_now_iso,
    v4_seed,
    v5_seed,
)

OUT_TEMP = RESULTS_ROOT / "TEMPORAL_EXPOSURE"
DURATIONS_S = [600, 1800, 3600, 10800, 21600]
PLACEMENTS = [
    ("random", 5, "prospective_random"),
    ("onset_aligned", 1, "retrospective_stress_test"),
    ("pre_onset", 1, "retrospective_stress_test"),
    ("centered", 1, "retrospective_stress_test"),
    ("normal_only", 3, "normal_operation_only"),
    ("partial_overlap", 1, "retrospective_stress_test"),
]


def _extract_runs(
    pos_mask: np.ndarray,
    t: np.ndarray,
    min_consec: int = 1,
    merge_s: int = 0,
    max_gap_s: int | None = None,
) -> list[tuple[int, int, int]]:
    """
    Extract positive prediction runs after applying:
      1. Optional gap-splitting (if max_gap_s is set, any jump t[i]-t[i-1] > max_gap_s resets streak!)
      2. Minimum consecutive positive rows persistence filter (min_consec in {1, 3, 5})
      3. Temporal merging of consecutive runs separated by <= merge_s seconds
    Returns list of (start_idx, end_idx_inclusive, n_positive_rows_in_run).
    """
    n = len(pos_mask)
    if n == 0 or not pos_mask.any():
        return []
    runs: list[tuple[int, int, int]] = []
    if max_gap_s is None:
        padded = np.r_[False, pos_mask, False]
        starts = np.flatnonzero(padded[1:] & ~padded[:-1])
        ends = np.flatnonzero(~padded[1:] & padded[:-1]) - 1
        runs = [(int(s), int(e), int(e - s + 1)) for s, e in zip(starts, ends) if (e - s + 1) >= min_consec]
    else:
        # Gap-aware streak segmentation: breaks streak whenever pos_mask is False OR t[i]-t[i-1] > max_gap_s
        in_run = False
        s_i = 0
        for i in range(n):
            if pos_mask[i]:
                if not in_run:
                    in_run = True
                    s_i = i
                elif (t[i] - t[i - 1]) > max_gap_s:
                    cnt = i - s_i
                    if cnt >= min_consec:
                        runs.append((s_i, i - 1, cnt))
                    s_i = i
            else:
                if in_run:
                    cnt = i - s_i
                    if cnt >= min_consec:
                        runs.append((s_i, i - 1, cnt))
                    in_run = False
        if in_run:
            cnt = n - s_i
            if cnt >= min_consec:
                runs.append((s_i, n - 1, cnt))

    if not runs or merge_s <= 0:
        return runs
    merged = [runs[0]]
    for s, e, cnt in runs[1:]:
        ps, pe, pcnt = merged[-1]
        if int(t[s] - t[pe]) <= merge_s:
            merged[-1] = (ps, e, pcnt + cnt)
        else:
            merged.append((s, e, cnt))
    return merged


def _causal_online_alarm_mask(
    pos_mask: np.ndarray,
    t: np.ndarray,
    min_consec: int = 1,
    max_gap_s: int = 60,
) -> np.ndarray:
    """
    Strictly causal online alarm confirmation mask (ZERO look-ahead):
      - Resets consecutive counter whenever pos_mask[i] is False OR t[i] - t[i-1] > max_gap_s.
      - Marks alarm active at index i ONLY ONCE the current consecutive streak reaches >= min_consec
        (so the first min_consec - 1 samples of a streak are NOT retroactively flagged!).
    """
    n = len(pos_mask)
    out = np.zeros(n, dtype=bool)
    streak = 0
    for i in range(n):
        if i > 0 and (t[i] - t[i - 1]) > max_gap_s:
            streak = 0
        if pos_mask[i]:
            streak += 1
            if streak >= min_consec:
                out[i] = True
        else:
            streak = 0
    return out


def run_exp05_and_exp09() -> None:
    t0_wall = time.perf_counter()
    start_iso = utc_now_iso()
    OUT_TEMP.mkdir(parents=True, exist_ok=True)
    print("[EXP-05/09] Running raw gap audit, gap-aware temporal fault injection, and episode-level operational diagnostics...", flush=True)

    data = load_dataset("TIME")
    X, y, t = data["X"], data["y"], data["t"]
    cols, n_analog, n_pcols = data["cols"], data["n_analog"], data["n_perturb_cols"]

    gap_audit_rows = []
    v4_random_audit_rows = []
    structured_temp_rows = []
    episode_rows = []

    for fold in (3, 4):
        fit, cal, va, te = get_roles("TIME", fold, data)
        X_fit, y_fit = X[fit], y[fit]
        X_cal, y_cal = X[cal], y[cal]
        X_va, y_va = X[va], y[va]
        X_te, y_te, t_te = X[te], y[te], t[te]

        # 1. Raw telemetry gap audit on test window & positive failure interval
        ev_start_s, ev_end_s = map(ts_to_sec, EVENTS[fold - 1])
        pos_idx = np.flatnonzero(y_te == 1)
        for scope_name, ts_sub in [("full_test_window", t_te), ("positive_fault_rows", t_te[pos_idx])]:
            diffs = np.diff(ts_sub)
            max_gap = int(diffs.max()) if len(diffs) > 0 else 0
            gap_audit_rows.append(
                {
                    "fold": fold,
                    "scope": scope_name,
                    "n_rows": int(len(ts_sub)),
                    "start_ts": sec_to_stamp(ts_sub[0]),
                    "end_ts": sec_to_stamp(ts_sub[-1]),
                    "wall_span_s": int(ts_sub[-1] - ts_sub[0]),
                    "observed_operating_s_gap60": int(diffs[diffs <= 60].sum()),
                    "max_gap_s": max_gap,
                    "max_gap_hm": f"{max_gap // 3600}h {(max_gap % 3600) // 60}m {max_gap % 60}s",
                    "n_gaps_gt_60s": int((diffs > 60).sum()),
                    "n_gaps_gt_600s": int((diffs > 600).sum()),
                    "n_gaps_gt_3600s": int((diffs > 3600).sum()),
                    "labeled_event_start": sec_to_stamp(ev_start_s),
                    "labeled_event_end": sec_to_stamp(ev_end_s),
                    "first_pos_lag_from_label_start_s": int(t_te[pos_idx[0]] - ev_start_s),
                    "last_pos_gap_before_label_end_s": int(ev_end_s - t_te[pos_idx[-1]]),
                }
            )

        # 2. Reconstruct exact V4 random temporal exposure (block & stuck)
        for fam in ("block", "stuck"):
            for dur in (600, 3600, 21600):
                for rep in range(5):
                    rng = np.random.default_rng(v4_seed("TIME", fold, "test", fam, dur, "GLOBAL", rep))
                    n_ch = n_pcols if fam == "block" else n_analog
                    any_pos_mask = np.zeros(len(t_te), dtype=bool)
                    for j in range(n_ch):
                        start = rng.choice(t_te[t_te <= t_te[-1] - dur])
                        ix = (t_te >= start) & (t_te < start + dur)
                        any_pos_mask |= ix
                        v4_random_audit_rows.append(
                            {
                                "fold": fold,
                                "family": fam,
                                "duration_s": dur,
                                "rep": rep,
                                "channel": cols[j],
                                "n_affected": int(ix.sum()),
                                "pos_affected": int(y_te[ix].sum()),
                                "pos_exposure_frac": float(y_te[ix].sum() / max(1, int(y_te.sum()))),
                                "entirely_in_gap": int(ix.sum() == 0),
                            }
                        )
                    v4_random_audit_rows.append(
                        {
                            "fold": fold,
                            "family": fam,
                            "duration_s": dur,
                            "rep": rep,
                            "channel": "ANY_CHANNEL_UNION",
                            "n_affected": int(any_pos_mask.sum()),
                            "pos_affected": int(y_te[any_pos_mask].sum()),
                            "pos_exposure_frac": float(y_te[any_pos_mask].sum() / max(1, int(y_te.sum()))),
                            "entirely_in_gap": int(any_pos_mask.sum() == 0),
                        }
                    )

        # 3. Fit clean models (plain_XGB, plain_CAT, plain_LGBM, plain_RF, plain_LR) + median/locf preprocessors
        med = np.median(X_fit, axis=0)
        q90 = np.quantile(X_fit, 0.9, axis=0)
        pp_med = MissingValuePreprocessor("median", standardize=False).fit(X_fit)
        pp_locf = MissingValuePreprocessor("locf", standardize=False).fit(X_fit)
        pp_lr = MissingValuePreprocessor("median", standardize=True).fit(X_fit)

        fitted = {}
        for m in MODELS:
            clf = make_model(m, y_fit, random_seed=SEED)
            Z_tr = pp_lr.transform(X_fit) if m == "LR" else X_fit
            Z_cal = pp_lr.transform(X_cal) if m == "LR" else X_cal
            Z_va = pp_lr.transform(X_va) if m == "LR" else X_va
            clf.fit(Z_tr, y_fit)
            funs, _, prim = fit_calibration_maps(predict_proba_positive(m, clf, Z_cal), y_cal)
            pv = funs[prim](predict_proba_positive(m, clf, Z_va))
            th = threshold_mixed_grid(y_va, pv)
            fitted[m] = (clf, funs[prim], th)

        # Focus models for structured temporal grid: XGB, CAT, LGBM (primary gradient boosters)
        temp_models = ["XGB", "CAT", "LGBM"]
        channel_scopes = [
            ("single_DV_pressure", [cols.index("DV_pressure")]),
            ("single_H1", [cols.index("H1")]),
            ("single_TP2", [cols.index("TP2")]),
            ("single_Oil_temperature", [cols.index("Oil_temperature")]),
            ("multi_ALL", list(range(n_pcols))),
        ]

        # 4. Structured gap-aware temporal fault injection (6 placements x 5 durations x 2 fault types x 5 scopes)
        for placement, n_reps, epistemic_lbl in PLACEMENTS:
            for dur in DURATIONS_S:
                for rep in range(n_reps):
                    rng = np.random.default_rng(v5_seed("TEMP", fold, placement, dur, rep))
                    spec = compute_temporal_window_spec(t_te, y_te, placement, dur, rng=rng)
                    if not spec["feasible"]:
                        structured_temp_rows.append(
                            {
                                "fold": fold,
                                "placement": placement,
                                "epistemic_label": epistemic_lbl,
                                "duration_s": dur,
                                "rep": rep,
                                "fault_type": "NA",
                                "scope": "NA",
                                "n_channels": 0,
                                "strategy": "NA",
                                "learner": "NA",
                                "feasible": 0,
                                "reason": spec["reason"],
                                "total_affected": 0,
                                "pos_affected": 0,
                                "neg_affected": 0,
                                "pos_exposure_frac": np.nan,
                                "neg_exposure_frac": np.nan,
                                "overall_exposure_frac": np.nan,
                                "actual_elapsed_s": 0,
                                "max_internal_gap_s": 0,
                                "n_gaps_gt_60s": 0,
                                "entirely_in_gap": 0,
                                "mcc": np.nan,
                                "recall": np.nan,
                                "fpr": np.nan,
                                "tp": np.nan,
                                "fp": np.nan,
                            }
                        )
                        continue

                    mask = spec["mask"]
                    for fault_type in ("missing_block", "stuck_q90"):
                        for scope_name, ch_indices in channel_scopes:
                            use_ch = ch_indices if fault_type == "missing_block" else [c for c in ch_indices if c < n_analog]
                            if not use_ch:
                                continue
                            u = X_te.copy()
                            for c_idx in use_ch:
                                u[mask, c_idx] = np.nan if fault_type == "missing_block" else q90[c_idx]

                            # For missing_block evaluate median, native, and locf; for stuck_q90 there are no NaNs so single evaluation
                            strats = ["median", "native", "locf"] if fault_type == "missing_block" else ["direct"]
                            for strat in strats:
                                if strat == "median":
                                    Z_u = pp_med.transform(u)
                                elif strat == "locf":
                                    Z_u = pp_locf.transform(u)
                                else:
                                    Z_u = u  # native NaN or direct stuck_q90

                                for m in temp_models:
                                    clf, fn, th = fitted[m]
                                    p = fn(predict_proba_positive(m, clf, Z_u))
                                    mr = compute_metrics(y_te, p, th, detail=False)
                                    # Also record false positive rate strictly outside fault window for normal_only & overall
                                    neg_only = y_te == 0
                                    outside_fp = int((p[neg_only] >= th).sum())
                                    structured_temp_rows.append(
                                        {
                                            "fold": fold,
                                            "placement": placement,
                                            "epistemic_label": epistemic_lbl,
                                            "duration_s": dur,
                                            "rep": rep,
                                            "fault_type": fault_type,
                                            "scope": scope_name,
                                            "n_channels": len(use_ch),
                                            "strategy": strat,
                                            "learner": m,
                                            "feasible": 1,
                                            "reason": "ok",
                                            "total_affected": spec["total_affected"],
                                            "pos_affected": spec["pos_affected"],
                                            "neg_affected": spec["neg_affected"],
                                            "pos_exposure_frac": spec["pos_exposure_frac"],
                                            "neg_exposure_frac": spec["neg_exposure_frac"],
                                            "overall_exposure_frac": spec["overall_exposure_frac"],
                                            "actual_elapsed_s": spec["actual_elapsed_s"],
                                            "max_internal_gap_s": spec["max_internal_gap_s"],
                                            "n_gaps_gt_60s": spec["n_gaps_gt_60s"],
                                            "entirely_in_gap": int(spec["entirely_in_gap"]),
                                            "mcc": mr["mcc"],
                                            "recall": mr["recall"],
                                            "fpr": mr["fpr"],
                                            "tp": mr["tp"],
                                            "fp": mr["fp"],
                                            "normal_fp_rows": outside_fp,
                                        }
                                    )

        # 5. EXP-09: Episode-level operational diagnostics on FULL continuous follow-up chronological predictions
        f_ids = np.flatnonzero(
            (t > t[va].max() + 3600)
            & (t <= (ts_to_sec(EVENTS[fold - 1][1]) if fold == 3 else t[-1]))
        )
        X_fu, y_fu, t_fu = X[f_ids], y[f_ids], t[f_ids]
        diffs_fu = np.diff(t_fu)
        wall_hours_fu = float((t_fu[-1] - t_fu[0]) / 3600.0)
        obs_hours_gap60 = float(diffs_fu[diffs_fu <= 60].sum() / 3600.0)
        # Observed non-fault operating hours (strictly y_fu == 0 consecutive steps <= 60s)
        neg_step = (y_fu[:-1] == 0) & (y_fu[1:] == 0) & (diffs_fu <= 60)
        obs_normal_hours_gap60 = float(diffs_fu[neg_step].sum() / 3600.0)

        pos_fu = y_fu == 1
        neg_fu = y_fu == 0
        t_onset_fu = int(t_fu[np.flatnonzero(pos_fu)[0]])
        ev_start_fu = ts_to_sec(EVENTS[fold - 1][0])

        for m in MODELS:
            clf, fn, th = fitted[m]
            Z_fu = pp_lr.transform(X_fu) if m == "LR" else X_fu
            p_fu = fn(predict_proba_positive(m, clf, Z_fu))
            yhat = p_fu >= th

            for min_c in (1, 3, 5):
                # Causal online gap-resetting alarm mask (ZERO look-ahead; resets streak on gaps > 60s)
                online_mask = _causal_online_alarm_mask(yhat, t_fu, min_consec=min_c, max_gap_s=60)
                # Pre-onset status: check if alarm is ALREADY active on the last observation immediately before failure start
                pre_onset_idx = np.flatnonzero(t_fu < ev_start_fu)
                alarm_active_pre_onset = bool(online_mask[pre_onset_idx[-1]]) if len(pre_onset_idx) > 0 else False
                # Detect new post-onset trigger (transition False -> True inside failure interval)
                first_pos_idx = int(np.flatnonzero(pos_fu)[0])
                tp_online = np.flatnonzero(online_mask & pos_fu)
                if len(tp_online) > 0:
                    first_online_t = int(t_fu[tp_online[0]])
                    ttd_online_confirm_s = float(first_online_t - ev_start_fu)
                    cov_online_confirm = float(len(tp_online) / max(1, int(pos_fu.sum())))
                    # Distinguish ongoing pre-onset alarm vs genuinely new trigger inside fault interval
                    if alarm_active_pre_onset and tp_online[0] == first_pos_idx:
                        onset_alarm_status = "already_active_pre_onset"
                    else:
                        onset_alarm_status = "new_post_onset_trigger"
                else:
                    ttd_online_confirm_s = np.nan
                    cov_online_confirm = 0.0
                    onset_alarm_status = "missed_event"

                for merge_s in (0, 20, 60, 300):
                    # 1. Retrospective run-start definition (preserved for exact comparison)
                    all_runs = _extract_runs(yhat, t_fu, min_consec=min_c, merge_s=merge_s, max_gap_s=None)
                    raw_persist_runs = _extract_runs(yhat, t_fu, min_consec=min_c, merge_s=0, max_gap_s=None)
                    alarm_mask = np.zeros(len(y_fu), dtype=bool)
                    for s_i, e_i, _ in raw_persist_runs:
                        alarm_mask[s_i : e_i + 1] = True

                    tp_indices = np.flatnonzero(alarm_mask & pos_fu)
                    if len(tp_indices) > 0:
                        first_tp_t = int(t_fu[tp_indices[0]])
                        ttd_from_first_pos_s = first_tp_t - t_onset_fu
                        ttd_from_label_start_s = first_tp_t - ev_start_fu
                        det_cov = float(len(tp_indices) / max(1, int(pos_fu.sum())))
                    else:
                        ttd_from_first_pos_s = np.nan
                        ttd_from_label_start_s = np.nan
                        det_cov = 0.0

                    # 2. Gap-resetting FP runs strictly outside recorded failure interval (max_gap_s=60)
                    fp_runs_legacy = _extract_runs(yhat & neg_fu, t_fu, min_consec=min_c, merge_s=merge_s, max_gap_s=None)
                    fp_runs_gap = _extract_runs(yhat & neg_fu, t_fu, min_consec=min_c, merge_s=merge_s, max_gap_s=60)
                    fp_rows_persist = int((alarm_mask & neg_fu).sum())
                    fp_rows_online = int((online_mask & neg_fu).sum())
                    isolated_single_fps = sum(1 for s_i, e_i, cnt in _extract_runs(yhat & neg_fu, t_fu, min_consec=1, merge_s=0, max_gap_s=60) if cnt == 1)

                    episode_rows.append(
                        {
                            "fold": fold,
                            "candidate": f"plain_{m}",
                            "n_followup_rows": int(len(y_fu)),
                            "n_pos_rows": int(pos_fu.sum()),
                            "wall_hours": wall_hours_fu,
                            "obs_hours_gap60": obs_hours_gap60,
                            "obs_normal_hours_gap60": obs_normal_hours_gap60,
                            "min_consec": min_c,
                            "merge_window_s": merge_s,
                            "alarm_active_pre_onset": int(alarm_active_pre_onset),
                            "onset_alarm_status": onset_alarm_status,
                            "ttd_online_confirm_s": ttd_online_confirm_s,
                            "cov_online_confirm": cov_online_confirm,
                            "ttd_from_label_start_s": ttd_from_label_start_s,
                            "ttd_from_first_pos_row_s": ttd_from_first_pos_s,
                            "fault_detection_coverage": det_cov,
                            "missed_fault_frac": 1.0 - det_cov,
                            "fp_rows_online": fp_rows_online,
                            "fp_rows_after_persist": fp_rows_persist,
                            "isolated_single_row_fps": isolated_single_fps,
                            "n_fp_runs": len(fp_runs_gap),
                            "n_fp_runs_legacy_nogap": len(fp_runs_legacy),
                            "fp_runs_per_obs_normal_hour": float(len(fp_runs_gap) / max(1e-6, obs_normal_hours_gap60)),
                            "fp_runs_per_wall_hour": float(len(fp_runs_gap) / max(1e-6, wall_hours_fu)),
                            "n_total_alarm_episodes": len(all_runs),
                        }
                    )

    df_gaps = pd.DataFrame(gap_audit_rows)
    df_v4rand = pd.DataFrame(v4_random_audit_rows)
    df_struct = pd.DataFrame(structured_temp_rows)
    df_ep = pd.DataFrame(episode_rows)

    df_gaps.to_csv(OUT_TEMP / "raw_telemetry_gap_audit.csv", index=False)
    df_v4rand.to_csv(OUT_TEMP / "v4_random_temporal_exposure.csv", index=False)
    df_struct.to_csv(OUT_TEMP / "structured_temporal_fault_injection.csv", index=False)
    df_ep.to_csv(OUT_TEMP / "episode_operational_diagnostics.csv", index=False)

    elapsed = time.perf_counter() - t0_wall
    log_experiment_status(
        exp_id="EXP-05_09_TEMPORAL_OPERATIONAL",
        configuration="6_placements_5_durations_gap_audit_episode_runs_1_3_5_merge_20_60_300",
        train_seed=SEED,
        perturb_seed="v4_and_v5_sha256",
        start_time=start_iso,
        end_time=utc_now_iso(),
        runtime_sec=elapsed,
        exit_status="SUCCESS",
        output_path=str(OUT_TEMP.relative_to(RESULTS_ROOT.parent)),
        verification_status="VERIFIED",
    )

    print(f"[EXP-05/09] DONE in {elapsed:.1f}s | Raw gap audit:", flush=True)
    print(df_gaps[["fold", "scope", "n_rows", "max_gap_hm", "last_pos_gap_before_label_end_s"]].to_string(index=False), flush=True)
    print("Operational diagnostics (plain_XGB, min_consec=1, merge_s in {0, 60}):", flush=True)
    print(
        df_ep[(df_ep["candidate"] == "plain_XGB") & (df_ep["min_consec"] == 1) & (df_ep["merge_window_s"].isin([0, 60]))][
            ["fold", "n_followup_rows", "merge_window_s", "ttd_from_label_start_s", "fp_rows_after_persist", "n_fp_runs", "isolated_single_row_fps", "fp_runs_per_obs_normal_hour"]
        ].to_string(index=False),
        flush=True,
    )


if __name__ == "__main__":
    run_exp05_and_exp09()
