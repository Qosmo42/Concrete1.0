"""Run the Argus method on real card payments: the ULB / Worldline credit-card fraud data.

    python -m argus.benchmark_real [--trials 30]

Data: 284,807 real European card payments over two days in September 2013, 492 of them fraud
(Dal Pozzolo et al., 2015; OpenML dataset 1597). Features V1-V28 are a PCA of the bank's raw
fields, released that way for confidentiality, plus Time and Amount.

Same method as the simulated bank, so the two results are comparable:
  * splits by time, never random   train 0-50% | val 50-65% | calib 65-80% | test 80-100% of the 48 h
  * LightGBM tuned by Optuna on val, early stopping on val
  * isotonic calibration and Mondrian conformal thresholds fitted on calib only
  * judged once on the untouched last 9.6 hours, against a logistic-regression baseline
Writes artifacts/real_benchmark.json, served by the API and shown on the Model page.
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import lightgbm as lgb
import numpy as np
import optuna
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, precision_recall_curve, roc_auc_score, roc_curve
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .train import ALPHA_FRAUD, ALPHA_LEGIT, BLOCK_FRICTION, REVIEW_COST, conformal_q, decide

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "real" / "creditcard.pq"
OUT = ROOT / "artifacts" / "real_benchmark.json"
CUTS = {"train": (0.0, 0.50), "val": (0.50, 0.65), "calib": (0.65, 0.80), "test": (0.80, 1.0)}


def load() -> pd.DataFrame:
    df = pd.read_parquet(SRC)
    df["Class"] = pd.to_numeric(df["Class"].astype(str).str.strip("'\""), errors="raise").astype(int)
    df = df.sort_values("Time", kind="stable").reset_index(drop=True)
    df["hour"] = (df["Time"] // 3600) % 24          # time of day: the only safe use of the clock
    df["log_amount"] = np.log1p(df["Amount"])
    return df


def features(df: pd.DataFrame) -> list[str]:
    return [c for c in df.columns if c.startswith("V")] + ["Amount", "log_amount", "hour"]


def split(df: pd.DataFrame) -> dict[str, pd.DataFrame]:
    span = df["Time"].max()
    return {k: df[(df["Time"] >= a * span) & ((df["Time"] < b * span) if b < 1 else True)].reset_index(drop=True)
            for k, (a, b) in CUTS.items()}


def report(y: np.ndarray, amt: np.ndarray, action: np.ndarray) -> dict:
    fraud = y == 1
    caught = fraud & (action > 0)
    missed = float(amt[fraud & (action == 0)].sum())
    reviews = float((action == 1).sum() * REVIEW_COST)
    friction = float(((~fraud) & (action == 2)).sum() * BLOCK_FRICTION)
    return {
        "fraud_caught_rate": float(caught.sum() / max(fraud.sum(), 1)),
        "fraud_amount_caught_rate": float(amt[caught].sum() / max(amt[fraud].sum(), 1)),
        "review_rate": float((action == 1).mean()),
        "block_rate": float((action == 2).mean()),
        "alert_precision": float(caught.sum() / max((action > 0).sum(), 1)),
        "fraud_auto_approved": float((fraud & (action == 0)).sum() / max(fraud.sum(), 1)),
        "legit_auto_blocked": float(((~fraud) & (action == 2)).sum() / max((~fraud).sum(), 1)),
        "cost": {"fraud_loss": round(missed), "review_cost": round(reviews), "friction_cost": round(friction),
                 "total": round(missed + reviews + friction)},
    }


def cost_cut(y: np.ndarray, amt: np.ndarray, score: np.ndarray) -> float:
    """Review threshold that minimises missed-fraud money plus review cost on the calibration period."""
    order = np.argsort(-score)
    s, f = score[order], np.where(y[order] == 1, amt[order], 0.0)
    missed = f.sum() - np.concatenate([[0.0], np.cumsum(f)])          # flag the top k: fraud money left
    cost = missed + REVIEW_COST * np.arange(len(s) + 1)
    k = int(np.argmin(cost))
    return float(s[k - 1]) if k > 0 else float("inf")


def ranking(y: np.ndarray, s: np.ndarray) -> dict:
    fpr, tpr, _ = roc_curve(y, s)
    return {"roc_auc": float(roc_auc_score(y, s)), "pr_auc": float(average_precision_score(y, s)),
            "recall_at_1pct_fpr": float(np.interp(0.01, fpr, tpr)),
            "recall_at_0_1pct_fpr": float(np.interp(0.001, fpr, tpr))}


def main(trials: int = 30) -> dict:
    t0 = time.time()
    df = load()
    F = features(df)
    s = split(df)
    print({k: (len(v), int(v.Class.sum())) for k, v in s.items()})

    dtrain = lgb.Dataset(s["train"][F], s["train"].Class, free_raw_data=False)
    dval = lgb.Dataset(s["val"][F], s["val"].Class, reference=dtrain)
    base = {"objective": "binary", "metric": "average_precision", "verbosity": -1, "seed": 7,
            "feature_pre_filter": False, "num_threads": 0}

    def objective(trial):
        params = base | {
            "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.15, log=True),
            "num_leaves": trial.suggest_int("num_leaves", 7, 63, log=True),
            "min_child_samples": trial.suggest_int("min_child_samples", 10, 300, log=True),
            "feature_fraction": trial.suggest_float("feature_fraction", 0.4, 1.0),
            "bagging_fraction": trial.suggest_float("bagging_fraction", 0.5, 1.0),
            "bagging_freq": 1,
            "lambda_l2": trial.suggest_float("lambda_l2", 1e-3, 30, log=True),
            "scale_pos_weight": trial.suggest_float("scale_pos_weight", 1, 30, log=True),
        }
        m = lgb.train(params, dtrain, 3000, valid_sets=[dval], callbacks=[lgb.early_stopping(100, verbose=False)])
        trial.set_user_attr("best_iter", m.best_iteration)
        return m.best_score["valid_0"]["average_precision"]

    optuna.logging.set_verbosity(optuna.logging.WARNING)
    study = optuna.create_study(direction="maximize", sampler=optuna.samplers.TPESampler(seed=7))
    study.optimize(objective, n_trials=trials)
    best = base | study.best_params | {"bagging_freq": 1}
    n_iter = max(study.best_trial.user_attrs["best_iter"], 20)
    model = lgb.train(best, dtrain, n_iter)
    print(f"best val AP {study.best_value:.4f} at {n_iter} trees")

    raw = {k: model.predict(v[F]) for k, v in s.items()}
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0, y_max=1).fit(raw["calib"], s["calib"].Class)
    p = {k: iso.predict(r) for k, r in raw.items()}
    # Thresholds live on the raw model score. Conformal prediction is valid for any score, and with
    # only a few dozen calibration frauds isotonic regression turns into a coarse staircase whose
    # ties throw away the ranking (found on a first run; the calibrated probability is still reported).
    yc = s["calib"].Class.to_numpy()
    q_fraud = conformal_q(1 - raw["calib"][yc == 1], ALPHA_FRAUD)
    q_legit = conformal_q(raw["calib"][yc == 0], ALPHA_LEGIT)
    t_fraud_in = 1 - q_fraud
    t_review, t_block = min(q_legit, t_fraud_in), max(q_legit + 1e-9, t_fraud_in)

    # Second policy: the review line that minimises cost on the calibration period. The block line
    # keeps its conformal bound on good customers. Chosen on calib only; test is touched once below.
    cal = s["calib"]
    t_cost = cost_cut(yc, cal.Amount.to_numpy(), raw["calib"])

    # Baseline: the standard first model for this data, fitted on the same training period.
    lr = make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000, class_weight="balanced"))
    lr.fit(s["train"][F], s["train"].Class)
    lr_test = lr.predict_proba(s["test"][F])[:, 1]
    # Its operating point: flag the same share of payments Argus sends to review or block.
    te = s["test"]
    y, amt = te.Class.to_numpy(), te.Amount.to_numpy()
    action = decide(raw["test"], t_review, t_block)
    flag_rate = float((action > 0).mean())
    lr_cut = np.quantile(lr_test, 1 - flag_rate) if flag_rate > 0 else 1.0
    lr_action = (lr_test >= lr_cut).astype(int)          # flagged -> review
    lr_t_cost = cost_cut(yc, cal.Amount.to_numpy(), lr.predict_proba(cal[F])[:, 1])
    lr_cost_action = (lr_test >= lr_t_cost).astype(int)
    cost_action = (raw["test"] >= t_cost).astype(int)    # review only, same rule as the baseline

    # Paired bootstrap over the test period: is the gap to the baseline real or luck?
    rng = np.random.default_rng(7)
    diffs = {"pr_auc": [], "recall_at_1pct_fpr": []}
    for _ in range(1000):
        i = rng.integers(0, len(y), len(y))
        if y[i].sum() < 5:
            continue
        a, b = ranking(y[i], raw["test"][i]), ranking(y[i], lr_test[i])
        for k in diffs:
            diffs[k].append(a[k] - b[k])
    boot = {k: {"mean": float(np.mean(v)), "ci95": [float(np.quantile(v, 0.025)), float(np.quantile(v, 0.975))],
                "p_argus_better": float(np.mean(np.array(v) > 0)), "n": len(v)} for k, v in diffs.items()}

    prec, rec, _ = precision_recall_curve(y, raw["test"])
    step = max(1, len(rec) // 150)
    out = {
        "dataset": {"name": "ULB / Worldline credit-card fraud (Kaggle, OpenML 1597)",
                    "payments": int(len(df)), "fraud": int(df.Class.sum()), "hours": round(df.Time.max() / 3600, 1),
                    "currency": "EUR", "features": "V1-V28 (PCA of raw bank fields), Amount, hour of day",
                    "splits": {k: {"rows": int(len(v)), "fraud": int(v.Class.sum()),
                                   "hours": [round(CUTS[k][0] * df.Time.max() / 3600, 1),
                                             round(CUTS[k][1] * df.Time.max() / 3600, 1)]} for k, v in s.items()}},
        "argus": {**ranking(y, raw["test"]), "brier": float(np.mean((p["test"] - y) ** 2)),
                  "n_trees": int(n_iter), "best_params": study.best_params},
        "logistic_regression": ranking(y, lr_test),
        "bootstrap_vs_logistic_regression": boot,
        "policy": {"argus_cost_optimal": report(y, amt, cost_action),
                   "logistic_regression_cost_optimal": report(y, amt, lr_cost_action),
                   "argus_conformal": report(y, amt, action),
                   "logistic_regression_same_flag_rate": report(y, amt, lr_action),
                   "approve_all": report(y, amt, np.zeros(len(y), dtype=int))},
        "conformal": {"alpha_fraud": ALPHA_FRAUD, "alpha_legit": ALPHA_LEGIT, "t_review": t_review, "t_block": t_block,
                      "t_review_cost_optimal": t_cost,
                      "calib_fraud": int(yc.sum())},
        "pr_curve": [{"recall": float(r), "precision": float(q)} for r, q in zip(rec[::step], prec[::step])],
        "seconds": round(time.time() - t0, 1),
    }
    OUT.write_text(json.dumps(out, indent=2))

    a, l, pol = out["argus"], out["logistic_regression"], out["policy"]
    print(f"TEST  Argus PR-AUC {a['pr_auc']:.3f} ROC-AUC {a['roc_auc']:.4f} recall@1%FPR {a['recall_at_1pct_fpr']:.3f}")
    print(f"      LogReg PR-AUC {l['pr_auc']:.3f} ROC-AUC {l['roc_auc']:.4f} recall@1%FPR {l['recall_at_1pct_fpr']:.3f}")
    print("bootstrap", out["bootstrap_vs_logistic_regression"])
    for k, v in pol.items():
        print(f"{k:38s} caught {v['fraud_caught_rate']:.1%} (EUR {v['fraud_amount_caught_rate']:.1%})  "
              f"review {v['review_rate']:.2%}  block {v['block_rate']:.3%}  precision {v['alert_precision']:.1%}  "
              f"cost EUR {v['cost']['total']:,}")
    print(f"thresholds review {t_review:.4f} block {t_block:.4f}; done in {out['seconds']}s")
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--trials", type=int, default=30)
    main(ap.parse_args().trials)
