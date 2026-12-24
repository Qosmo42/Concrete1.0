"""CSV and PDF report generation."""
from __future__ import annotations

import csv
import io
from datetime import datetime

import pandas as pd
from reportlab.graphics.charts.barcharts import HorizontalBarChart
from reportlab.graphics.charts.lineplots import LinePlot
from reportlab.graphics.shapes import Drawing, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..models import CustomerProfile, DailyAnomaly, InvoiceAnomaly, PredictionRecord, ProductStat
from . import insights
from . import queries as Q

CSV_REPORTS = {
    "daily_sales": "Daily sales (filtered)",
    "monthly_sales": "Monthly sales (filtered)",
    "products": "Product performance (filtered)",
    "countries": "Country revenue (filtered)",
    "forecast": "Revenue forecast (all models)",
    "model_metrics": "Model evaluation metrics",
    "customers": "Customer segments + predicted spend",
    "anomalies_daily": "Anomalous days",
    "anomalies_invoices": "Anomalous invoices",
    "predictions": "Prediction history",
}


def _df_to_csv(df: pd.DataFrame) -> bytes:
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return buf.getvalue().encode("utf-8-sig")


def csv_report(name: str, f: Q.Filters) -> tuple[str, bytes]:
    fn = f"{name}.csv"
    if name == "daily_sales":
        d = Q.daily(f).reset_index()
        return fn, _df_to_csv(d.round(2))
    if name == "monthly_sales":
        return fn, _df_to_csv(Q.resampled(f, "MS").reset_index().round(2))
    if name == "products":
        return fn, _df_to_csv(Q.all_products(f).round(2))
    if name == "countries":
        return fn, _df_to_csv(Q.country_table(f).round(4))
    if name == "forecast":
        fc = Q.artifact("forecast") or {}
        fut = fc.get("future", {})
        df = pd.DataFrame({"date": fut.get("dates", [])})
        for m, v in fut.get("models", {}).items():
            df[m + "_forecast"] = [round(x, 2) for x in v]
        if fut.get("band_rmse_by_h") and fc.get("best_model"):
            best = df[fc["best_model"] + "_forecast"]
            w = 1.2816 * pd.Series(fut["band_rmse_by_h"][:len(df)])
            df["selected_model_low_80"] = (best - w).clip(lower=0).round(2)
            df["selected_model_high_80"] = (best + w).round(2)
        return fn, _df_to_csv(df)
    if name == "model_metrics":
        rows = []
        fc = Q.artifact("forecast") or {}
        for n, v in fc.get("models", {}).items():
            if v.get("status") != "ok":
                rows.append({"task": "sales_forecast", "model": n, "split": "-", "view": "-", "note": v.get("note", v.get("status"))})
                continue
            for split, key in (("validation", "val"), ("test", "test")):
                for view, m in (("1-day ahead", v[key]), ("horizons 1-14 pooled", v["multistep"][key])):
                    rows.append({"task": "sales_forecast", "model": n, "split": split, "view": view, **{k: m.get(k) for k in ("MAE", "RMSE", "R2", "MAPE", "sMAPE", "MASE", "Bias", "n")}})
        for n, v in fc.get("baselines", {}).items():
            for split in ("val", "test"):
                for view, m in (("1-day ahead", v[split]["h1"]), ("horizons 1-14 pooled", v[split]["pooled"])):
                    rows.append({"task": "sales_forecast", "model": n + " (baseline)", "split": split, "view": view, **{k: m.get(k) for k in ("MAE", "RMSE", "R2", "MAPE", "sMAPE", "MASE", "Bias", "n")}})
        sp = Q.artifact("spend") or {}
        for n, v in sp.get("models", {}).items():
            if v.get("status") == "ok":
                for split in ("val", "test"):
                    rows.append({"task": "customer_spend_90d", "model": n, "split": split, "view": "-", **{k: v[split].get(k) for k in ("MAE", "RMSE", "R2", "MAPE", "sMAPE", "Bias", "n")}})
        for n, v in sp.get("baselines", {}).items():
            for split in ("val", "test"):
                rows.append({"task": "customer_spend_90d", "model": n + " (baseline)", "split": split, "view": "-", **{k: v[split].get(k) for k in ("MAE", "RMSE", "R2", "MAPE", "sMAPE", "Bias", "n")}})
        return fn, _df_to_csv(pd.DataFrame(rows).round(4))
    if name == "customers":
        return fn, _df_to_csv(pd.DataFrame(list(CustomerProfile.objects.values())).drop(columns=["id", "pc1", "pc2"], errors="ignore").round(2))
    if name == "anomalies_daily":
        return fn, _df_to_csv(pd.DataFrame(list(DailyAnomaly.objects.filter(is_anomaly=True).order_by("date").values())).drop(columns=["id"], errors="ignore").round(2))
    if name == "anomalies_invoices":
        df = pd.DataFrame(list(InvoiceAnomaly.objects.values())).drop(columns=["id"], errors="ignore")
        return fn, _df_to_csv(df.round(2))
    if name == "predictions":
        rows = [{"created_at": p.created_at.strftime("%Y-%m-%d %H:%M:%S"), "kind": p.kind, "model": p.model_name,
                 "inputs": p.inputs, "output_summary": {k: v for k, v in p.output.items() if not isinstance(v, (list, dict))},
                 "explanation": p.explanation} for p in PredictionRecord.objects.all()]
        return fn, _df_to_csv(pd.DataFrame(rows))
    raise KeyError(name)


# ---------------------------------------------------------------------------
# PDF
# ---------------------------------------------------------------------------
def _table(data, widths=None, header=True):
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    st = [("FONTSIZE", (0, 0), (-1, -1), 8), ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cbd5e1")),
          ("VALIGN", (0, 0), (-1, -1), "TOP"), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f1f5f9")])]
    if header:
        st += [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4338ca")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
               ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold")]
    t.setStyle(TableStyle(st))
    return t


def pdf_report(f: Q.Filters, ai_text: str | None = None) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=1.6 * cm, rightMargin=1.6 * cm, topMargin=1.5 * cm, bottomMargin=1.5 * cm,
                            title="AI Predictive Analytics Report", author="Nova Analytics")
    ss = getSampleStyleSheet()
    h1 = ParagraphStyle("h1", parent=ss["Title"], textColor=colors.HexColor("#312e81"), fontSize=22)
    h2 = ParagraphStyle("h2", parent=ss["Heading2"], textColor=colors.HexColor("#4338ca"), spaceBefore=10)
    body = ParagraphStyle("b", parent=ss["BodyText"], fontSize=9, leading=12)
    small = ParagraphStyle("s", parent=body, fontSize=7.5, textColor=colors.HexColor("#64748b"))
    S = []
    lo, hi = Q.bounds()
    S += [Paragraph("AI Predictive Analytics Report", h1),
          Paragraph(f"Generated {datetime.now():%d %b %Y %H:%M} · data {lo} → {hi} · filter: {f.start or 'start'} → {f.end or 'end'}, "
                    f"country: {f.country or 'all'}", small), Spacer(1, 8)]
    k = Q.kpis(f)["current"]
    S.append(_table([["Revenue", "Orders", "Customers", "Units", "Avg order", "Products"],
                     [insights.gbp(k["revenue"]), f"{k['orders']:,}", f"{k['customers']:,}", f"{k['quantity']:,}", insights.gbp(k["aov"], 2), f"{k['products']:,}"]]))
    # Monthly chart
    m = Q.resampled(f, "MS")
    if len(m) > 1:
        S.append(Paragraph("Revenue trend (monthly)", h2))
        dr = Drawing(500, 170)
        lp = LinePlot()
        lp.x, lp.y, lp.width, lp.height = 45, 25, 430, 125
        lp.data = [[(i, float(v)) for i, v in enumerate(m["revenue"])]]
        lp.lines[0].strokeColor = colors.HexColor("#4f46e5")
        lp.lines[0].strokeWidth = 2
        lp.xValueAxis.valueMin, lp.xValueAxis.valueMax = 0, len(m) - 1
        lp.xValueAxis.valueSteps = list(range(len(m)))
        lp.xValueAxis.labelTextFormat = lambda v: m.index[int(v)].strftime("%b %y") if 0 <= int(v) < len(m) else ""
        lp.xValueAxis.labels.fontSize = 6
        lp.yValueAxis.labelTextFormat = lambda v: f"£{v / 1000:.0f}k"
        lp.yValueAxis.labels.fontSize = 6
        dr.add(lp)
        S.append(dr)
    t = Q.top_products(f, "revenue", 10)
    if len(t):
        S.append(Paragraph("Top 10 products by revenue", h2))
        dr = Drawing(500, 190)
        bc = HorizontalBarChart()
        bc.x, bc.y, bc.width, bc.height = 190, 10, 290, 165
        bc.data = [list(t["revenue"].astype(float))[::-1]]
        bc.categoryAxis.categoryNames = [d[:30] for d in t["description"]][::-1]
        bc.categoryAxis.labels.fontSize = 6
        bc.valueAxis.labels.fontSize = 6
        bc.valueAxis.labelTextFormat = lambda v: f"£{v / 1000:.0f}k"
        bc.bars[0].fillColor = colors.HexColor("#06b6d4")
        dr.add(bc)
        S.append(dr)
    S.append(Paragraph("Automated insights", h2))
    for i in insights.rule_based(f):
        S.append(Paragraph(f"<b>{i['title']}.</b> {i['text']}", body))
    if ai_text:
        S.append(Paragraph("AI business summary (Google Gemini)", h2))
        for para in ai_text.replace("**", "").replace("* ", "• ").split("\n"):
            if para.strip():
                S.append(Paragraph(para.strip().replace("&", "&amp;").replace("<", "&lt;"), body))
    fc = Q.artifact("forecast")
    if fc:
        S.append(Paragraph("Forecast model evaluation (held-out test block, chronological split)", h2))
        s = fc["split"]
        S.append(Paragraph(f"Train ≤ {s['train_end']} · validation {s['val_start']} → {s['val_end']} · test {s['test_start']} → {s['test_end']}. "
                           f"Best model on validation: <b>{fc['best_model']}</b>. Hyper-parameters were tuned on validation only.", body))
        rows = [["Model", "MAE £", "RMSE £", "R²", "MAPE %", "MASE", "RMSE £ (h 1-14)"]]
        for n, v in fc["models"].items():
            if v.get("status") == "ok":
                t1 = v["test"]
                rows.append([n, f"{t1['MAE']:,.0f}", f"{t1['RMSE']:,.0f}", f"{t1['R2']:.2f}", f"{t1['MAPE']:.1f}", f"{t1.get('MASE', 0):.2f}", f"{v['multistep']['test']['RMSE']:,.0f}"])
            else:
                rows.append([n, v.get("status", ""), "", "", "", "", ""])
        for n, v in fc["baselines"].items():
            t1 = v["test"]["h1"]
            rows.append([n + " (baseline)", f"{t1['MAE']:,.0f}", f"{t1['RMSE']:,.0f}", f"{t1['R2']:.2f}", f"{t1['MAPE']:.1f}", f"{t1.get('MASE', 0):.2f}", f"{v['test']['pooled']['RMSE']:,.0f}"])
        S.append(_table(rows))
        for lim in fc["limitations"]:
            S.append(Paragraph("• " + lim, small))
        fut = fc["future"]
        S.append(Paragraph(f"Revenue forecast - {fc['best_model']}", h2))
        rows = [["Date", "Forecast £", "≈80% low", "≈80% high"]]
        for i, (d, v) in enumerate(zip(fut["dates"][:14], fut["models"][fc["best_model"]][:14])):
            w = 1.2816 * fut["band_rmse_by_h"][i] if fut.get("band_rmse_by_h") else 0
            rows.append([d, f"{v:,.0f}", f"{max(v - w, 0):,.0f}", f"{v + w:,.0f}"])
        S.append(_table(rows, widths=[3 * cm, 3 * cm, 3 * cm, 3 * cm]))
        S.append(Paragraph(fut.get("band_note", ""), small))
    sp = Q.artifact("spend")
    if sp:
        S.append(Paragraph("Customer next-90-day spend model", h2))
        rows = [["Model", "MAE £", "RMSE £", "R²"]]
        for n, v in sp["models"].items():
            if v.get("status") == "ok":
                rows.append([n, f"{v['test']['MAE']:,.0f}", f"{v['test']['RMSE']:,.0f}", f"{v['test']['R2']:.2f}"])
        for n, v in sp["baselines"].items():
            rows.append([n + " (baseline)", f"{v['test']['MAE']:,.0f}", f"{v['test']['RMSE']:,.0f}", f"{v['test']['R2']:.2f}"])
        S.append(_table(rows, widths=[7 * cm, 3 * cm, 3 * cm, 2 * cm]))
    seg = Q.artifact("segments")
    if seg and seg.get("profile"):
        S.append(Paragraph(f"Customer segments (RFM + K-Means, k={seg['k']})", h2))
        rows = [["Segment", "Customers", "Median recency (d)", "Median orders", "Median spend £", "Revenue share"]]
        for p in seg["profile"]:
            rows.append([p["cluster_label"], f"{p['customers']:,}", f"{p['recency']:.0f}", f"{p['frequency']:.0f}", f"{p['monetary']:,.0f}", f"{p['revenue_share'] * 100:.0f}%"])
        S.append(_table(rows))
    an = DailyAnomaly.objects.filter(is_anomaly=True).order_by("-iso_score")[:10]
    if an:
        S.append(Paragraph("Top anomalous days", h2))
        S.append(_table([["Date", "Revenue £", "Expected £", "Direction", "Why"]] + [
            [str(a.date), f"{a.revenue:,.0f}", f"{a.expected:,.0f}", a.direction, Paragraph(a.reason[:120], small)] for a in an],
            widths=[2.2 * cm, 2.2 * cm, 2.2 * cm, 1.8 * cm, 9 * cm]))
    S.append(Spacer(1, 10))
    S.append(Paragraph("Data: Chen, D. (2015). Online Retail [Dataset]. UCI Machine Learning Repository, CC BY 4.0, "
                       "https://doi.org/10.24432/C5BW33. All figures are computed from the dataset; model scores are on held-out data.", small))
    doc.build(S)
    return buf.getvalue()
