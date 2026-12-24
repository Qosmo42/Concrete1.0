"""Customer analytics: RFM + K-Means segmentation and a leakage-safe spend predictor.

Segmentation (descriptive) uses the whole history – nothing is predicted, so there is no
leakage concern.

The *spend predictor* is predictive and is built with explicit time cut-offs:
  features(customer, cutoff) use only invoices strictly before ``cutoff``;
  target = revenue in [cutoff, cutoff + 90 days).
Training cut-offs are chosen so that every training target window ends before the
validation cut-off, and the validation window ends at the test cut-off (no overlap).
"""
from __future__ import annotations

import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import silhouette_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from . import config
from .metrics import regression_metrics

SPEND_FEATURES = ["recency_days", "frequency", "monetary", "aov", "n_products", "tenure_days",
                  "avg_gap_days", "spend_30d", "spend_90d", "orders_90d", "items_per_order", "is_uk"]
LOG_FEATURES = ["frequency", "monetary", "aov", "n_products", "spend_30d", "spend_90d", "items_per_order"]


# ---------------------------------------------------------------------------
# RFM
# ---------------------------------------------------------------------------
def rfm_table(sales: pd.DataFrame, snapshot: pd.Timestamp | None = None) -> pd.DataFrame:
    c = sales[sales["CustomerID"].notna()]
    if snapshot is None:
        snapshot = c["InvoiceDate"].max().normalize() + pd.Timedelta(days=1)
    g = c.groupby("CustomerID")
    inv = c.groupby(["CustomerID", "InvoiceNo"])["Revenue"].sum()
    t = pd.DataFrame({
        "recency": (snapshot - g["InvoiceDate"].max()).dt.days,
        "frequency": g["InvoiceNo"].nunique(),
        "monetary": g["Revenue"].sum(),
        "first_purchase": g["InvoiceDate"].min().dt.normalize(),
        "last_purchase": g["InvoiceDate"].max().dt.normalize(),
        "n_products": g["StockCode"].nunique(),
        "quantity": g["Quantity"].sum(),
        "country": g["Country"].agg(lambda s: s.value_counts().index[0]),
    })
    t["aov"] = t["monetary"] / t["frequency"]
    t["max_order"] = inv.groupby(level=0).max()
    t.index = t.index.astype(int)
    t.index.name = "customer_id"
    return t


def _score(series: pd.Series, ascending=True) -> pd.Series:
    """1..5 quintile score (5 = best) robust to ties."""
    r = series.rank(method="first", ascending=ascending)
    return pd.qcut(r, 5, labels=False, duplicates="drop").astype(int) + 1


def rfm_scores(t: pd.DataFrame) -> pd.DataFrame:
    t = t.copy()
    t["R"] = _score(t["recency"], ascending=False)      # recent = high score
    t["F"] = _score(t["frequency"])
    t["M"] = _score(t["monetary"])
    t["rfm_score"] = t["R"] * 100 + t["F"] * 10 + t["M"]

    def seg(r, f):
        if r >= 4 and f >= 4:
            return "Champions"
        if r >= 3 and f >= 3:
            return "Loyal Customers"
        if r >= 3 and f <= 2:
            return "New / Promising"
        if r <= 2 and f >= 3:
            return "At Risk"
        if r == 2:
            return "Hibernating"
        return "Lost"

    t["rfm_segment"] = [seg(r, f) for r, f in zip(t["R"], t["F"])]
    return t


def kmeans_segments(t: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """K-Means on log-scaled, standardised R/F/M. k is chosen by silhouette score."""
    X = np.column_stack([np.log1p(t["recency"]), np.log1p(t["frequency"]), np.log1p(t["monetary"].clip(lower=0))])
    Xs = StandardScaler().fit(X)
    Z = Xs.transform(X)
    rng = np.random.RandomState(config.RANDOM_STATE)
    sample = rng.choice(len(Z), size=min(len(Z), 4000), replace=False)
    ks = [k for k in config.KMEANS_K_RANGE if k < len(Z)]
    if not ks:
        t = t.copy()
        t["cluster"] = 0
        t["cluster_label"] = "All Customers"
        t["pc1"], t["pc2"] = 0.0, 0.0
        prof = (t.groupby("cluster_label")
                .agg(customers=("recency", "size"), recency=("recency", "median"), frequency=("frequency", "median"),
                     monetary=("monetary", "median"), total_revenue=("monetary", "sum"), aov=("aov", "mean"))
                .reset_index())
        prof["revenue_share"] = 1.0
        return t, {"k": 1, "scan": [], "profile": prof.round(3).to_dict("records"),
                   "explained_variance_pca": [0.0, 0.0], "silhouette": 0.0}
    scan = []
    for k in ks:
        km = KMeans(n_clusters=k, n_init=10, random_state=config.RANDOM_STATE).fit(Z)
        sil = float(silhouette_score(Z[sample], km.labels_[sample])) if len(set(km.labels_[sample])) > 1 else 0.0
        scan.append({"k": int(k), "inertia": float(km.inertia_), "silhouette": sil})
    preferred = [s for s in scan if s["k"] in config.KMEANS_PREFERRED_RANGE] or scan
    top = max(s["silhouette"] for s in preferred)
    # richest segmentation whose silhouette is within 5% of the best one (more actionable than k=3 at equal quality)
    best_k = max(s["k"] for s in preferred if s["silhouette"] >= 0.95 * top)
    km = KMeans(n_clusters=best_k, n_init=20, random_state=config.RANDOM_STATE).fit(Z)
    t = t.copy()
    t["cluster"] = km.labels_
    names = _name_clusters(t)
    t["cluster_label"] = t["cluster"].map(names)
    pca = PCA(n_components=2, random_state=config.RANDOM_STATE).fit(Z)
    P = pca.transform(Z)
    t["pc1"], t["pc2"] = P[:, 0], P[:, 1]
    prof = (t.groupby("cluster_label")
            .agg(customers=("recency", "size"), recency=("recency", "median"), frequency=("frequency", "median"),
                 monetary=("monetary", "median"), total_revenue=("monetary", "sum"), aov=("aov", "mean"))
            .reset_index())
    prof["revenue_share"] = prof["total_revenue"] / prof["total_revenue"].sum()
    info = {"k": int(best_k), "scan": scan, "profile": prof.round(3).to_dict("records"),
            "explained_variance_pca": [float(v) for v in pca.explained_variance_ratio_],
            "silhouette": next(s["silhouette"] for s in scan if s["k"] == best_k)}
    return t, info


def _name_clusters(t: pd.DataFrame) -> dict:
    med = t.groupby("cluster")[["recency", "frequency", "monetary"]].median()
    overall = t[["recency", "frequency", "monetary"]].median()
    comp = {}
    for c, r in med.iterrows():
        recent = r["recency"] <= overall["recency"]
        freq = r["frequency"] >= overall["frequency"]
        big = r["monetary"] >= overall["monetary"]
        comp[c] = (recent, freq, big)
    z = (med - med.mean()) / med.std(ddof=0).replace(0, 1)
    score = (z["frequency"] + z["monetary"] - z["recency"]).sort_values(ascending=False)
    names, have_champions = {}, False
    for c in score.index:
        recent, freq, big = comp[c]
        if recent and freq and big and not have_champions:
            n, have_champions = "Champions", True
        elif recent and freq and big:
            n = "Loyal Customers"
        elif recent and (freq or big):
            n = "Loyal Customers"
        elif recent:
            n = "New / Promising"
        elif freq or big:
            n = "At Risk"
        elif med.loc[c, "recency"] >= med["recency"].max():
            n = "Lost / Churned"
        else:
            n = "Hibernating"
        names[c] = n
    # disambiguate duplicates by value rank
    seen = {}
    for c in score.index:
        n = names[c]
        seen[n] = seen.get(n, 0) + 1
        if seen[n] > 1:
            names[c] = f"{n} ({seen[n]})"
    return names


# ---------------------------------------------------------------------------
# Spend prediction (next 90 days)
# ---------------------------------------------------------------------------
def customer_features(sales_c: pd.DataFrame, cutoff: pd.Timestamp) -> pd.DataFrame:
    """Features using only invoices strictly before ``cutoff``."""
    h = sales_c[sales_c["InvoiceDate"] < cutoff]
    if h.empty:
        return pd.DataFrame(columns=SPEND_FEATURES)
    g = h.groupby("CustomerID")
    first, last = g["InvoiceDate"].min(), g["InvoiceDate"].max()
    freq = g["InvoiceNo"].nunique()
    f = pd.DataFrame({
        "recency_days": (cutoff - last).dt.total_seconds() / 86400,
        "frequency": freq,
        "monetary": g["Revenue"].sum(),
        "n_products": g["StockCode"].nunique(),
        "tenure_days": (cutoff - first).dt.total_seconds() / 86400,
    })
    f["aov"] = f["monetary"] / f["frequency"]
    span = (last - first).dt.total_seconds() / 86400
    f["avg_gap_days"] = np.where(freq > 1, span / (freq - 1).clip(lower=1), f["tenure_days"])
    for d in (30, 90):
        w = h[h["InvoiceDate"] >= cutoff - pd.Timedelta(days=d)]
        f[f"spend_{d}d"] = w.groupby("CustomerID")["Revenue"].sum()
    f["orders_90d"] = h[h["InvoiceDate"] >= cutoff - pd.Timedelta(days=90)].groupby("CustomerID")["InvoiceNo"].nunique()
    f["items_per_order"] = g["Quantity"].sum() / f["frequency"]
    f["is_uk"] = (g["Country"].agg(lambda s: s.value_counts().index[0]) == "United Kingdom").astype(float)
    f = f.fillna({"spend_30d": 0.0, "spend_90d": 0.0, "orders_90d": 0.0})
    return f[SPEND_FEATURES]


def _target(sales_c: pd.DataFrame, cutoff: pd.Timestamp, horizon_days: int) -> pd.Series:
    w = sales_c[(sales_c["InvoiceDate"] >= cutoff) & (sales_c["InvoiceDate"] < cutoff + pd.Timedelta(days=horizon_days))]
    return w.groupby("CustomerID")["Revenue"].sum()


def _build_cutoff(sales_c, cutoff, horizon_days):
    X = customer_features(sales_c, cutoff)
    X["y"] = _target(sales_c, cutoff, horizon_days).reindex(X.index).fillna(0.0)
    X["cutoff"] = cutoff
    return X


def _fwd(y):
    return np.sqrt(np.clip(np.asarray(y, dtype=float), 0, None))


def _inv(z):
    return np.square(np.clip(np.asarray(z, dtype=float), 0, None))


def prep_matrix(X: pd.DataFrame) -> np.ndarray:
    """log1p on skewed features – a deterministic transform, no fitted state."""
    M = X[SPEND_FEATURES].copy()
    for c in LOG_FEATURES:
        M[c] = np.log1p(M[c].clip(lower=0))
    return M.values


def _models():
    return {
        "Linear Regression": make_pipeline(StandardScaler(), Ridge(alpha=1.0)),
        "Random Forest": RandomForestRegressor(n_estimators=250, min_samples_leaf=5, max_features=0.6,
                                               n_jobs=2, random_state=config.RANDOM_STATE),
        "XGBoost": None,  # built lazily (optional import)
    }


def _xgb(**kw):
    from xgboost import XGBRegressor
    return XGBRegressor(n_estimators=300, max_depth=3, learning_rate=0.04, subsample=0.8, colsample_bytree=0.8,
                        min_child_weight=5, n_jobs=2, random_state=config.RANDOM_STATE, **kw)


def run_spend_model(sales: pd.DataFrame, model_dir, progress=lambda m: None) -> tuple[dict, pd.Series]:
    """Train/evaluate next-90-day spend models. Returns (results, deployed predictions per customer)."""
    model_dir = Path(model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)
    horizon = config.CUSTOMER_HORIZON_DAYS
    c = sales[sales["CustomerID"].notna()].copy()
    c["CustomerID"] = c["CustomerID"].astype(int)
    start = c["InvoiceDate"].min().normalize()
    max_end = c["InvoiceDate"].max().normalize() + pd.Timedelta(days=1)
    test_cut = max_end - pd.Timedelta(days=horizon)
    val_cut = test_cut - pd.Timedelta(days=horizon)
    train_cuts, cut = [], val_cut - pd.Timedelta(days=horizon)
    while (cut - start).days >= config.CUSTOMER_MIN_HISTORY_DAYS:
        train_cuts.append(cut)
        cut -= pd.Timedelta(days=config.CUSTOMER_CUTOFF_STEP_DAYS)
    train_cuts = sorted(train_cuts)
    if not train_cuts or (val_cut - start).days < config.CUSTOMER_MIN_HISTORY_DAYS:
        raise ValueError("Not enough history to build a customer spend model "
                         f"(need roughly {4 * horizon + config.CUSTOMER_MIN_HISTORY_DAYS} days).")

    parts = {pd.Timestamp(k): _build_cutoff(c, k, horizon) for k in train_cuts + [val_cut, test_cut]}
    tr = pd.concat([parts[k] for k in train_cuts])
    va, te = parts[val_cut], parts[test_cut]
    trva = pd.concat([tr, va])
    ytr_t = _fwd(tr["y"].values)

    results = {
        "horizon_days": horizon,
        "cutoffs": {"train": [str(k.date()) for k in train_cuts], "validation": str(val_cut.date()),
                    "test": str(test_cut.date()), "data_end": str((max_end - pd.Timedelta(days=1)).date())},
        "n": {"train": int(len(tr)), "validation": int(len(va)), "test": int(len(te))},
        "target_note": "Revenue in the 90 days after each cut-off. Customers with no purchase count as 0. "
                       "Models are fitted on sqrt(revenue) (chosen on the validation block: it tames heavy-tailed spend without hiding big customers); all scores are on the original £ scale.",
        "features": SPEND_FEATURES, "models": {}, "baselines": {},
    }
    base_va, base_te = va["spend_90d"].values, te["spend_90d"].values
    results["baselines"]["Last-90-day spend carried forward"] = {
        "val": regression_metrics(va["y"], base_va), "test": regression_metrics(te["y"], base_te)}
    results["baselines"]["Mean spend of training customers"] = {
        "val": regression_metrics(va["y"], np.full(len(va), tr["y"].mean())),
        "test": regression_metrics(te["y"], np.full(len(te), tr["y"].mean()))}

    pred_store, importances, deployed = {}, {}, {}
    makers = {"Linear Regression": lambda: make_pipeline(StandardScaler(), Ridge(alpha=1.0)),
              "Random Forest": lambda: RandomForestRegressor(n_estimators=250, min_samples_leaf=5, max_features=0.6,
                                                             n_jobs=2, random_state=config.RANDOM_STATE),
              "XGBoost": _xgb}
    for name, mk in makers.items():
        t0 = time.time()
        progress(f"Customer spend: training {name}")
        try:
            m_val = mk().fit(prep_matrix(tr), ytr_t)                         # train -> validation score
            p_val = _inv(m_val.predict(prep_matrix(va)))
            m_te = mk().fit(prep_matrix(trva), _fwd(trva["y"].values))     # train+val -> test score
            p_te = _inv(m_te.predict(prep_matrix(te)))
            allp = pd.concat([trva, te])
            m_dep = mk().fit(prep_matrix(allp), _fwd(allp["y"].values))    # everything -> deployment
            joblib.dump({"model": m_dep, "features": SPEND_FEATURES, "name": name},
                        model_dir / f"spend_{name.replace(' ', '_').lower()}.joblib")
            mv, mt = regression_metrics(va["y"], p_val), regression_metrics(te["y"], p_te)
            results["models"][name] = {"status": "ok", "val": mv, "test": mt,
                                       "train_seconds": round(time.time() - t0, 1)}
            pred_store[name] = p_te
            deployed[name] = m_dep
            importances[name] = _spend_importance(name, m_te, te)
        except Exception as exc:
            results["models"][name] = {"status": "failed", "note": f"{exc.__class__.__name__}: {exc}"}

    ok = {k: v for k, v in results["models"].items() if v["status"] == "ok"}
    results["best_model"] = min(ok, key=lambda k: ok[k]["val"]["RMSE"]) if ok else None   # chosen on validation
    results["best_by_test"] = min(ok, key=lambda k: ok[k]["test"]["RMSE"]) if ok else None
    results["importance"] = importances
    results["test_scatter"] = {
        "actual": te["y"].round(2).tolist(),
        **{k: np.round(v, 2).tolist() for k, v in pred_store.items()}} if ok else {}
    results["test_customer_ids"] = [int(i) for i in te.index]

    # deployment predictions: features at end of data -> next 90 days (unknown future)
    preds = pd.Series(dtype=float)
    if results["best_model"]:
        Xnow = customer_features(c, max_end)
        preds = pd.Series(_inv(deployed[results["best_model"]].predict(prep_matrix(Xnow))),
                          index=Xnow.index, name="predicted_90d_spend")
    return results, preds


def _spend_importance(name, model, te) -> dict:
    out = {"native": {}, "permutation": {}}
    try:
        if name == "Random Forest":
            out["native"] = dict(zip(SPEND_FEATURES, model.feature_importances_.tolist()))
        elif name == "XGBoost":
            out["native"] = dict(zip(SPEND_FEATURES, [float(v) for v in model.feature_importances_]))
        else:
            out["native"] = dict(zip(SPEND_FEATURES, np.abs(model.named_steps["ridge"].coef_).tolist()))
        M = prep_matrix(te)
        y = te["y"].values
        rng = np.random.RandomState(config.RANDOM_STATE)
        base = np.sqrt(np.mean((_inv(model.predict(M)) - y) ** 2))
        for j, c in enumerate(SPEND_FEATURES):
            inc = []
            for _ in range(5):
                Mp = M.copy()
                Mp[:, j] = rng.permutation(Mp[:, j])
                inc.append(np.sqrt(np.mean((_inv(model.predict(Mp)) - y) ** 2)) - base)
            out["permutation"][c] = float(np.mean(inc))
    except Exception:
        pass
    return out


def load_spend_model(name: str, model_dir):
    return joblib.load(Path(model_dir) / f"spend_{name.replace(' ', '_').lower()}.joblib")["model"]


def predict_spend(model, features: dict) -> float:
    row = pd.DataFrame([{c: float(features.get(c, 0.0)) for c in SPEND_FEATURES}])
    return float(_inv(model.predict(prep_matrix(row)))[0])


def explain_spend(model, features: dict, reference: pd.DataFrame) -> dict:
    """Occlusion explanation: effect = prediction - prediction with that feature at its typical value."""
    row = pd.DataFrame([{c: float(features.get(c, 0.0)) for c in SPEND_FEATURES}])
    base = float(_inv(model.predict(prep_matrix(row)))[0])
    med = reference[SPEND_FEATURES].median()
    eff = {}
    for c in SPEND_FEATURES:
        alt = row.copy()
        alt[c] = med[c]
        eff[c] = base - float(_inv(model.predict(prep_matrix(alt)))[0])
    top = sorted(eff.items(), key=lambda kv: abs(kv[1]), reverse=True)[:6]
    return {"prediction": base,
            "top_drivers": [{"feature": k, "value": float(row[k].iloc[0]), "typical": float(med[k]), "effect": v}
                            for k, v in top]}
