"""Page views and JSON APIs."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import random
import threading
import uuid
from pathlib import Path

import numpy as np
import pandas as pd
from django.conf import settings
from django.core.cache import cache
from django.db.models import Avg, Count, Max, Q as DbQ, Sum
from django.http import FileResponse, Http404, HttpResponse, HttpResponseBadRequest, JsonResponse
from django.shortcuts import redirect, render
from django.utils import timezone
from django.views.decorators.http import require_GET, require_POST

from ml import anomalies as ml_anomalies
from ml import customers as ml_customers
from ml import forecasting as ml_forecasting

from .forms import UploadForm
from .models import (ChatMessage, CustomerProfile, DailyAnomaly, Dataset, InsightCache, InvoiceAnomaly,
                     PredictionRecord, ProductStat, Transaction)
from .services import charts, gemini, insights, models_cache, pipeline_runner, realtime, reports
from .services import queries as Q


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _filters(request):
    return Q.parse_filters(request.GET)


def _json_body(request) -> dict:
    try:
        return json.loads(request.body.decode() or "{}")
    except (ValueError, UnicodeDecodeError):
        return {}


def _ctx(request, page, **extra):
    lo, hi = Q.bounds() if Q.has_data() else (None, None)
    ctx = {"page": page, "has_data": Q.has_data(), "date_min": lo, "date_max": hi,
           "today_iso": str(dt.date.today()),
           "countries": Q.countries() if lo else [], "active_dataset": Dataset.objects.filter(is_active=True).first()}
    ctx.update(extra)
    return ctx


def _forecast_models():
    fc = Q.artifact("forecast") or {}
    return fc, [{"name": k, **{kk: vv for kk, vv in v.items() if kk in ("status", "note")}} for k, v in fc.get("models", {}).items()]


# ---------------------------------------------------------------------------
# pages
# ---------------------------------------------------------------------------
def dashboard(request):
    ctx = _ctx(request, "dashboard", filters_bar=True)
    if ctx["has_data"]:
        ctx["fs"] = insights.forecast_summary()
        ctx["n_anomalies"] = DailyAnomaly.objects.filter(is_anomaly=True).count()
    return render(request, "analytics/dashboard.html", ctx)


def sales(request):
    return render(request, "analytics/sales.html", _ctx(request, "sales", filters_bar=True))


def forecasting(request):
    fc, models = _forecast_models()
    deployed = ml_forecasting.available_deployed_models(settings.MODEL_DIR)
    ok_models = [m["name"] for m in models if m.get("status") == "ok"] if fc else deployed
    best_model = fc.get("best_model") if fc else (ok_models[0] if ok_models else None)
    ctx = _ctx(request, "forecasting", filters_bar=True, fc=fc, fc_models=models, fs=insights.forecast_summary() if fc else None,
               recent=PredictionRecord.objects.filter(kind="sales_forecast")[:5],
               max_h=fc.get("horizon_max", 30) if fc else 30, ok_models=ok_models, best_model=best_model)
    return render(request, "analytics/forecasting.html", ctx)


def models_page(request):
    fc, _ = _forecast_models()
    sp = Q.artifact("spend")
    rows = []
    if fc:
        for n, v in fc["models"].items():
            if v.get("status") == "ok":
                rows.append({"name": n, "ok": True, "val": v["val"], "test": v["test"], "ms_val": v["multistep"]["val"], "ms_test": v["multistep"]["test"],
                             "cv": v.get("cv_rmse_mean"), "cv_std": v.get("cv_rmse_std"), "params": v["best_params"], "secs": v.get("train_seconds"),
                             "best": n == fc["best_model"], "beats": fc["beats_best_baseline"].get(n)})
            else:
                rows.append({"name": n, "ok": False, "note": v.get("note", v.get("status"))})
        bl = [{"name": n, "test": v["test"]["h1"], "pooled": v["test"]["pooled"], "val": v["val"]["h1"]} for n, v in fc["baselines"].items()]
    else:
        bl = []
    spend_rows = []
    if sp:
        for n, v in sp["models"].items():
            if v.get("status") == "ok":
                spend_rows.append({"name": n, "val": v["val"], "test": v["test"], "best": n == sp["best_model"]})
        spend_bl = [{"name": n, "test": v["test"], "val": v["val"]} for n, v in sp["baselines"].items()]
    else:
        spend_bl = []
    ctx = _ctx(request, "models", filters_bar=True, fc=fc, rows=rows, baselines=bl, sp=sp, spend_rows=spend_rows, spend_bl=spend_bl,
               ok_models=[r["name"] for r in rows if r["ok"]], has_lstm=bool(fc and fc["models"].get("LSTM", {}).get("status") == "ok"),
               fc_error=Q.artifact("forecast_error"), sp_error=Q.artifact("spend_error"))
    return render(request, "analytics/models.html", ctx)


def customers_page(request):
    seg = Q.artifact("segments") or {}
    top = list(CustomerProfile.objects.exclude(predicted_90d_spend=None).order_by("-predicted_90d_spend")
               .values("customer_id", "country", "cluster_label", "rfm_segment", "recency", "frequency", "monetary", "predicted_90d_spend")[:15])
    sp = Q.artifact("spend")
    ctx = _ctx(request, "customers", seg=seg, top_customers=top, n_customers=CustomerProfile.objects.count(), spend=sp,
               spend_features=ml_customers.SPEND_FEATURES)
    return render(request, "analytics/customers.html", ctx)


def products_page(request):
    ps = list(ProductStat.objects.values("stock_code", "description")[:300])
    top = list(ProductStat.objects.values("stock_code", "description", "revenue", "quantity", "orders", "customers", "abc_class", "growth_pct")[:15])
    abc = {c: ProductStat.objects.filter(abc_class=c).count() for c in "ABC"}
    return render(request, "analytics/products.html", _ctx(request, "products", filters_bar=True, product_list=ps, top_table=top, abc=abc))


def anomalies_page(request):
    days = DailyAnomaly.objects.filter(is_anomaly=True).order_by("-iso_score")[:25]
    inv = InvoiceAnomaly.objects.all()[:20]
    return render(request, "analytics/anomalies.html", _ctx(request, "anomalies", filters_bar=True, days=days, invoices=inv,
                                                           n_days=DailyAnomaly.objects.filter(is_anomaly=True).count(), n_inv=InvoiceAnomaly.objects.count()))


def assistant_page(request):
    if not request.session.session_key:
        request.session.create()
    msgs = ChatMessage.objects.filter(session_key=request.session.session_key).order_by("-id")[:30][::-1]
    return render(request, "analytics/assistant.html", _ctx(request, "assistant", filters_bar=True, messages=msgs))


def data_page(request):
    _reap_dead_runs()
    ctx = _ctx(request, "data", datasets=Dataset.objects.all()[:12], cleaning=Q.artifact("cleaning"), form=UploadForm(),
               max_mb=settings.MAX_UPLOAD_MB, running=Dataset.objects.filter(status__in=["queued", "running"]).first())
    return render(request, "analytics/data.html", ctx)


def reports_page(request):
    return render(request, "analytics/reports.html", _ctx(request, "reports", filters_bar=True, csv_reports=reports.CSV_REPORTS))


def history_page(request):
    kind = request.GET.get("kind", "")
    qs = PredictionRecord.objects.all()
    if kind in ("sales_forecast", "customer_spend"):
        qs = qs.filter(kind=kind)
    return render(request, "analytics/history.html", _ctx(request, "history", records=qs[:200], kind=kind, total=PredictionRecord.objects.count()))


# ---------------------------------------------------------------------------
# chart / kpi APIs
# ---------------------------------------------------------------------------
@require_GET
def api_health(request):
    from django.db import connection
    db_ok = True
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
    except Exception:
        db_ok = False
    has_d = Q.has_data() if db_ok else False
    model_dir = Path(settings.MODEL_DIR)
    models_present = []
    for name in ml_forecasting.MODEL_NAMES:
        if name == "LSTM":
            if (model_dir / "forecast_lstm.keras").exists() and (model_dir / "forecast_lstm_meta.joblib").exists():
                models_present.append(name)
        elif (model_dir / f"forecast_{name.replace(' ', '_').lower()}.joblib").exists():
            models_present.append(name)
    return JsonResponse({
        "status": "ok" if db_ok else "degraded",
        "db_ok": db_ok,
        "has_data": has_d,
        "dataset_version": Q.data_version() if db_ok else "unknown",
        "models_available": models_present,
        "gemini_configured": gemini.is_configured(),
        "today": str(dt.date.today()),
    }, status=200 if db_ok else 503)


@require_GET
def api_chart(request, name):
    fn = charts.CHARTS.get(name)
    if not fn:
        raise Http404("Unknown chart")
    if not Q.has_data():
        return HttpResponse(charts.empty("No dataset loaded yet. Open the Data page to upload or process one.").to_json(), content_type="application/json")
    f = _filters(request)
    q_items = sorted(request.GET.items())
    def _build():
        try:
            fig = fn(f, request.GET)
        except Exception as exc:  # never break the page for one chart
            import logging
            logging.getLogger(__name__).exception("chart %s failed", name)
            fig = charts.empty(f"Chart error: {exc.__class__.__name__}")
        return fig.to_json()
    payload = Q.cached(["chart_json", name, q_items], _build)
    r = HttpResponse(payload, content_type="application/json")
    r["Cache-Control"] = "private, max-age=15"
    return r


@require_GET
def api_kpis(request):
    if not Q.has_data():
        return JsonResponse({"empty": True})
    f = _filters(request)
    def _build():
        k = Q.kpis(f)
        d = Q.daily(f)
        tail = d.tail(60)
        spark = {m: [round(float(x), 2) for x in tail[m]] for m in ("revenue", "orders", "quantity", "customers", "aov")} if len(d) else {}
        ret = Q.artifact("returns") or {}
        fs = insights.forecast_summary()
        return {"current": k["current"], "deltas": k["deltas"], "previous_range": k.get("previous_range"), "spark": spark,
                "return_rate_pct": ret.get("return_rate_pct"), "forecast": fs,
                "anomalies": DailyAnomaly.objects.filter(is_anomaly=True).count()}
    r = JsonResponse(Q.cached(["kpis_json", *f.key()], _build))
    r["Cache-Control"] = "private, max-age=15"
    return r


# ---------------------------------------------------------------------------
# predictions
# ---------------------------------------------------------------------------
def _band(fc, model, n):
    if not fc or model not in fc.get("models", {}) or not fc["models"][model].get("by_horizon"):
        return [0.0] * n
    bh = fc["models"][model]["by_horizon"]
    return [bh.get(str(i + 1), bh[max(bh, key=int)])["RMSE"] * 1.2816 for i in range(n)]


def _parse_custom_series(raw, last_date_str=None, ref_dates=None):
    if isinstance(raw, str):
        parts = [p.strip() for p in raw.replace("\n", ",").replace(";", ",").split(",") if p.strip()]
    elif isinstance(raw, list):
        parts = raw
    else:
        raise ValueError("Provide at least 14 daily revenue values.")
    vals = np.array([float(x) for x in parts], dtype=float)
    if len(vals) < 14:
        raise ValueError("Provide at least 14 daily revenue values for new-data forecasting.")
    if not np.all(np.isfinite(vals)) or np.any(vals < 0):
        raise ValueError("Daily revenue values must be non-negative finite numbers.")
    # Default new-data forecasts to today's real-time date (not the 2011 historical dataset end).
    end = pd.Timestamp(last_date_str) if last_date_str else pd.Timestamp.today().normalize()
    if ref_dates is not None and len(ref_dates) >= len(vals):
        active_dow = set(pd.Series(pd.DatetimeIndex(ref_dates).dayofweek).value_counts(normalize=True)
                         .loc[lambda s: s >= 0.03].index)
    else:
        active_dow = {0, 1, 2, 3, 4, 6}
    ds = []
    cur = end
    while len(ds) < len(vals):
        if cur.dayofweek in active_dow:
            ds.append(cur)
        cur -= pd.Timedelta(days=1)
    dates = pd.DatetimeIndex(reversed(ds))
    return vals, dates


@require_POST
def api_predict_forecast(request):
    body = _json_body(request)
    fc = Q.artifact("forecast")
    deployed = ml_forecasting.available_deployed_models(settings.MODEL_DIR)
    ok = [k for k, v in fc["models"].items() if v.get("status") == "ok"] if fc else deployed
    if not ok:
        return JsonResponse({"error": "No trained forecast models are available."}, status=400)
    model = body.get("model") or (fc["best_model"] if fc and fc.get("best_model") in ok else ok[0])
    if model not in ok:
        return JsonResponse({"error": f"Model must be one of: {', '.join(ok)}"}, status=400)

    has_custom = body.get("custom_values") not in (None, "", [])
    d = Q.full_daily_series() if Q.has_data() else pd.DataFrame()
    if not has_custom and d.empty:
        return JsonResponse({"error": "No dataset loaded. Upload a dataset or enter new daily revenue values."}, status=400)

    try:
        if has_custom:
            values, dates = _parse_custom_series(body.get("custom_values"), body.get("last_date"), d.index if not d.empty else None)
        else:
            values, dates = d["revenue"].values, d.index
    except (ValueError, TypeError) as exc:
        return JsonResponse({"error": str(exc)}, status=400)

    horizon_max = fc.get("horizon_max", 30) if fc else 30
    target = body.get("date")
    realtime_anchored = False
    if "date" in body and not target and "days" not in body:
        return JsonResponse({"error": "Please select a target date."}, status=400)
    try:
        if target:
            tdate = pd.Timestamp(target)
            fdates = ml_forecasting.future_trading_dates(dates, horizon_max)
            today = pd.Timestamp.today().normalize()
            # If the user picks a current/real-time date beyond historical 2011 data, anchor to today.
            if not has_custom and tdate > today and dates[-1] < today - pd.Timedelta(days=60):
                active_dow = {0, 1, 2, 3, 4, 6}
                ds = []
                cur = today
                while len(ds) < len(values):
                    if cur.dayofweek in active_dow:
                        ds.append(cur)
                    cur -= pd.Timedelta(days=1)
                dates = pd.DatetimeIndex(reversed(ds))
                fdates = ml_forecasting.future_trading_dates(dates, horizon_max)
                realtime_anchored = True
            if tdate <= dates[-1]:
                return JsonResponse({"error": f"Pick a date after the last data day ({dates[-1].date()})."}, status=400)
            if tdate not in fdates:
                if tdate > fdates[-1]:
                    return JsonResponse({"error": f"Forecasts reach {horizon_max} trading days ahead (until {fdates[-1].date()})."}, status=400)
                return JsonResponse({"error": f"{tdate.date()} is not an expected trading day (the business does not trade on that weekday/holiday)."}, status=400)
            n = int(list(fdates).index(tdate)) + 1
        else:
            n = int(body.get("days", 14))
    except (ValueError, TypeError):
        return JsonResponse({"error": "Invalid date or horizon."}, status=400)
    if not 1 <= n <= horizon_max:
        return JsonResponse({"error": f"Horizon must be between 1 and {horizon_max} trading days."}, status=400)
    try:
        pred = models_cache.forecaster(model)
        fdates, vals = ml_forecasting.forecast_future(pred, values, dates, n)
        expl = ml_forecasting.explain_prediction(pred, values, dates, n)
    except Exception as exc:
        return JsonResponse({"error": f"Prediction failed: {exc.__class__.__name__}: {exc}"}, status=500)
    band = _band(fc, model, n)
    m_info = (fc or {}).get("models", {}).get(model, {}).get("test", {})
    hist_n = len(values) if has_custom else min(len(values), 30)
    out = {"model": model, "dates": [str(x.date()) for x in fdates], "values": [round(float(v), 2) for v in vals],
           "low": [round(max(float(v) - b, 0), 2) for v, b in zip(vals, band)], "high": [round(float(v) + b, 2) for v, b in zip(vals, band)],
           "history_dates": [str(x.date()) for x in dates[-hist_n:]],
           "history_values": [round(float(v), 2) for v in values[-hist_n:]],
           "total": round(float(vals.sum()), 2), "target_date": str(fdates[-1].date()), "target_value": round(float(vals[-1]), 2),
           "last_actual": {"date": str(dates[-1].date()), "revenue": round(float(values[-1]), 2)},
           "recent_avg_12d": round(float(values[-12:].mean()), 2), "drivers": expl.get("top_drivers", []), "explain_available": expl.get("available", False),
           "test_mae": m_info.get("MAE"), "test_r2": m_info.get("R2"), "custom_input": bool(has_custom),
           "realtime_anchored": realtime_anchored}
    for dr in out["drivers"]:
        dr["label"] = charts.pretty_feature(dr["feature"])
    inp_meta = {"days": n, "date": target or None, "custom_points": int(len(values))} if has_custom else {"days": n, "date": target or None}
    rec = PredictionRecord.objects.create(kind="sales_forecast", model_name=model, inputs=inp_meta,
                                          output={k: out[k] for k in ("dates", "values", "low", "high", "total", "target_date", "target_value", "drivers", "recent_avg_12d")})
    out["record_id"] = rec.id
    return JsonResponse(out)


def _customer_features(customer_id: int):
    rows = Transaction.objects.filter(customer_id=customer_id).values("invoice_no", "stock_code", "invoice_datetime", "revenue", "quantity", "country")
    df = pd.DataFrame(list(rows))
    if df.empty:
        return None
    df = df.rename(columns={"invoice_no": "InvoiceNo", "stock_code": "StockCode", "invoice_datetime": "InvoiceDate",
                            "revenue": "Revenue", "quantity": "Quantity", "country": "Country"})
    df["CustomerID"] = customer_id
    df["InvoiceDate"] = pd.to_datetime(df["InvoiceDate"])
    _, hi = Q.bounds()
    if hi is None:
        return None
    cutoff = pd.Timestamp(hi) + pd.Timedelta(days=1)
    feats = ml_customers.customer_features(df, cutoff)
    return feats.iloc[0].to_dict() if len(feats) else None


@require_POST
def api_predict_customer(request):
    body = _json_body(request)
    sp = Q.artifact("spend")
    if not sp or not sp.get("best_model"):
        return JsonResponse({"error": "Customer spend model is not available."}, status=400)
    ok = [k for k, v in sp["models"].items() if v.get("status") == "ok"]
    model = body.get("model") or sp["best_model"]
    if model not in ok:
        return JsonResponse({"error": f"Model must be one of: {', '.join(ok)}"}, status=400)
    profile = None
    try:
        if "customer_id" in body:
            if body["customer_id"] in (None, ""):
                return JsonResponse({"error": "Please enter a Customer ID."}, status=400)
            cid = int(body["customer_id"])
            profile = CustomerProfile.objects.filter(customer_id=cid).first()
            feats = _customer_features(cid)
            if feats is None:
                return JsonResponse({"error": f"Customer {cid} was not found in the active dataset."}, status=404)
            inputs = {"customer_id": cid}
        else:
            raw = body.get("features") or {}
            feats = {c: float(raw.get(c, 0)) for c in ml_customers.SPEND_FEATURES}
            for c, v in feats.items():
                if v < 0 or v != v or v > 1e9:
                    return JsonResponse({"error": f"Invalid value for {c}."}, status=400)
            inputs = {"features": feats}
    except (ValueError, TypeError):
        return JsonResponse({"error": "Invalid input."}, status=400)
    mdl = models_cache.spend_model(model)
    pred = ml_customers.predict_spend(mdl, feats)
    ref = pd.DataFrame(list(CustomerProfile.objects.values("recency", "frequency", "monetary", "aov", "n_products")))
    if ref.empty:
        ref_feats = pd.DataFrame([feats])
    else:
        ref_feats = pd.DataFrame({
            "recency_days": ref["recency"], "frequency": ref["frequency"], "monetary": ref["monetary"], "aov": ref["aov"], "n_products": ref["n_products"],
            "tenure_days": 150.0, "avg_gap_days": 40.0, "spend_30d": 0.0, "spend_90d": ref["monetary"] / 3, "orders_90d": 1.0, "items_per_order": 200.0, "is_uk": 1.0})
    expl = ml_customers.explain_spend(mdl, feats, ref_feats)
    avg_90d = float(CustomerProfile.objects.exclude(predicted_90d_spend=None).aggregate(a=Avg("predicted_90d_spend"))["a"] or 0.0)
    out = {"model": model, "prediction": round(pred, 2), "features": {k: round(float(v), 2) for k, v in feats.items()}, "drivers": expl["top_drivers"],
           "dataset_avg_90d": round(avg_90d, 2),
           "profile": ({"customer_id": profile.customer_id, "segment": profile.cluster_label, "rfm_segment": profile.rfm_segment, "country": profile.country,
                        "stored_prediction": profile.predicted_90d_spend} if profile else None),
           "model_test_mae": sp["models"][model]["test"]["MAE"], "model_test_r2": sp["models"][model]["test"]["R2"]}
    rec = PredictionRecord.objects.create(kind="customer_spend", model_name=model, inputs=inputs,
                                          output={"prediction": out["prediction"], "drivers": out["drivers"], "features": out["features"]})
    out["record_id"] = rec.id
    return JsonResponse(out)


def _rule_explanation(rec: PredictionRecord) -> str:
    o = rec.output
    ds = o.get("drivers", [])
    if rec.kind == "sales_forecast":
        up = [d for d in ds if d["effect"] > 0][:2]
        down = [d for d in ds if d["effect"] < 0][:2]
        s = (f"{rec.model_name} forecasts £{o['target_value']:,.0f} for {o['target_date']} (recent 12-day average: £{o['recent_avg_12d']:,.0f}). ")
        if up:
            s += "Pushing the forecast up: " + "; ".join(f"{charts.pretty_feature(d['feature'])} (+£{d['effect']:,.0f})" for d in up) + ". "
        if down:
            s += "Pulling it down: " + "; ".join(f"{charts.pretty_feature(d['feature'])} (−£{abs(d['effect']):,.0f})" for d in down) + "."
        return s
    up = [d for d in ds if d["effect"] > 0][:2]
    down = [d for d in ds if d["effect"] < 0][:2]
    s = f"{rec.model_name} predicts £{o['prediction']:,.0f} spend over the next 90 days. "
    if up:
        s += "Higher because of: " + "; ".join(f"{d['feature'].replace('_', ' ')} = {d['value']:,.1f} (+£{d['effect']:,.0f})" for d in up) + ". "
    if down:
        s += "Lower because of: " + "; ".join(f"{d['feature'].replace('_', ' ')} = {d['value']:,.1f} (−£{abs(d['effect']):,.0f})" for d in down) + "."
    return s


@require_POST
def api_explain(request, pk):
    rec = PredictionRecord.objects.filter(pk=pk).first()
    if not rec:
        raise Http404
    rule = _rule_explanation(rec)
    if rec.explanation and not request.GET.get("refresh"):
        return JsonResponse({"rule_based": rule, "ai": rec.explanation, "ai_error": None, "model": "cached"})
    prompt = ("Explain this prediction to a business user in 90-140 words (drivers, accuracy, one action). Use only these facts:\n\n"
              f"TYPE: {rec.kind} | MODEL: {rec.model_name}\nINPUTS: {json.dumps(rec.inputs)[:500]}\n"
              f"OUTPUT: {json.dumps({k: v for k, v in rec.output.items() if k not in ('dates', 'values', 'low', 'high')})[:1000]}\n\n"
              "CONTEXT:\n" + insights.context_brief(Q.Filters())[:1800])
    res = gemini.generate(prompt, max_tokens=360)
    if res["ok"]:
        rec.explanation = res["text"]
        rec.save(update_fields=["explanation"])
    return JsonResponse({"rule_based": rule, "ai": res["text"] if res["ok"] else None, "ai_error": res["error"], "model": res.get("model")})


# ---------------------------------------------------------------------------
# insights / assistant
# ---------------------------------------------------------------------------
@require_GET
def api_insights(request):
    if not Q.has_data():
        return JsonResponse({"rule_based": [], "ai": None, "ai_error": "No dataset loaded."})
    f = _filters(request)
    out = {"rule_based": insights.rule_based(f), "ai": None, "ai_error": None, "model": None}
    kind = request.GET.get("kind", "")
    if kind in ("summary", "recommendations"):
        key = hashlib.md5(json.dumps([Q.data_version(), kind, f.key()], default=str).encode()).hexdigest()
        cached = None if request.GET.get("refresh") else InsightCache.objects.filter(key=key).first()
        if cached:
            out.update(ai=cached.text, cached=True)
        else:
            if kind == "summary":
                task = ("Write an executive summary for the business owner: (1) headline performance, (2) what is driving it, (3) customer picture, "
                        "(4) forecast outlook with its honest uncertainty, (5) risks/anomalies. Max 280 words. Use short headed sections.")
            else:
                task = ("Give 6 prioritised, specific business recommendations (marketing, inventory, pricing, customer retention, geography, data quality). "
                        "For each: the action, the evidence from the data context (quote numbers), and the expected effect. Max 350 words.")
            res = gemini.generate(task + "\n\nDATA CONTEXT:\n" + insights.context_brief(f), max_tokens=750)
            if res["ok"]:
                InsightCache.objects.update_or_create(key=key, defaults={"text": res["text"]})
                out.update(ai=res["text"], model=res["model"])
            else:
                out["ai_error"] = res["error"]
    return JsonResponse(out)


@require_POST
def api_chat(request):
    body = _json_body(request)
    msg = str(body.get("message", "")).strip()
    if not msg:
        return JsonResponse({"error": "Please type a question."}, status=400)
    if len(msg) > 2000:
        return JsonResponse({"error": "Message too long (max 2000 characters)."}, status=400)
    if not request.session.session_key:
        request.session.create()
    sk = request.session.session_key
    gate = f"chat-gate-{sk}"
    if cache.get(gate):
        return JsonResponse({"error": "Please wait a moment between questions (free-tier rate limit)."}, status=429)
    cache.set(gate, 1, 2)
    f = Q.parse_filters(body)
    hist_rows = list(ChatMessage.objects.filter(session_key=sk).order_by("-id")[:6])[::-1]
    history = [{"role": m.role, "content": m.content} for m in hist_rows]
    prompt = f"DATA CONTEXT:\n{insights.context_brief(f)}\n\nUSER QUESTION: {msg}"
    res = gemini.generate(prompt, history=history, max_tokens=700)
    if not res["ok"]:
        return JsonResponse({"error": res["error"]}, status=503 if "not configured" not in res["error"] else 400)
    ChatMessage.objects.create(session_key=sk, role="user", content=msg)
    ChatMessage.objects.create(session_key=sk, role="model", content=res["text"])
    return JsonResponse({"reply": res["text"], "model": res["model"]})


@require_POST
def api_chat_clear(request):
    if request.session.session_key:
        ChatMessage.objects.filter(session_key=request.session.session_key).delete()
    return JsonResponse({"ok": True})


# ---------------------------------------------------------------------------
# dataset upload
# ---------------------------------------------------------------------------
def _reap_dead_runs():
    alive = {t.name for t in threading.enumerate()}
    for ds in Dataset.objects.filter(status__in=["queued", "running"]):
        if f"pipeline-{ds.id}" not in alive and (timezone.now() - ds.created_at).total_seconds() > 30:
            ds.status, ds.error = "failed", "Processing was interrupted (server restarted). Upload the file again."
            ds.save(update_fields=["status", "error"])


@require_POST
def upload_dataset(request):
    _reap_dead_runs()
    if Dataset.objects.filter(status__in=["queued", "running"]).exists():
        return JsonResponse({"error": "A dataset is already being processed. Please wait for it to finish."}, status=409)
    form = UploadForm(request.POST, request.FILES)
    if not form.is_valid():
        return JsonResponse({"error": "; ".join(e for errs in form.errors.values() for e in errs)}, status=400)
    f = form.cleaned_data["file"]
    ext = Path(f.name).suffix.lower()
    dest_dir = Path(settings.MEDIA_ROOT) / "uploads"
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / f"{uuid.uuid4().hex}{ext}"
    with open(dest, "wb") as out:
        for chunk in f.chunks():
            out.write(chunk)
    if ext == ".csv":                       # quick header validation for CSVs
        try:
            from ml import data as ml_data
            try:
                head = pd.read_csv(dest, nrows=5, encoding="utf-8-sig")
            except UnicodeDecodeError:
                head = pd.read_csv(dest, nrows=5, encoding="latin-1")
            ml_data.normalise_columns(head)
        except Exception as exc:
            dest.unlink(missing_ok=True)
            return JsonResponse({"error": str(exc)}, status=400)
    ds = Dataset.objects.create(name=Path(f.name).stem[:150], original_filename=f.name[:250], stored_path=str(dest), stage="Queued")
    pipeline_runner.run_async(ds.id)
    return JsonResponse({"id": ds.id})


@require_GET
def dataset_status(request, pk):
    ds = Dataset.objects.filter(pk=pk).first()
    if not ds:
        raise Http404
    _reap_dead_runs()
    ds.refresh_from_db()
    return JsonResponse({"id": ds.id, "status": ds.status, "stage": ds.stage, "log": ds.log[-3000:], "error": ds.error,
                         "rows_clean": ds.rows_clean})


# ---------------------------------------------------------------------------
# reports & history
# ---------------------------------------------------------------------------
@require_GET
def report_csv(request, name):
    if name not in reports.CSV_REPORTS:
        raise Http404
    fn, data = reports.csv_report(name, _filters(request))
    r = HttpResponse(data, content_type="text/csv; charset=utf-8")
    r["Content-Disposition"] = f'attachment; filename="{fn}"'
    return r


@require_GET
def report_pdf(request):
    if not Q.has_data():
        return HttpResponseBadRequest("No dataset loaded.")
    f = _filters(request)
    ai = None
    if request.GET.get("ai") == "1":
        key = hashlib.md5(json.dumps([Q.data_version(), "summary", f.key()], default=str).encode()).hexdigest()
        c = InsightCache.objects.filter(key=key).first()
        ai = c.text if c else None
    data = reports.pdf_report(f, ai)
    r = HttpResponse(data, content_type="application/pdf")
    r["Content-Disposition"] = 'attachment; filename="analytics_report.pdf"'
    return r


@require_POST
def history_clear(request):
    PredictionRecord.objects.all().delete()
    return redirect("history")


@require_POST
def history_delete(request, pk):
    PredictionRecord.objects.filter(pk=pk).delete()
    return redirect("history")


@require_GET
def api_products(request):
    if request.GET.get("random") == "1":
        n = ProductStat.objects.count()
        if not n:
            return JsonResponse({"results": []})
        item = ProductStat.objects.values("stock_code", "description")[random.randrange(n)]
        return JsonResponse({"results": [item]})
    q = (request.GET.get("q") or "").strip()
    qs = ProductStat.objects.all()
    if q:
        qs = qs.filter(DbQ(description__icontains=q) | DbQ(stock_code__icontains=q))
    return JsonResponse({"results": list(qs.values("stock_code", "description")[:15])})


@require_GET
def api_random_customer(request):
    n = CustomerProfile.objects.count()
    if not n:
        return JsonResponse({"error": "No customers available."}, status=404)
    cid = CustomerProfile.objects.values_list("customer_id", flat=True)[random.randrange(n)]
    return JsonResponse({"customer_id": cid})


@require_POST
def api_predict_product(request):
    if not Q.has_data():
        return JsonResponse({"error": "No dataset loaded."}, status=400)
    body = _json_body(request)
    try:
        revenue = float(body.get("revenue", 0))
        quantity = int(float(body.get("quantity", 0)))
        orders = int(float(body.get("orders", 1)))
        rev_last = float(body.get("rev_last_90d", 0))
        rev_prev = float(body.get("rev_prev_90d", 0))
    except (ValueError, TypeError):
        return JsonResponse({"error": "Invalid numeric product inputs."}, status=400)
    if revenue < 0 or quantity < 0 or orders < 1 or rev_last < 0 or rev_prev < 0:
        return JsonResponse({"error": "Values must be non-negative (orders >= 1)."}, status=400)

    def _stats():
        rows = list(ProductStat.objects.order_by("-revenue").values_list("revenue", "abc_class"))
        if not rows:
            return None
        revs = np.array([r[0] for r in rows], dtype=float)
        a_min = float(min((r[0] for r in rows if r[1] == "A"), default=revs[0]))
        b_min = float(min((r[0] for r in rows if r[1] == "B"), default=0.0))
        return {"revs": revs, "total": float(revs.sum()), "a_min": a_min, "b_min": b_min, "count": len(rows)}

    st = Q.cached(["prod_pareto_thresholds"], _stats)
    if not st:
        return JsonResponse({"error": "Product statistics are unavailable."}, status=400)
    abc_class = "A" if revenue >= st["a_min"] else ("B" if revenue >= st["b_min"] else "C")
    rank = int(np.sum(st["revs"] > revenue)) + 1
    pct = max(1, min(100, round(rank / max(st["count"], 1) * 100)))
    growth_pct = ((rev_last / rev_prev) - 1.0) * 100.0 if rev_prev > 0 else (100.0 if rev_last > 0 else 0.0)
    momentum = "Growing" if growth_pct >= 15 else ("Declining" if growth_pct <= -15 else "Steady")
    avg_order_rev = revenue / orders
    avg_price = revenue / quantity if quantity > 0 else 0.0
    revs = st["revs"]
    idxs = np.unique(np.round(np.geomspace(1, len(revs), num=min(60, len(revs)))).astype(int) - 1)
    curve_ranks = [int(i + 1) for i in idxs]
    curve_revs = [round(float(revs[i]), 2) for i in idxs]
    return JsonResponse({
        "abc_class": abc_class,
        "estimated_rank": rank,
        "total_products": st["count"],
        "top_percentile": pct,
        "growth_pct": round(growth_pct, 1),
        "momentum": momentum,
        "avg_order_revenue": round(avg_order_rev, 2),
        "avg_unit_price": round(avg_price, 2),
        "a_threshold": round(st["a_min"], 2),
        "b_threshold": round(st["b_min"], 2),
        "revenue": round(revenue, 2),
        "rev_last_90d": round(rev_last, 2),
        "rev_prev_90d": round(rev_prev, 2),
        "curve_ranks": curve_ranks,
        "curve_revs": curve_revs,
    })


@require_POST
def api_predict_anomaly(request):
    if not Q.has_data():
        return JsonResponse({"error": "No dataset loaded."}, status=400)
    body = _json_body(request)
    mode = body.get("mode", "daily")
    try:
        if mode == "invoice":
            rev = float(body.get("revenue", 0))
            qty = int(float(body.get("quantity", 1)))
            lines = int(float(body.get("lines", 1)))
            mean_price = float(body.get("mean_price", 1))
            if rev <= 0 or qty < 1 or lines < 1 or mean_price <= 0:
                return JsonResponse({"error": "Invoice values must be positive."}, status=400)
            scored = realtime._score_invoice_fast(rev, qty, lines, mean_price)
            return JsonResponse({
                "mode": "invoice",
                "is_anomaly": scored["is_anomaly"],
                "revenue": round(rev, 2),
                "quantity": qty,
                "median_invoice": scored["median_invoice"],
                "x_median": scored["x_median"],
                "score": scored["score"],
                "reason": scored["reason"],
                "sample_qty": scored["sample_qty"],
                "sample_rev": scored["sample_rev"],
            })

        rev = float(body.get("revenue", 0))
        orders = int(float(body.get("orders", 1)))
        customers = int(float(body.get("customers", 1)))
        qty = int(float(body.get("quantity", 1)))
        dow = int(float(body.get("dow", 0)))
        if rev <= 0 or orders < 1 or customers < 1 or qty < 1 or not (0 <= dow <= 6):
            return JsonResponse({"error": "Daily metrics must be positive (weekday 0-6)."}, status=400)
        d = Q.full_daily_series()
        res = ml_anomalies.score_daily_point(d, {
            "revenue": rev, "orders": orders, "customers": customers, "quantity": qty, "dow": dow,
        })
        tail = d.tail(30)
        res["recent_dates"] = [str(x.date()) for x in tail.index]
        res["recent_revenues"] = [round(float(v), 2) for v in tail["revenue"]]
        res["test_date"] = str((tail.index[-1] + pd.Timedelta(days=1)).date()) if len(tail) else "New"
        return JsonResponse(res)
    except (ValueError, TypeError) as exc:
        return JsonResponse({"error": f"Invalid input: {exc}"}, status=400)


# ---------------------------------------------------------------------------
# real-time predictions & batch scoring (no historical DB overwrite)
# ---------------------------------------------------------------------------
def realtime_page(request):
    fc, models = _forecast_models()
    deployed = ml_forecasting.available_deployed_models(settings.MODEL_DIR)
    ok_models = [m["name"] for m in models if m.get("status") == "ok"] if fc else deployed
    now_local = timezone.now().replace(second=0, microsecond=0).strftime("%Y-%m-%dT%H:%M")
    return render(request, "analytics/realtime.html", _ctx(
        request, "realtime", ok_models=ok_models, best_model=fc.get("best_model") if fc else (ok_models[0] if ok_models else None),
        now_local=now_local, max_mb=settings.MAX_UPLOAD_MB,
    ))


@require_GET
def api_realtime_state(request):
    return JsonResponse(realtime.stream_snapshot())


@require_GET
def api_realtime_random(request):
    return JsonResponse(realtime.random_event_payload())


@require_POST
def api_realtime_ingest(request):
    body = _json_body(request)
    try:
        if body.get("random"):
            body = realtime.random_event_payload()
        snap = realtime.ingest_event(body)
        return JsonResponse(snap)
    except (ValueError, TypeError) as exc:
        return JsonResponse({"error": str(exc)}, status=400)
    except Exception as exc:
        return JsonResponse({"error": f"Real-time scoring failed: {exc.__class__.__name__}: {exc}"}, status=500)


@require_POST
def api_realtime_clear(request):
    from .models import RealTimeEvent
    RealTimeEvent.objects.all().delete()
    return JsonResponse(realtime.stream_snapshot())


@require_POST
def api_realtime_batch(request):
    form = UploadForm(request.POST, request.FILES)
    if not form.is_valid():
        return JsonResponse({"error": "; ".join(e for errs in form.errors.values() for e in errs)}, status=400)
    f = form.cleaned_data["file"]
    ext = Path(f.name).suffix.lower()
    dest_dir = Path(settings.MEDIA_ROOT) / "uploads"
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / f"rt_{uuid.uuid4().hex}{ext}"
    with open(dest, "wb") as out:
        for chunk in f.chunks():
            out.write(chunk)
    try:
        model = request.POST.get("model") or None
        horizon = int(request.POST.get("horizon", 14) or 14)
        res = realtime.predict_batch_file(dest, model_name=model, horizon=horizon)
        return JsonResponse(res)
    except Exception as exc:
        return JsonResponse({"error": f"Batch prediction failed: {exc}"}, status=400)
    finally:
        dest.unlink(missing_ok=True)


@require_GET
def api_realtime_batch_csv(request, token):
    data = cache.get(f"rt_batch_csv:{token}")
    if not data:
        raise Http404("Prediction export expired or not found.")
    r = HttpResponse(data, content_type="text/csv; charset=utf-8")
    r["Content-Disposition"] = 'attachment; filename="realtime_predictions.csv"'
    return r
