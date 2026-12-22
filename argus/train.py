"""Train, calibrate and evaluate the Argus fraud model.

    python -m argus.train [--trials 20]

Splits are by time, never random (random splits leak the future and inflate scores):
    train  days 10-49 | val 50-57 (tuning, early stopping) | calib 58-63 | test 64-74

Decision policy = class-conditional (Mondrian) split conformal prediction on the
calibrated probability:
    APPROVE  prediction set {legit}
    REVIEW   prediction set {legit, fraud}  -> step-up auth / analyst queue
    BLOCK    prediction set {fraud}
Guarantees on exchangeable data:  P(fraud is auto-approved) <= ALPHA_FRAUD,
                                   P(legit is auto-blocked) <= ALPHA_LEGIT.
"""
from __future__ import annotations

import argparse
import json
import math
import time

import lightgbm as lgb
import numpy as np
import optuna
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.metrics import average_precision_score, precision_recall_curve, roc_auc_score, roc_curve

from .data import DATA
from .features import CATEGORICAL, FEATURES

ART = DATA.parent / "artifacts"
ALPHA_FRAUD = 0.10      # at most 10% of fraud may be auto-approved
ALPHA_LEGIT = 0.002     # at most 0.2% of good customers may be auto-blocked
REVIEW_COST = 4.0       # GBP: step-up / analyst minute
BLOCK_FRICTION = 25.0   # GBP: a wrongly blocked good customer (support call, churn risk)
SPLITS = {"train": (10, 50), "val": (50, 58), "calib": (58, 64), "test": (64, 75)}


def split(df):
    return {k: df[(df.day >= a) & (df.day < b)].reset_index(drop=True) for k, (a, b) in SPLITS.items()}


def rules_baseline(d: pd.DataFrame) -> np.ndarray:
    """What a bank's hand-written rules typically look like. ML has to beat this."""
    return ((d.amount > 1000)
            | ((d.device_known == 0) & (d.ip_foreign == 1))
            | ((d.payee_new == 1) & (d.amount > 500))
            | (d.small_txn_1h >= 3)).to_numpy().astype(int)


def conformal_q(scores: np.ndarray, alpha: float) -> float:
    n = len(scores)
    level = min(1.0, math.ceil((n + 1) * (1 - alpha)) / n)
    return float(np.quantile(scores, level, method="higher"))


def decide(p: np.ndarray, t_review: float, t_block: float) -> np.ndarray:
    """0 approve, 1 review, 2 block."""
    return np.where(p >= t_block, 2, np.where(p >= t_review, 1, 0))


def money(d: pd.DataFrame, action: np.ndarray) -> dict:
    """Expected losses under a policy. Review = step-up that stops fraud; block stops fraud."""
    fraud, amt = d.is_fraud.to_numpy() == 1, d.amount.to_numpy()
    missed = float(amt[fraud & (action == 0)].sum())
    review_cost = float((action == 1).sum() * REVIEW_COST)
    friction = float(((~fraud) & (action == 2)).sum() * BLOCK_FRICTION)
    return {"fraud_loss": round(missed), "review_cost": round(review_cost),
            "friction_cost": round(friction), "total": round(missed + review_cost + friction)}


def policy_report(d, action) -> dict:
    fraud = d.is_fraud.to_numpy() == 1
    caught = fraud & (action > 0)
    out = {
        "fraud_caught_rate": float(caught.sum() / max(fraud.sum(), 1)),
        "fraud_amount_caught_rate": float(d.amount[caught].sum() / max(d.amount[fraud].sum(), 1)),
        "review_rate": float((action == 1).mean()),
        "block_rate": float((action == 2).mean()),
        "legit_blocked_rate": float(((~fraud) & (action == 2)).sum() / max((~fraud).sum(), 1)),
        "alert_precision": float(caught.sum() / max((action > 0).sum(), 1)),
        "cost": money(d, action),
    }
    out["by_type"] = {
        ft: float(((d.fraud_type == ft).to_numpy() & (action > 0)).sum() / max((d.fraud_type == ft).sum(), 1))
        for ft in sorted(d.fraud_type.dropna().unique())
    }
    return out


def reference_profile(d: pd.DataFrame, scores: np.ndarray) -> dict:
    """Binned training distributions, used by the live drift monitor (PSI)."""
    prof = {}
    for f in FEATURES:
        if f in CATEGORICAL:
            vc = d[f].astype(str).value_counts(normalize=True)
            prof[f] = {"type": "cat", "probs": {k: float(v) for k, v in vc.items()}}
        else:
            x = pd.to_numeric(d[f], errors="coerce").to_numpy(dtype=float)
            ok = x[~np.isnan(x)]
            edges = np.unique(np.quantile(ok, np.linspace(0, 1, 11))) if len(ok) else np.array([0.0, 1.0])
            idx = np.digitize(ok, edges[1:-1])
            counts = np.bincount(idx, minlength=len(edges) - 1)
            prof[f] = {"type": "num", "edges": edges.tolist(), "probs": (counts / max(len(ok), 1)).tolist(),
                       "nan_rate": float(np.isnan(x).mean())}
    edges = np.linspace(0, 1, 11)
    prof["__score__"] = {"type": "num", "edges": edges.tolist(),
                         "probs": (np.histogram(scores, edges)[0] / len(scores)).tolist(), "nan_rate": 0.0}
    return prof


def main(trials: int = 20):
    t0 = time.time()
    ART.mkdir(exist_ok=True)
    df = pd.read_parquet(DATA / "transactions.parquet")
    for col, cats in CATEGORICAL.items():
        df[col] = pd.Categorical(df[col].astype(str), categories=cats)
    s = split(df)
    print({k: (len(v), int(v.is_fraud.sum())) for k, v in s.items()})

    dtrain = lgb.Dataset(s["train"][FEATURES], s["train"].is_fraud, categorical_feature=list(CATEGORICAL),
                         free_raw_data=False)
    dval = lgb.Dataset(s["val"][FEATURES], s["val"].is_fraud, reference=dtrain)

    base = {"objective": "binary", "metric": "average_precision", "verbosity": -1, "seed": 7,
            "feature_pre_filter": False, "num_threads": 0}

    def objective(trial):
        params = base | {
            "learning_rate": trial.suggest_float("learning_rate", 0.02, 0.15, log=True),
            "num_leaves": trial.suggest_int("num_leaves", 15, 127, log=True),
            "min_child_samples": trial.suggest_int("min_child_samples", 10, 200, log=True),
            "feature_fraction": trial.suggest_float("feature_fraction", 0.5, 1.0),
            "bagging_fraction": trial.suggest_float("bagging_fraction", 0.5, 1.0),
            "bagging_freq": 1,
            "lambda_l2": trial.suggest_float("lambda_l2", 1e-3, 10, log=True),
            "scale_pos_weight": trial.suggest_float("scale_pos_weight", 1, 20, log=True),
        }
        m = lgb.train(params, dtrain, 2000, valid_sets=[dval],
                      callbacks=[lgb.early_stopping(80, verbose=False)])
        trial.set_user_attr("best_iter", m.best_iteration)
        return m.best_score["valid_0"]["average_precision"]

    optuna.logging.set_verbosity(optuna.logging.WARNING)
    study = optuna.create_study(direction="maximize", sampler=optuna.samplers.TPESampler(seed=7))
    study.optimize(objective, n_trials=trials)
    best = base | study.best_params | {"bagging_freq": 1}
    n_iter = study.best_trial.user_attrs["best_iter"]
    print(f"best val AP {study.best_value:.4f} at {n_iter} trees: {study.best_params}")

    model = lgb.train(best, dtrain, n_iter)

    # --- calibration (isotonic, fitted on a later period than training)
    raw = {k: model.predict(v[FEATURES]) for k, v in s.items()}
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0, y_max=1).fit(raw["calib"], s["calib"].is_fraud)
    p = {k: iso.predict(r) for k, r in raw.items()}

    # --- Mondrian conformal thresholds on the calibration period
    yc = s["calib"].is_fraud.to_numpy()
    q_fraud = conformal_q(1 - p["calib"][yc == 1], ALPHA_FRAUD)    # nonconformity of fraud = 1-p
    q_legit = conformal_q(p["calib"][yc == 0], ALPHA_LEGIT)        # nonconformity of legit = p
    # set contains "fraud" iff p >= 1 - q_fraud;  set contains "legit" iff p <= q_legit
    #   {legit} -> APPROVE   {fraud} -> BLOCK   {legit, fraud} or {} -> REVIEW
    # so approve only below both cut-offs and block only above both.
    t_fraud_in = 1 - q_fraud
    t_review = min(q_legit, t_fraud_in)
    t_block = max(q_legit + 1e-9, t_fraud_in)
    print(f"conformal cut-offs: fraud-in-set p >= {t_fraud_in:.4f}, legit-in-set p <= {q_legit:.4f}")
    print(f"thresholds: review >= {t_review:.4f}  block >= {t_block:.4f}")

    # --- evaluation on the untouched test period
    te = s["test"]
    y, pt = te.is_fraud.to_numpy(), p["test"]
    fpr, tpr, _ = roc_curve(y, raw["test"])
    prec, rec, _ = precision_recall_curve(y, pt)
    action = decide(pt, t_review, t_block)
    rules = rules_baseline(te) * 1          # rules: flagged -> review
    metrics = {
        "data": {k: {"rows": int(len(v)), "fraud": int(v.is_fraud.sum()),
                     "days": list(SPLITS[k])} for k, v in s.items()},
        "model": {"roc_auc": float(roc_auc_score(y, raw["test"])),
                  "pr_auc": float(average_precision_score(y, raw["test"])),
                  "recall_at_1pct_fpr": float(np.interp(0.01, fpr, tpr)),
                  "recall_at_0_1pct_fpr": float(np.interp(0.001, fpr, tpr)),
                  "brier": float(np.mean((pt - y) ** 2)),
                  "best_params": study.best_params, "n_trees": int(n_iter)},
        "rules_baseline": {"pr_auc_equiv_precision": float(y[rules == 1].mean()) if rules.sum() else 0.0,
                           **policy_report(te, rules)},
        "argus_policy": policy_report(te, action),
        "approve_all": {"cost": money(te, np.zeros(len(te), dtype=int))},
        "conformal": {"alpha_fraud": ALPHA_FRAUD, "alpha_legit": ALPHA_LEGIT,
                      "t_review": t_review, "t_block": t_block,
                      "test_fraud_auto_approved": float(((action == 0) & (y == 1)).sum() / max(y.sum(), 1)),
                      "test_legit_auto_blocked": float(((action == 2) & (y == 0)).sum() / max((y == 0).sum(), 1))},
        "curves": {
            "pr": [{"recall": float(r), "precision": float(q)} for r, q in
                   zip(rec[:: max(1, len(rec) // 200)], prec[:: max(1, len(prec) // 200)])],
            "roc": [{"fpr": float(a), "tpr": float(b)} for a, b in
                    zip(fpr[:: max(1, len(fpr) // 200)], tpr[:: max(1, len(tpr) // 200)])],
            "calibration": [],
        },
        "feature_importance": sorted(
            [{"feature": f, "gain": float(g)} for f, g in
             zip(FEATURES, model.feature_importance("gain"))], key=lambda r: -r["gain"]),
        "trained_seconds": round(time.time() - t0, 1),
    }
    bins = np.linspace(0, 1, 11)
    idx = np.digitize(pt, bins[1:-1])
    for b in range(10):
        m = idx == b
        if m.sum() >= 20:
            metrics["curves"]["calibration"].append(
                {"predicted": float(pt[m].mean()), "observed": float(y[m].mean()), "n": int(m.sum())})

    model.save_model(str(ART / "model.txt"))
    (ART / "calibrator.json").write_text(json.dumps(
        {"x": iso.X_thresholds_.tolist(), "y": iso.y_thresholds_.tolist()}))
    (ART / "policy.json").write_text(json.dumps(
        {"t_review": t_review, "t_block": t_block, "alpha_fraud": ALPHA_FRAUD, "alpha_legit": ALPHA_LEGIT,
         "features": FEATURES, "categorical": CATEGORICAL}, indent=2))
    (ART / "reference.json").write_text(json.dumps(reference_profile(s["train"], p["train"])))
    (ART / "metrics.json").write_text(json.dumps(metrics, indent=2))

    vp, rb = metrics["argus_policy"], metrics["rules_baseline"]
    print(f"\nTEST  ROC-AUC {metrics['model']['roc_auc']:.4f}  PR-AUC {metrics['model']['pr_auc']:.4f}  "
          f"recall@1%FPR {metrics['model']['recall_at_1pct_fpr']:.3f}")
    print(f"Argus: caught {vp['fraud_caught_rate']:.1%} of fraud ({vp['fraud_amount_caught_rate']:.1%} of £), "
          f"review {vp['review_rate']:.2%}, block {vp['block_rate']:.2%}, alert precision {vp['alert_precision']:.1%}")
    print(f"Rules: caught {rb['fraud_caught_rate']:.1%} of fraud, flag rate {rb['review_rate']:.2%}, "
          f"alert precision {rb['alert_precision']:.1%}")
    print(f"Cost (GBP)  approve-all {metrics['approve_all']['cost']['total']:,}  rules {rb['cost']['total']:,}  "
          f"argus {vp['cost']['total']:,}")
    print(f"by type: {vp['by_type']}")
    print(f"conformal check (test): fraud auto-approved {metrics['conformal']['test_fraud_auto_approved']:.1%} "
          f"(target <= {ALPHA_FRAUD:.0%}), legit auto-blocked {metrics['conformal']['test_legit_auto_blocked']:.3%} "
          f"(target <= {ALPHA_LEGIT:.1%})")
    print(f"done in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--trials", type=int, default=20)
    main(ap.parse_args().trials)
