"""Daily revenue forecasting: Linear Regression, Random Forest, XGBoost, LSTM.

Design (direct multi-horizon forecasting)
-----------------------------------------
Every training example is an (origin day *o*, horizon *h*) pair: use everything known
up to the end of trading day *o* to predict revenue *h* trading days later (h = 1..30).
One model per algorithm is trained over all horizons (``h`` is an input). This avoids the
error compounding of recursive forecasting, and the future forecast is produced exactly
the way it is back-tested.

Leakage safeguards
------------------
* Chronological split of **target days**: 70 % train / 15 % validation / 15 % test. Nothing
  is shuffled; an example belongs to a block by the day it predicts, and its inputs lie
  strictly before that day.
* Features at origin *o* use values up to *o* only (rolling windows end at *o*).
* Scalers are fitted on the training block only.
* Hyper-parameters are tuned on the validation block only; the test block is scored once.
* The "best" model is selected on **validation** RMSE (pooled horizons 1-14), never on test.
* The target is revenue / level (level = mean of the last 12 trading days up to the origin).
  All inputs are scale-free ratios so tree models can follow the Q4 ramp-up instead of being
  capped at the revenue range seen in training. This choice was made on validation data only.
"""
from __future__ import annotations

import itertools
import time
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from . import config
from .metrics import regression_metrics

warnings.filterwarnings("ignore", category=UserWarning)

MODEL_NAMES = ["Linear Regression", "Random Forest", "XGBoost", "LSTM"]
MIN_DAYS = 120
HMAX = 30                      # longest direct horizon (trading days)
H_EVAL = config.BACKTEST_HORIZON   # horizons 1..H_EVAL are pooled for model selection
H_SHOW = (1, 7, 14)            # horizons exposed in the actual-vs-predicted chart

BASE_COLS = ([f"lag_{k}_rel" for k in config.FORECAST_LAGS]
             + [f"roll_mean_{w}_rel" for w in config.ROLL_WINDOWS]
             + [f"roll_std_{w}_rel" for w in (6, 12)])
CAL_COLS = [f"dow_{d}" for d in range(7)] + ["dom", "cal_gap"]
FEATURES = BASE_COLS + CAL_COLS + ["h"]
AUX_COLS = CAL_COLS + ["h"]


# ---------------------------------------------------------------------------
# Features
# ---------------------------------------------------------------------------
def origin_features(values: np.ndarray) -> pd.DataFrame:
    """Scale-free features for every possible origin day (values up to and including it)."""
    s = pd.Series(np.asarray(values, dtype=float))
    level = s.rolling(config.LEVEL_WINDOW).mean()
    f = {}
    for k in config.FORECAST_LAGS:                      # lag_1 = the origin day itself
        f[f"lag_{k}_rel"] = s.shift(k - 1) / level
    for w in config.ROLL_WINDOWS:
        f[f"roll_mean_{w}_rel"] = s.rolling(w).mean() / level
    for w in (6, 12):
        f[f"roll_std_{w}_rel"] = s.rolling(w).std() / level
    df = pd.DataFrame(f)
    df["level"] = level
    return df


def _target_calendar(target_dates: pd.DatetimeIndex, origin_dates: pd.DatetimeIndex) -> pd.DataFrame:
    td = pd.DatetimeIndex(target_dates)
    cal = {f"dow_{d}": (td.dayofweek == d).astype(float) for d in range(7)}
    cal["dom"] = td.day.astype(float)
    cal["cal_gap"] = np.asarray((td - pd.DatetimeIndex(origin_dates)).days, dtype=float)
    return pd.DataFrame(cal)


def make_samples(values: np.ndarray, dates: pd.DatetimeIndex, hmax: int = HMAX) -> pd.DataFrame:
    """All historical (origin, horizon) examples whose target day is inside the history."""
    values = np.asarray(values, dtype=float)
    dates = pd.DatetimeIndex(dates)
    base = origin_features(values)
    ok_origin = base.notna().all(axis=1).values
    frames = []
    n = len(values)
    for h in range(1, hmax + 1):
        o = np.arange(0, n - h)
        o = o[ok_origin[o]]
        if len(o) == 0:
            continue
        b = base.iloc[o].reset_index(drop=True)
        cal = _target_calendar(dates[o + h], dates[o])
        fr = pd.concat([b, cal], axis=1)
        fr["h"] = float(h)
        fr["o"], fr["q"] = o, o + h
        fr["y"] = values[o + h]
        frames.append(fr)
    if not frames:
        cols = FEATURES + ["level", "o", "q", "y", "ratio"]
        return pd.DataFrame(columns=cols)
    out = pd.concat(frames, ignore_index=True)
    out["ratio"] = out["y"] / out["level"]
    return out


def future_samples(values, dates, future_dates) -> pd.DataFrame:
    """One row per future horizon, all sharing the last observed day as origin."""
    values = np.asarray(values, dtype=float)
    dates = pd.DatetimeIndex(dates)
    base = origin_features(values).iloc[[-1]].copy()
    if base.isna().any().any() or not (base["level"].iloc[0] > 0):
        s = pd.Series(values)
        raw_lvl = base["level"].iloc[0]
        lvl = float(raw_lvl) if pd.notna(raw_lvl) and raw_lvl > 0 else (float(s.mean()) if s.mean() > 0 else 1.0)
        base["level"] = lvl
        for k in config.FORECAST_LAGS:
            col = f"lag_{k}_rel"
            if pd.isna(base[col].iloc[0]):
                idx = max(0, len(s) - k)
                base[col] = float(s.iloc[idx]) / lvl
        for w in config.ROLL_WINDOWS:
            col = f"roll_mean_{w}_rel"
            if pd.isna(base[col].iloc[0]):
                base[col] = float(s.tail(w).mean()) / lvl
        for w in (6, 12):
            col = f"roll_std_{w}_rel"
            if pd.isna(base[col].iloc[0]):
                base[col] = (float(s.tail(w).std(ddof=1)) if len(s) > 1 else 0.0) / lvl
        base = base.fillna(0.0)
    n_f = len(future_dates)
    b = pd.concat([base] * n_f, ignore_index=True)
    cal = _target_calendar(pd.DatetimeIndex(future_dates), pd.DatetimeIndex([dates[-1]] * n_f))
    fr = pd.concat([b, cal], axis=1)
    fr["h"] = np.arange(1, n_f + 1, dtype=float)
    fr["o"] = len(values) - 1
    return fr


def future_trading_dates(dates: pd.DatetimeIndex, n: int) -> pd.DatetimeIndex:
    """Next ``n`` trading days, learned from the history.

    * weekdays that essentially never trade (Saturday in this dataset) are skipped
    * a year-end closure seen in the history (a >=4-day gap overlapping 20 Dec - 6 Jan)
      is assumed to repeat on the same calendar days.
    """
    dates = pd.DatetimeIndex(dates)
    share = pd.Series(dates.dayofweek).value_counts(normalize=True)
    active = set(share[share >= 0.03].index)

    def in_window(d):
        return (d.month == 12 and d.day >= 20) or (d.month == 1 and d.day <= 6)

    closed_md = set()
    for i in range(1, len(dates)):
        gap = (dates[i] - dates[i - 1]).days
        if gap >= 4:
            rng = pd.date_range(dates[i - 1] + pd.Timedelta(days=1), dates[i] - pd.Timedelta(days=1))
            if any(in_window(d) for d in rng):
                closed_md.update((d.month, d.day) for d in rng if in_window(d))
    out, d = [], dates[-1]
    while len(out) < n:
        d = d + pd.Timedelta(days=1)
        if d.dayofweek in active and (d.month, d.day) not in closed_md:
            out.append(d)
    return pd.DatetimeIndex(out)


# ---------------------------------------------------------------------------
# Predictors
# ---------------------------------------------------------------------------
class SkPredictor:
    """sklearn-style model predicting revenue / level."""

    def __init__(self, model, name):
        self.model, self.name = model, name

    def predict(self, samples: pd.DataFrame, values=None) -> np.ndarray:
        ratio = np.asarray(self.model.predict(samples[FEATURES].values), dtype=float)
        return np.maximum(ratio * samples["level"].values, 0.0)


class LstmPredictor:
    """LSTM over the last ``window`` days up to the origin (divided by the origin level)."""

    def __init__(self, model, scaler_aux, window):
        self.model, self.scaler_aux, self.window = model, scaler_aux, window
        self.name = "LSTM"

    def arrays(self, samples: pd.DataFrame, values: np.ndarray):
        vals = np.asarray(values, dtype=float)
        o = samples["o"].values.astype(int)
        lv = samples["level"].values
        seq = np.stack([vals[i - self.window + 1:i + 1] / l - 1.0 for i, l in zip(o, lv)])[..., None]
        aux = self.scaler_aux.transform(samples[AUX_COLS].values)
        return seq.astype("float32"), aux.astype("float32")

    def predict(self, samples: pd.DataFrame, values) -> np.ndarray:
        seq, aux = self.arrays(samples, values)
        ratio = self.model.predict([seq, aux], verbose=0, batch_size=512).ravel() + 1.0
        return np.maximum(ratio * samples["level"].values, 0.0)


def forecast_future(predictor, values, dates, n: int):
    fdates = future_trading_dates(dates, n)
    fs = future_samples(values, dates, fdates)
    return fdates, predictor.predict(fs, values)


# ---------------------------------------------------------------------------
# Models & grids (tuned on validation only)
# ---------------------------------------------------------------------------
def _grid(d):
    keys = list(d)
    return [dict(zip(keys, v)) for v in itertools.product(*d.values())]


RF_GRID = _grid({"max_depth": [6, None], "min_samples_leaf": [10, 30], "max_features": [0.5, 1.0]})
XGB_GRID = _grid({"max_depth": [2, 3, 4], "learning_rate": [0.03, 0.08],
                  "n_estimators": [150, 400], "min_child_weight": [5, 20]})


def _make_model(name, params):
    if name == "Linear Regression":
        return make_pipeline(StandardScaler(), LinearRegression())
    if name == "Random Forest":
        return RandomForestRegressor(n_estimators=150, random_state=config.RANDOM_STATE, n_jobs=2, **params)
    if name == "XGBoost":
        from xgboost import XGBRegressor
        return XGBRegressor(subsample=0.8, colsample_bytree=0.8, reg_lambda=1.0, n_jobs=2,
                            random_state=config.RANDOM_STATE, objective="reg:squarederror", **params)
    raise ValueError(name)


def _rmse(a, b):
    return float(np.sqrt(np.mean((np.asarray(a) - np.asarray(b)) ** 2)))


# ---------------------------------------------------------------------------
# LSTM
# ---------------------------------------------------------------------------
def _ensure_keras_home() -> None:
    """Point KERAS_HOME at a writable project dir if ~/.keras cannot be written."""
    import os
    if os.environ.get("KERAS_HOME"):
        return
    default_dir = Path.home() / ".keras"
    try:
        default_dir.mkdir(parents=True, exist_ok=True)
        probe = default_dir / ".write_test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
    except OSError:
        fallback = config.BASE_DIR / ".runtime" / "keras"
        fallback.mkdir(parents=True, exist_ok=True)
        os.environ["KERAS_HOME"] = str(fallback)


def _lstm_available() -> tuple[bool, str]:
    try:
        _ensure_keras_home()
        import keras  # noqa: F401
        return True, ""
    except Exception as exc:  # pragma: no cover - environment dependent
        return False, (f"TensorFlow/Keras not available ({exc.__class__.__name__}). "
                       "Install tensorflow-cpu to enable the LSTM.")


def _build_lstm(window, n_aux):
    import keras
    from keras import layers
    seq_in = keras.Input(shape=(window, 1), name="history")
    aux_in = keras.Input(shape=(n_aux,), name="target_calendar")
    x = layers.LSTM(32)(seq_in)
    x = layers.Dropout(0.1)(x)
    z = layers.Concatenate()([x, aux_in])
    z = layers.Dense(24, activation="relu")(z)
    out = layers.Dense(1)(z)
    model = keras.Model([seq_in, aux_in], out)
    model.compile(optimizer=keras.optimizers.Adam(1e-3), loss="mse")
    return model


def _train_lstm(values, train_s, val_s, window, epochs=120, fixed_epochs=None, seed=config.RANDOM_STATE):
    import keras
    keras.utils.set_random_seed(seed)
    scaler_aux = StandardScaler().fit(train_s[AUX_COLS].values)          # train block only
    tmp = LstmPredictor(None, scaler_aux, window)
    Xs, Xa = tmp.arrays(train_s, values)
    ytr = (train_s["ratio"].values - 1.0).astype("float32")
    model = _build_lstm(window, Xa.shape[1])
    if fixed_epochs is None:
        Vs, Va = tmp.arrays(val_s, values)
        yva = (val_s["ratio"].values - 1.0).astype("float32")
        cb = [keras.callbacks.EarlyStopping(monitor="val_loss", patience=12, restore_best_weights=True)]
        hist = model.fit([Xs, Xa], ytr, validation_data=([Vs, Va], yva), epochs=epochs,
                         batch_size=64, shuffle=True, verbose=0, callbacks=cb)
    else:
        hist = model.fit([Xs, Xa], ytr, epochs=fixed_epochs, batch_size=64, shuffle=True, verbose=0)
    return model, scaler_aux, hist.history


# ---------------------------------------------------------------------------
# Evaluation helpers
# ---------------------------------------------------------------------------
def _eval_block(samples: pd.DataFrame, pred: np.ndarray, y_train_series) -> dict:
    """Metrics for one block: horizon-1 (one-step) and pooled horizons 1..H_EVAL."""
    y = samples["y"].values
    h = samples["h"].values
    m1 = h == 1
    pooled = h <= H_EVAL
    out = {"h1": regression_metrics(y[m1], pred[m1], y_train_series),
           "pooled": regression_metrics(y[pooled], pred[pooled], y_train_series)}
    out["pooled"]["horizons"] = f"1-{H_EVAL}"
    out["by_horizon"] = {int(k): {"MAE": float(np.mean(np.abs(pred[h == k] - y[h == k]))),
                                  "RMSE": _rmse(pred[h == k], y[h == k]),
                                  "n": int((h == k).sum())}
                         for k in range(1, HMAX + 1) if (h == k).any()}
    return out


def _baseline_pred(samples: pd.DataFrame, values: np.ndarray, kind: str) -> np.ndarray:
    o, q, h = samples["o"].values.astype(int), samples["q"].values.astype(int), samples["h"].values.astype(int)
    if kind == "last":
        return values[o]
    if kind == "level":
        return samples["level"].values
    if kind == "seasonal":      # same weekday in the most recent *known* week (6 trading days back per week)
        m = np.ceil(h / 6.0).astype(int)
        idx = np.clip(q - 6 * m, 0, None)
        return values[idx]
    raise ValueError(kind)


# ---------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------
def run_forecasting(daily: pd.DataFrame, model_dir, horizon: int = 30, progress=lambda m: None) -> dict:
    """Train, evaluate and persist all forecasting models. Returns a JSON-safe dict."""
    model_dir = Path(model_dir)
    if len(daily) < MIN_DAYS:
        raise ValueError(f"Need at least {MIN_DAYS} trading days for forecasting; found {len(daily)}.")
    model_dir.mkdir(parents=True, exist_ok=True)
    horizon = min(int(horizon), HMAX)
    dates = pd.DatetimeIndex(daily.index)
    values = daily["revenue"].values.astype(float)

    S = make_samples(values, dates)
    q_valid = np.sort(S.loc[S["h"] == 1, "q"].unique())          # target days that have a 1-step example
    n = len(q_valid)
    n_tr, n_va = int(n * config.TRAIN_FRAC), int(n * config.VAL_FRAC)
    tr_q, va_q, te_q = q_valid[:n_tr], q_valid[n_tr:n_tr + n_va], q_valid[n_tr + n_va:]
    S_tr = S[S["q"] <= tr_q[-1]]
    S_va = S[(S["q"] >= va_q[0]) & (S["q"] <= va_q[-1])]
    S_te = S[S["q"] >= te_q[0]]
    S_trva = S[S["q"] <= va_q[-1]]
    y_train_series = values[: tr_q[-1] + 1]

    split = {
        "n_total_days": int(len(daily)), "n_target_days": int(n),
        "n_train": int(len(tr_q)), "n_val": int(len(va_q)), "n_test": int(len(te_q)),
        "n_examples_train": int(len(S_tr)), "n_examples_val": int(len(S_va)), "n_examples_test": int(len(S_te)),
        "train_start": str(dates[tr_q[0]].date()), "train_end": str(dates[tr_q[-1]].date()),
        "val_start": str(dates[va_q[0]].date()), "val_end": str(dates[va_q[-1]].date()),
        "test_start": str(dates[te_q[0]].date()), "test_end": str(dates[te_q[-1]].date()),
        "horizons": f"1-{HMAX}", "pooled_horizons": f"1-{H_EVAL}",
    }
    results: dict = {"models": {}, "baselines": {}, "split": split, "features": FEATURES, "horizon_max": HMAX}

    # chart payload: val+test predictions for a few horizons
    pred_store = {"horizons": {}}
    blocks = pd.concat([S_va.assign(block="validation"), S_te.assign(block="test")], ignore_index=True)

    def store(name, pred):
        for hh in H_SHOW:
            m = (blocks["h"].values == hh)
            slot = pred_store["horizons"].setdefault(str(hh), {
                "dates": [str(dates[int(q)].date()) for q in blocks.loc[m, "q"]],
                "split": blocks.loc[m, "block"].tolist(),
                "actual": blocks.loc[m, "y"].tolist(), "models": {}})
            slot["models"][name] = np.asarray(pred)[m].tolist()

    # ---- baselines (defined a priori, no training) ---------------------------
    for bname, kind in (("Naive (last value)", "last"), ("12-day average", "level"),
                        ("Seasonal naive (same weekday)", "seasonal")):
        pv, pt = _baseline_pred(S_va, values, kind), _baseline_pred(S_te, values, kind)
        results["baselines"][bname] = {"val": _eval_block(S_va, pv, y_train_series),
                                       "test": _eval_block(S_te, pt, y_train_series)}
        store(bname, np.concatenate([pv, pt]))

    predictors, deploy, importances = {}, {}, {}
    S_all = S

    # ---- sklearn-style models ------------------------------------------------
    for name, grid in (("Linear Regression", [{}]), ("Random Forest", RF_GRID), ("XGBoost", XGB_GRID)):
        t0 = time.time()
        progress(f"Forecasting: tuning/training {name}")
        try:
            va_eval = S_va[S_va["h"] <= H_EVAL]
            best_params, best_rmse, tuning = None, np.inf, []
            for params in grid:                                           # tune on validation only
                m = _make_model(name, params).fit(S_tr[FEATURES].values, S_tr["ratio"].values)
                r = _rmse(m.predict(va_eval[FEATURES].values) * va_eval["level"].values, va_eval["y"].values)
                tuning.append({**params, "val_rmse": r})
                if r < best_rmse:
                    best_params, best_rmse = params, r
            m_val = _make_model(name, best_params).fit(S_tr[FEATURES].values, S_tr["ratio"].values)
            p_val = SkPredictor(m_val, name).predict(S_va)
            m_eval = _make_model(name, best_params).fit(S_trva[FEATURES].values, S_trva["ratio"].values)
            pe = SkPredictor(m_eval, name)
            p_te = pe.predict(S_te)
            m_dep = _make_model(name, best_params).fit(S_all[FEATURES].values, S_all["ratio"].values)
            # walk-forward (expanding-window) CV over target-day blocks of train+val
            cv = []
            edges = np.array_split(np.concatenate([tr_q, va_q]), 6)
            for k in range(1, 6):
                if not len(edges[k - 1]) or not len(edges[k]):
                    continue
                tr_part = S[S["q"] <= edges[k - 1][-1]]
                te_part = S[(S["q"] >= edges[k][0]) & (S["q"] <= edges[k][-1]) & (S["h"] <= H_EVAL)]
                if len(tr_part) >= 5 and len(te_part) >= 1:
                    mm = _make_model(name, best_params).fit(tr_part[FEATURES].values, tr_part["ratio"].values)
                    cv.append(_rmse(mm.predict(te_part[FEATURES].values) * te_part["level"].values, te_part["y"].values))
            ev_val, ev_te = _eval_block(S_va, p_val, y_train_series), _eval_block(S_te, p_te, y_train_series)
            results["models"][name] = {
                "status": "ok", "best_params": best_params, "tuning": tuning,
                "val": ev_val["h1"], "test": ev_te["h1"],
                "multistep": {"val": ev_val["pooled"], "test": ev_te["pooled"]},
                "by_horizon": ev_te["by_horizon"],
                "cv_rmse_mean": float(np.mean(cv)) if cv else None, "cv_rmse_std": float(np.std(cv)) if cv else None,
                "train_seconds": round(time.time() - t0, 1),
            }
            store(name, np.concatenate([p_val, p_te]))
            predictors[name], deploy[name] = pe, SkPredictor(m_dep, name)
            joblib.dump({"model": m_dep, "features": FEATURES, "name": name, "best_params": best_params},
                        model_dir / f"forecast_{name.replace(' ', '_').lower()}.joblib")
            importances[name] = _importance(name, m_eval, S_te)
        except Exception as exc:
            results["models"][name] = {"status": "failed", "note": f"{exc.__class__.__name__}: {exc}"}

    # ---- LSTM -----------------------------------------------------------------
    ok, why = _lstm_available()
    if not ok:
        results["models"]["LSTM"] = {"status": "skipped", "note": why}
    elif len(tr_q) < 60:
        results["models"]["LSTM"] = {"status": "skipped", "note": "Too few training days for an LSTM."}
    else:
        t0 = time.time()
        progress("Forecasting: training LSTM")
        try:
            window = config.LSTM_WINDOW
            S_tr_l, S_va_l = S_tr[S_tr["o"] >= window - 1], S_va[S_va["o"] >= window - 1]
            m, sa, hist = _train_lstm(values, S_tr_l, S_va_l, window)
            lp = LstmPredictor(m, sa, window)
            p_val, p_te = lp.predict(S_va, values), lp.predict(S_te, values)
            best_epoch = int(np.argmin(hist["val_loss"]) + 1)
            m2, sa2, _ = _train_lstm(values, S_all[S_all["o"] >= window - 1], None, window, fixed_epochs=best_epoch)
            m2.save(model_dir / "forecast_lstm.keras")
            joblib.dump({"scaler_aux": sa2, "window": window, "best_epoch": best_epoch},
                        model_dir / "forecast_lstm_meta.joblib")
            ev_val, ev_te = _eval_block(S_va, p_val, y_train_series), _eval_block(S_te, p_te, y_train_series)
            results["models"]["LSTM"] = {
                "status": "ok",
                "best_params": {"window": window, "units": 32, "best_epoch": best_epoch, "optimizer": "Adam(1e-3)"},
                "val": ev_val["h1"], "test": ev_te["h1"],
                "multistep": {"val": ev_val["pooled"], "test": ev_te["pooled"]},
                "by_horizon": ev_te["by_horizon"],
                "note": "Trained on the train block with early stopping on validation; not refit before the test "
                        "score. Walk-forward CV is not run for the LSTM (cost).",
                "train_seconds": round(time.time() - t0, 1),
                "history": {"loss": [float(v) for v in hist["loss"]],
                            "val_loss": [float(v) for v in hist["val_loss"]]},
            }
            store("LSTM", np.concatenate([p_val, p_te]))
            predictors["LSTM"], deploy["LSTM"] = lp, LstmPredictor(m2, sa2, window)
        except Exception as exc:
            results["models"]["LSTM"] = {"status": "failed", "note": f"{exc.__class__.__name__}: {exc}"}

    # ---- selection on VALIDATION pooled RMSE (never on test) -----------------------
    ok_models = {k: v for k, v in results["models"].items() if v.get("status") == "ok"}
    results["best_model"] = (min(ok_models, key=lambda k: ok_models[k]["multistep"]["val"]["RMSE"])
                             if ok_models else None)
    results["best_by_test"] = (min(ok_models, key=lambda k: ok_models[k]["multistep"]["test"]["RMSE"])
                               if ok_models else None)
    best_base = min(results["baselines"], key=lambda k: results["baselines"][k]["test"]["pooled"]["RMSE"])
    results["best_baseline"] = best_base
    base_rmse = results["baselines"][best_base]["test"]["pooled"]["RMSE"]
    results["beats_best_baseline"] = {k: bool(v["multistep"]["test"]["RMSE"] < base_rmse)
                                      for k, v in ok_models.items()}

    # ---- future forecast (deployed models, direct) -------------------------------
    progress("Forecasting: producing future forecast")
    fdates = future_trading_dates(dates, horizon)
    fut = {"dates": [str(d.date()) for d in fdates], "models": {}}
    fs = future_samples(values, dates, fdates)
    for name, pred in deploy.items():
        fut["models"][name] = pred.predict(fs, values).tolist()
    if results["best_model"]:
        bh = results["models"][results["best_model"]]["by_horizon"]
        fut["band_rmse_by_h"] = [bh.get(i + 1, bh.get(max(bh)))["RMSE"] for i in range(len(fdates))]
        fut["band_note"] = ("Approximate 80% band = forecast ± 1.28 × the selected model's test RMSE at that "
                            "horizon. It reflects historical error, not a guarantee.")
    results["future"] = fut
    results["predictions"] = pred_store
    results["importance"] = importances
    results["series"] = {"dates": [str(d.date()) for d in dates], "revenue": values.tolist()}
    results["limitations"] = [
        f"Only {len(daily)} trading days (about {len(daily) / 305:.1f} year) are available, so yearly seasonality "
        "(for example the Q4 peak) is seen once and cannot be reliably learned.",
        "Daily revenue is dominated by a few very large wholesale orders, which limits day-level accuracy; "
        "scores should be read against the naive baselines, which are shown alongside the models.",
        f"Forecasts are direct (one model, horizon 1-{HMAX} trading days); error grows with the horizon.",
    ]
    return results


def _importance(name, model, S_te) -> dict:
    native, perm = {}, {}
    try:
        if name == "Random Forest":
            native = dict(zip(FEATURES, model.feature_importances_.tolist()))
        elif name == "XGBoost":
            native = dict(zip(FEATURES, [float(v) for v in model.feature_importances_]))
        elif name == "Linear Regression":
            native = dict(zip(FEATURES, np.abs(model.named_steps["linearregression"].coef_).tolist()))
    except Exception:
        pass
    try:  # permutation importance: increase in revenue-scale RMSE when a feature is shuffled (test block)
        S = S_te[S_te["h"] <= H_EVAL]
        Xv, lv, y = S[FEATURES].values, S["level"].values, S["y"].values
        rng = np.random.RandomState(config.RANDOM_STATE)
        base = _rmse(model.predict(Xv) * lv, y)
        for j, c in enumerate(FEATURES):
            inc = []
            for _ in range(10):
                Xp = Xv.copy()
                Xp[:, j] = rng.permutation(Xp[:, j])
                inc.append(_rmse(model.predict(Xp) * lv, y) - base)
            perm[c] = float(np.mean(inc))
    except Exception:
        pass
    return {"native": native, "permutation": perm}


# ---------------------------------------------------------------------------
# Deployed models (used by the Django app for live predictions)
# ---------------------------------------------------------------------------
def available_deployed_models(model_dir) -> list[str]:
    model_dir = Path(model_dir)
    avail = []
    for name in MODEL_NAMES:
        if name == "LSTM":
            if (model_dir / "forecast_lstm.keras").exists() and (model_dir / "forecast_lstm_meta.joblib").exists():
                ok, _ = _lstm_available()
                if ok:
                    avail.append(name)
        elif (model_dir / f"forecast_{name.replace(' ', '_').lower()}.joblib").exists():
            avail.append(name)
    return avail


def load_deployed(name: str, model_dir):
    model_dir = Path(model_dir)
    if name == "LSTM":
        _ensure_keras_home()
        import keras
        meta = joblib.load(model_dir / "forecast_lstm_meta.joblib")
        model_path = model_dir / "forecast_lstm.keras"
        try:
            m = keras.models.load_model(model_path, compile=False)
        except (TypeError, ValueError):
            # Fallback when .keras config was saved by a newer Keras minor version
            # (e.g., Keras 3.16+ adding input_axes/output_axes to initializers).
            m = _build_lstm(meta["window"], len(AUX_COLS))
            m.load_weights(model_path)
        return LstmPredictor(m, meta["scaler_aux"], meta["window"])
    blob = joblib.load(model_dir / f"forecast_{name.replace(' ', '_').lower()}.joblib")
    return SkPredictor(blob["model"], name)


def explain_prediction(predictor, values, dates, horizon_days: int) -> dict:
    """Occlusion-style local explanation for the forecast ``horizon_days`` trading days ahead.

    Each feature is replaced in turn by its average over the history; the change in predicted
    revenue is that feature's contribution (positive = pushed the forecast up). Works with any
    sklearn-style model; not available for the LSTM.
    """
    if not isinstance(predictor, SkPredictor):
        return {"available": False, "reason": "Local feature attribution is implemented for the "
                                              "Linear Regression, Random Forest and XGBoost models."}
    dates = pd.DatetimeIndex(dates)
    fdates = future_trading_dates(dates, horizon_days)
    row = future_samples(values, dates, fdates).iloc[[-1]]
    max_h = max(1, min(HMAX, len(values) - config.LEVEL_WINDOW))
    hist = make_samples(values, dates, hmax=max_h)
    if len(hist):
        means = hist[FEATURES].mean()
    else:
        means = row[FEATURES].iloc[0].copy()
        of = origin_features(values)
        for c in BASE_COLS:
            val = float(of[c].dropna().mean()) if of[c].notna().any() else (0.2 if "std" in c else 1.0)
            means[c] = val
    lvl = float(row["level"].iloc[0])
    base = float(predictor.model.predict(row[FEATURES].values)[0]) * lvl
    effects = {}
    for c in FEATURES:
        alt = row[FEATURES].copy()
        alt[c] = means[c]
        effects[c] = base - float(predictor.model.predict(alt.values)[0]) * lvl
    top = sorted(effects.items(), key=lambda kv: abs(kv[1]), reverse=True)[:8]
    return {"available": True, "target_date": str(fdates[-1].date()), "prediction": max(base, 0.0), "level": lvl,
            "top_drivers": [{"feature": k, "value": float(row[k].iloc[0]), "effect": v} for k, v in top]}
