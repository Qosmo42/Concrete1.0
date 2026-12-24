"""Real-time single-event scoring, live forecast anchoring, and batch prediction (no DB overwrite)."""
from __future__ import annotations

import datetime as dt
import io
import random
import threading
import uuid
from pathlib import Path

import numpy as np
import pandas as pd
from django.conf import settings
from django.core.cache import cache
from django.db.models import Avg, Count, Max, Sum
from django.utils import timezone
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

from ml import anomalies as ml_anomalies
from ml import config as ml_config
from ml import customers as ml_customers
from ml import data as ml_data
from ml import forecasting as ml_forecasting
from ml import products as ml_products

from ..models import CustomerProfile, ProductStat, RealTimeEvent, Transaction
from . import models_cache
from . import queries as Q

_inv_lock = threading.Lock()
_inv_state: dict = {"version": None, "obj": None}

SAMPLE_PRODUCTS = [
    ("85123A", "WHITE HANGING HEART T-LIGHT HOLDER", 2.95),
    ("22423", "REGENCY CAKESTAND 3 TIER", 12.75),
    ("85099B", "JUMBO BAG RED RETROSPOT", 2.08),
    ("47566", "PARTY BUNTING", 4.95),
    ("84879", "ASSORTED COLOUR BIRD ORNAMENT", 1.69),
    ("22720", "SET OF 3 CAKE TINS PANTRY DESIGN", 4.95),
    ("23084", "RABBIT NIGHT LIGHT", 2.08),
    ("22086", "PAPER CHAIN KIT 50'S CHRISTMAS", 2.95),
]
SAMPLE_COUNTRIES = ["United Kingdom", "Germany", "France", "EIRE", "Netherlands", "Spain", "Australia", "Switzerland"]


def _get_inv_scorer():
    ver = Q.data_version()
    with _inv_lock:
        if _inv_state["version"] == ver and _inv_state["obj"] is not None:
            return _inv_state["obj"]
        rows = Transaction.objects.values("invoice_no").annotate(
            rev=Sum("revenue"), qty=Sum("quantity"), lines=Count("stock_code", distinct=True),
            mean_price=Avg("unit_price"), max_line_qty=Max("quantity"),
        )
        inv = pd.DataFrame(list(rows)).rename(columns={"rev": "revenue", "qty": "quantity"})
        if inv.empty:
            _inv_state.update(version=ver, obj=None)
            return None
        cols = ["revenue", "quantity", "lines", "mean_price", "max_line_qty"]
        X = np.log1p(inv[cols].clip(lower=0))
        scaler = StandardScaler().fit(X)
        iso = IsolationForest(
            n_estimators=150, contamination=ml_config.INVOICE_ANOMALY_CONTAMINATION,
            random_state=ml_config.RANDOM_STATE, n_jobs=2,
        ).fit(scaler.transform(X))
        sample = inv.sample(min(len(inv), 250), random_state=42)
        obj = {
            "scaler": scaler,
            "iso": iso,
            "med_rev": float(inv["revenue"].median()) or 1.0,
            "q": {c: float(inv[c].quantile(0.995)) for c in ("revenue", "quantity", "max_line_qty", "mean_price")},
            "sample_qty": [int(x) for x in sample["quantity"]],
            "sample_rev": [round(float(x), 2) for x in sample["revenue"]],
        }
        _inv_state.update(version=ver, obj=obj)
        return obj


def _score_invoice_fast(revenue: float, quantity: int, lines: int, mean_price: float) -> dict:
    sc = _get_inv_scorer()
    if sc is None:
        return {"is_anomaly": False, "score": 0.0, "x_median": 1.0, "reason": "No baseline dataset loaded"}
    max_line_qty = max(1, quantity // max(lines, 1))
    pt = np.log1p(np.clip(np.array([[revenue, quantity, lines, mean_price, max_line_qty]], dtype=float), 0, None))
    pt_s = sc["scaler"].transform(pt)
    score = float(-sc["iso"].score_samples(pt_s)[0])
    is_anomaly = bool(sc["iso"].predict(pt_s)[0] == -1)
    x_med = revenue / sc["med_rev"]
    q = sc["q"]
    reasons = []
    if revenue > q["revenue"]:
        reasons.append(f"order value {x_med:.1f}x median invoice (£{sc['med_rev']:,.0f})")
    if quantity > q["quantity"] or max_line_qty > q["max_line_qty"]:
        reasons.append("very large quantity")
    if mean_price > q["mean_price"]:
        reasons.append("unusually high unit price")
    if not reasons:
        reasons.append("atypical order combination" if is_anomaly else f"normal order ({x_med:.1f}x median)")
    return {"is_anomaly": is_anomaly, "score": round(score, 3), "x_median": round(x_med, 2), "reason": "; ".join(reasons),
            "median_invoice": round(sc["med_rev"], 2),
            "sample_qty": sc["sample_qty"], "sample_rev": sc["sample_rev"]}


def _abc_thresholds():
    def _calc():
        rows = list(ProductStat.objects.values_list("revenue", "abc_class"))
        if not rows:
            return {"a_min": 5000.0, "b_min": 1000.0}
        return {
            "a_min": float(min((r[0] for r in rows if r[1] == "A"), default=5000.0)),
            "b_min": float(min((r[0] for r in rows if r[1] == "B"), default=1000.0)),
        }
    return Q.cached(["rt_abc_thresholds"], _calc)


def _best_forecast_model() -> str | None:
    fc = Q.artifact("forecast") or {}
    deployed = ml_forecasting.available_deployed_models(settings.MODEL_DIR)
    ok = [k for k, v in fc.get("models", {}).items() if v.get("status") == "ok"] or deployed
    if not ok:
        return None
    best = fc.get("best_model")
    return best if best in ok else ok[0]


def _best_spend_model() -> str | None:
    sp = Q.artifact("spend") or {}
    ok = [k for k, v in sp.get("models", {}).items() if v.get("status") == "ok"]
    if not ok:
        return None
    best = sp.get("best_model")
    return best if best in ok else ok[0]


def random_event_payload() -> dict:
    spike = random.random() < 0.22
    code, desc, price = random.choice(SAMPLE_PRODUCTS)
    if spike:
        qty = random.randint(400, 3200)
        unit_price = round(price * random.uniform(1.5, 8.0), 2)
    else:
        qty = random.randint(2, 120)
        unit_price = round(price * random.uniform(0.85, 1.2), 2)
    cid = None
    n_c = CustomerProfile.objects.count()
    if n_c and random.random() < 0.8:
        cid = int(CustomerProfile.objects.values_list("customer_id", flat=True)[random.randrange(n_c)])
    now = timezone.now().replace(second=0, microsecond=0)
    return {
        "invoice_no": f"LIVE-{random.randint(10000, 99999)}",
        "stock_code": code,
        "description": desc,
        "quantity": qty,
        "unit_price": unit_price,
        "event_time": now.strftime("%Y-%m-%dT%H:%M"),
        "customer_id": cid,
        "country": random.choice(SAMPLE_COUNTRIES),
    }


def ingest_event(body: dict) -> dict:
    qty = int(float(body.get("quantity", 1)))
    unit_price = float(body.get("unit_price", 0))
    if qty < 1 or unit_price <= 0:
        raise ValueError("Quantity must be >= 1 and unit price must be > 0.")
    invoice_no = str(body.get("invoice_no") or f"LIVE-{random.randint(10000, 99999)}").strip()[:30]
    stock_code = str(body.get("stock_code") or "NEW-SKU").strip().upper()[:30]
    desc = str(body.get("description") or "").strip().upper()[:200]
    if not desc:
        found_desc = ProductStat.objects.filter(stock_code=stock_code).values_list("description", flat=True).first()
        desc = found_desc or stock_code
    country = str(body.get("country") or "United Kingdom").strip()[:60]
    raw_time = (body.get("event_time") or "").strip()
    if raw_time:
        event_time = pd.Timestamp(raw_time).to_pydatetime().replace(tzinfo=None)
    else:
        event_time = timezone.now().replace(microsecond=0)

    raw_cid = body.get("customer_id")
    customer_id = int(raw_cid) if raw_cid not in (None, "") else None
    revenue = round(qty * unit_price, 2)

    anom = _score_invoice_fast(revenue, qty, 1, unit_price)
    ps = ProductStat.objects.filter(stock_code=stock_code).first()
    if ps:
        abc_class = ps.abc_class
    else:
        th = _abc_thresholds()
        est_annual = revenue * 52.0
        abc_class = "A" if est_annual >= th["a_min"] else ("B" if est_annual >= th["b_min"] else "C")

    pred_90d = None
    sp_model_name = _best_spend_model()
    if customer_id is not None and sp_model_name:
        prof = CustomerProfile.objects.filter(customer_id=customer_id).first()
        if prof:
            feats = {
                "recency_days": 0.0,
                "frequency": float(prof.frequency + 1),
                "monetary": float(prof.monetary + revenue),
                "aov": float((prof.monetary + revenue) / (prof.frequency + 1)),
                "n_products": float(prof.n_products + (0 if ps else 1)),
                "tenure_days": float(max((event_time.date() - prof.first_purchase).days, 1)),
                "avg_gap_days": float(max(prof.recency, 1)),
                "spend_30d": float(revenue),
                "spend_90d": float(revenue),
                "orders_90d": 1.0,
                "items_per_order": float(qty),
                "is_uk": 1.0 if country == "United Kingdom" else 0.0,
            }
        else:
            feats = {
                "recency_days": 0.0, "frequency": 1.0, "monetary": revenue, "aov": revenue,
                "n_products": 1.0, "tenure_days": 1.0, "avg_gap_days": 1.0, "spend_30d": revenue,
                "spend_90d": revenue, "orders_90d": 1.0, "items_per_order": float(qty),
                "is_uk": 1.0 if country == "United Kingdom" else 0.0,
            }
        try:
            mdl = models_cache.spend_model(sp_model_name)
            pred_90d = round(ml_customers.predict_spend(mdl, feats), 2)
        except Exception:
            pred_90d = None

    ev = RealTimeEvent.objects.create(
        invoice_no=invoice_no, stock_code=stock_code, description=desc, quantity=qty,
        unit_price=unit_price, revenue=revenue, event_time=event_time, customer_id=customer_id,
        country=country, is_anomaly=anom["is_anomaly"], anomaly_score=anom["score"],
        anomaly_reason=anom["reason"][:300], abc_class=abc_class, predicted_customer_90d=pred_90d,
    )
    snap = stream_snapshot()
    snap["latest"] = _serialize_event(ev)
    snap["latest"]["x_median"] = anom["x_median"]
    return snap


def _serialize_event(ev: RealTimeEvent) -> dict:
    return {
        "id": ev.id,
        "invoice_no": ev.invoice_no,
        "stock_code": ev.stock_code,
        "description": ev.description,
        "quantity": ev.quantity,
        "unit_price": round(ev.unit_price, 2),
        "revenue": round(ev.revenue, 2),
        "event_time": ev.event_time.strftime("%Y-%m-%d %H:%M"),
        "customer_id": ev.customer_id,
        "country": ev.country,
        "is_anomaly": ev.is_anomaly,
        "anomaly_score": round(ev.anomaly_score, 3),
        "anomaly_reason": ev.anomaly_reason,
        "abc_class": ev.abc_class,
        "predicted_customer_90d": ev.predicted_customer_90d,
    }


def realtime_forecast(horizon: int = 7, model_name: str | None = None) -> dict | None:
    model_name = model_name or _best_forecast_model()
    if not model_name:
        return None
    today = pd.Timestamp.today().normalize()
    ev_qs = RealTimeEvent.objects.order_by("event_time").values("event_time", "revenue")
    ev_df = pd.DataFrame(list(ev_qs))

    d = Q.full_daily_series() if Q.has_data() else pd.DataFrame()
    if not ev_df.empty:
        ev_df["date"] = pd.to_datetime(ev_df["event_time"]).dt.normalize()
        ev_daily = ev_df.groupby("date")["revenue"].sum().sort_index()
    else:
        ev_daily = pd.Series(dtype=float)

    # Build a continuous recent trading-day series anchored to today
    if len(ev_daily) >= 14:
        values = ev_daily.values.astype(float)
        dates = pd.DatetimeIndex(ev_daily.index)
        source = "live_stream"
    elif Q.has_data():
        base_vals = Q.cached(
            ["rt_base_tail24"],
            lambda: d["revenue"].tail(24).values.astype(float).tolist() if not d.empty else [],
        )
        if not base_vals:
            return None
        base_arr = np.array(base_vals, dtype=float)
        if not ev_daily.empty:
            today_rev = float(ev_daily.get(today, ev_daily.iloc[-1]))
            base_arr = np.append(base_arr[-23:], today_rev)
            source = "hybrid_live"
        else:
            source = "anchored_baseline"
        ds = []
        cur = today
        while len(ds) < len(base_arr):
            if cur.dayofweek != 5:
                ds.append(cur)
            cur -= pd.Timedelta(days=1)
        dates = pd.DatetimeIndex(reversed(ds))
        values = base_arr
    else:
        return None

    pred = models_cache.forecaster(model_name)
    fdates, vals = ml_forecasting.forecast_future(pred, values, dates, horizon)
    fc = Q.artifact("forecast") or {}
    bh = fc.get("models", {}).get(model_name, {}).get("by_horizon", {})
    band = [bh.get(str(i + 1), bh[max(bh, key=int)])["RMSE"] * 1.2816 if bh else 0.0 for i in range(horizon)]
    return {
        "model": model_name,
        "source": source,
        "history_dates": [str(x.date()) for x in dates[-20:]],
        "history_values": [round(float(v), 2) for v in values[-20:]],
        "dates": [str(x.date()) for x in fdates],
        "values": [round(float(v), 2) for v in vals],
        "low": [round(max(float(v) - b, 0), 2) for v, b in zip(vals, band)],
        "high": [round(float(v) + b, 2) for v, b in zip(vals, band)],
        "total": round(float(vals.sum()), 2),
        "target_date": str(fdates[-1].date()),
        "target_value": round(float(vals[-1]), 2),
    }


def stream_snapshot(limit: int = 30) -> dict:
    qs = RealTimeEvent.objects.all()
    agg = qs.aggregate(rev=Sum("revenue"), qty=Sum("quantity"), n=Count("id"), anoms=Count("id", filter=None))
    events = [_serialize_event(e) for e in qs[:limit]]
    anoms = qs.filter(is_anomaly=True).count()
    n = agg["n"] or 0
    rev = float(agg["rev"] or 0.0)
    last_ev = events[0]["event_time"] if events else None
    try:
        fc = realtime_forecast(horizon=7)
    except Exception:
        fc = None
    return {
        "events": events,
        "kpis": {
            "total_events": n,
            "total_revenue": round(rev, 2),
            "total_units": int(agg["qty"] or 0),
            "anomaly_count": anoms,
            "avg_order_value": round(rev / n, 2) if n else 0.0,
            "last_event_time": last_ev,
            "today": str(dt.date.today()),
        },
        "forecast": fc,
    }


def predict_batch_file(path: str | Path, model_name: str | None = None, horizon: int = 14) -> dict:
    """Clean and score a new real-time CSV/XLSX using deployed ML models without replacing the DB."""
    raw = ml_data.load_raw(path)
    sales, returns, report = ml_data.clean(raw)
    daily = ml_data.daily_series(sales)

    # 1. Forecast forward from the uploaded file's latest date
    fc_model = model_name or _best_forecast_model()
    fc_out = None
    if fc_model and len(daily) >= 1:
        vals = daily["revenue"].values.astype(float)
        dates = pd.DatetimeIndex(daily.index)
        if len(vals) < 14:
            mean_v = float(vals.mean()) if len(vals) else 1.0
            pad_n = 14 - len(vals)
            first_d = dates[0]
            pad_dates = pd.DatetimeIndex([first_d - pd.Timedelta(days=i) for i in range(pad_n, 0, -1)])
            dates = pad_dates.append(dates)
            vals = np.concatenate([np.full(pad_n, mean_v), vals])
        pred = models_cache.forecaster(fc_model)
        fdates, fvals = ml_forecasting.forecast_future(pred, vals, dates, max(1, min(horizon, 30)))
        fc_out = {
            "model": fc_model,
            "history_dates": [str(x.date()) for x in daily.index[-30:]],
            "history_values": [round(float(v), 2) for v in daily["revenue"].tail(30)],
            "dates": [str(x.date()) for x in fdates],
            "values": [round(float(v), 2) for v in fvals],
            "total": round(float(fvals.sum()), 2),
        }

    # 2. Daily & invoice anomalies
    daily_anoms = ml_anomalies.daily_anomalies(daily)
    inv_anoms = ml_anomalies.invoice_anomalies(sales, top_n=50)
    anom_days = daily_anoms[daily_anoms["is_anomaly"]]

    # 3. Customer 90-day spend predictions
    sp_model = _best_spend_model()
    cust_rows = []
    if sp_model and sales["CustomerID"].notna().any():
        sc = sales[sales["CustomerID"].notna()].copy()
        sc["CustomerID"] = sc["CustomerID"].astype(int)
        cutoff = sc["InvoiceDate"].max().normalize() + pd.Timedelta(days=1)
        feats = ml_customers.customer_features(sc, cutoff)
        if len(feats):
            mdl = models_cache.spend_model(sp_model)
            preds = np.square(np.clip(mdl.predict(ml_customers.prep_matrix(feats)), 0, None))
            feats = feats.assign(predicted_90d_spend=np.round(preds, 2))
            top_c = feats.sort_values("predicted_90d_spend", ascending=False).head(25)
            cust_rows = [
                {
                    "customer_id": int(cid),
                    "frequency": int(r["frequency"]),
                    "monetary": round(float(r["monetary"]), 2),
                    "recency_days": round(float(r["recency_days"]), 1),
                    "predicted_90d_spend": round(float(r["predicted_90d_spend"]), 2),
                }
                for cid, r in top_c.iterrows()
            ]
            csv_df = feats.reset_index()[["CustomerID", "recency_days", "frequency", "monetary", "aov", "spend_90d", "predicted_90d_spend"]].round(2)
        else:
            csv_df = pd.DataFrame()
    else:
        csv_df = pd.DataFrame()

    # 4. Product ABC summary
    prod_df = ml_products.product_summary(sales)

    # Save downloadable CSV in cache
    token = uuid.uuid4().hex
    buf = io.StringIO()
    if not csv_df.empty:
        csv_df.to_csv(buf, index=False)
    elif fc_out:
        pd.DataFrame({"date": fc_out["dates"], "predicted_revenue": fc_out["values"]}).to_csv(buf, index=False)
    cache.set(f"rt_batch_csv:{token}", buf.getvalue().encode("utf-8-sig"), 3600)

    return {
        "token": token,
        "summary": {
            "raw_rows": report["raw_rows"],
            "clean_rows": report["clean_rows"],
            "date_min": report["date_min"],
            "date_max": report["date_max"],
            "total_revenue": round(float(sales["Revenue"].sum()), 2),
            "trading_days": int(len(daily)),
            "customers": int(sales["CustomerID"].nunique()),
            "products": int(len(prod_df)),
            "anomalous_days": int(len(anom_days)),
            "anomalous_invoices": int(len(inv_anoms)),
        },
        "forecast": fc_out,
        "anom_dates": [str(x.date()) for x in anom_days.index],
        "anom_revs": [round(float(v), 2) for v in anom_days["revenue"]],
        "top_customers": cust_rows,
        "abc_counts": {c: int((prod_df["abc_class"] == c).sum()) for c in ("A", "B", "C")},
        "spend_model": sp_model,
    }
