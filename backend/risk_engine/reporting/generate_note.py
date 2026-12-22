"""Generate the one-page RISK COMMITTEE NOTE (PDF) from the validated dashboard JSON.

    cd backend && python -m risk_engine.reporting.generate_note [--json PATH] [--out PATH]

The note reads the same ``risk_dashboard.json`` that the dashboard reads and is
validated against the same schema, so every figure in it matches the dashboard. All
wording comes from deterministic templates and rules.
"""
from __future__ import annotations

import argparse
import io
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.enums import TA_RIGHT  # noqa: E402
from reportlab.lib.pagesizes import A4  # noqa: E402
from reportlab.lib.styles import ParagraphStyle  # noqa: E402
from reportlab.lib.units import mm  # noqa: E402
from reportlab.platypus import (Image, KeepInFrame, Paragraph, SimpleDocTemplate, Spacer, Table,  # noqa: E402
                                TableStyle)

from ..schemas.dashboard import RiskDashboard  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
DEFAULT_JSON = REPO / "frontend" / "public" / "data" / "risk_dashboard.json"
DEFAULT_OUTS = [REPO / "docs" / "risk_committee_note.pdf", REPO / "frontend" / "public" / "risk_committee_note.pdf"]

INK = colors.HexColor("#111827")
MUTED = colors.HexColor("#6B7280")
RULE = colors.HexColor("#D1D5DB")
ACCENT = colors.HexColor("#1D4ED8")
SHADE = colors.HexColor("#F3F4F6")
LINE_COLOURS = ["#1D4ED8", "#0F766E", "#B45309", "#6B7280"]
LABEL = {"garch_t": "GARCH(1,1)-t", "ewma": "EWMA-normal", "hist21": "Hist. vol 21d (normal)",
         "hs500": "Hist. simulation 500d"}

BASE = ParagraphStyle("base", fontName="Helvetica", fontSize=7.2, leading=8.8, textColor=INK)
SMALL = ParagraphStyle("small", parent=BASE, fontSize=6.3, leading=7.6, textColor=MUTED)
H1 = ParagraphStyle("h1", parent=BASE, fontName="Helvetica-Bold", fontSize=15, leading=17)
H2 = ParagraphStyle("h2", parent=BASE, fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=ACCENT,
                    spaceBefore=4, spaceAfter=2)
RIGHT = ParagraphStyle("right", parent=SMALL, alignment=TA_RIGHT)


def pct(x, nd=2):
    return "n/a" if x is None else f"{x:.{nd}f}%"


def frac(x, nd=0):
    return "n/a" if x is None else f"{100 * x:.{nd}f}%"


def table(rows, widths, num_cols_from=1, header=True, left_cols=()):
    t = Table(rows, colWidths=widths, hAlign="LEFT")
    st = [("FONT", (0, 0), (-1, -1), "Helvetica", 6.8), ("TEXTCOLOR", (0, 0), (-1, -1), INK),
          ("ALIGN", (num_cols_from, 0), (-1, -1), "RIGHT"), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
          ("TOPPADDING", (0, 0), (-1, -1), 1.2), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.2),
          ("LEFTPADDING", (0, 0), (-1, -1), 2), ("RIGHTPADDING", (0, 0), (-1, -1), 2),
          ("LINEBELOW", (0, -1), (-1, -1), 0.4, RULE)]
    st += [("ALIGN", (c, 0), (c, -1), "LEFT") for c in left_cols]
    if header:
        st += [("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 6.4), ("TEXTCOLOR", (0, 0), (-1, 0), MUTED),
               ("LINEBELOW", (0, 0), (-1, 0), 0.6, INK)]
    t.setStyle(TableStyle(st))
    return t


def margin_chart(d: dict) -> Image:
    fig, ax = plt.subplots(figsize=(7.4, 1.55), dpi=220)
    for c, inst in zip(LINE_COLOURS, d["margin"]["instruments"]):
        s = pd.Series(inst["series"]["margin_pct"]["garch_t"], index=pd.to_datetime(inst["series"]["dates"]),
                      dtype=float).dropna()
        ax.plot(s.index, s.values, lw=0.7, color=c, label=inst["name"])
    ax.set_ylabel("% of position", fontsize=6, color="#374151")
    ax.tick_params(labelsize=5.5, colors="#374151", length=2)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b %Y"))
    for sp in ("top", "right"):
        ax.spines[sp].set_visible(False)
    for sp in ("left", "bottom"):
        ax.spines[sp].set_color("#9CA3AF")
        ax.spines[sp].set_linewidth(0.5)
    ax.grid(axis="y", color="#E5E7EB", lw=0.4)
    ax.legend(fontsize=5.5, frameon=False, ncol=4, loc="upper right")
    ax.set_title("GARCH-t margin proxy (99% 1-day VaR × √2), out-of-sample", fontsize=6.5, loc="left",
                 color="#111827")
    fig.tight_layout(pad=0.3)
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    buf.seek(0)
    return Image(buf, width=182 * mm, height=182 * mm * 1.55 / 7.4)


def story(d: dict) -> list:
    rp, mg, peer = d["reporting_period"], d["margin"], d["peer"]
    s: list = []
    head = Table([[Paragraph("RISK COMMITTEE NOTE", H1),
                   Paragraph(f"Reporting period <b>{rp['start']} to {rp['end']}</b> ({rp['out_of_sample_days']} "
                             f"out-of-sample trading days)<br/>Generated {d['metadata']['generated_at_utc'][:10]} · "
                             f"schema {d['metadata']['schema_version']} · source: risk_dashboard.json", RIGHT)]],
                 colWidths=[80 * mm, 102 * mm])
    head.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "BOTTOM"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                              ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("LINEBELOW", (0, 0), (-1, 0), 1.2, INK),
                              ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    s += [head, Spacer(1, 2),
          Paragraph("Clearing-House Risk Intelligence: margin risk monitor (TCS, Infosys, Asian Paints, Bajaj Finance) "
                    "and peer risk map (NIFTY 50 universe). Margin figures are an <i>illustrative VaR-derived "
                    "proxy</i>, not a clearing-house initial-margin requirement.", SMALL)]

    # Headline VaR statistics
    s.append(Paragraph("1  Headline VaR statistics (99%, one day)", H2))
    rows = [["Instrument", "GARCH-t breaches", "Kupiec p", "Christ. p", "EWMA breaches", "Kupiec p",
             "Christ. p", "Margin end", "Peak / trough", "Max 5d rise"]]
    for i in mg["instruments"]:
        b = {(x["model"], x["level"]): x for x in i["backtests"]}
        g, e = b[("garch_t", 0.99)], b[("ewma", 0.99)]
        m = i["margin_metrics"]["garch_t"]
        rows.append([i["name"], f"{g['breaches']} ({pct(g['breach_rate_pct'])})", f"{g['kupiec']['p_value']:.3f}",
                     f"{g['christoffersen']['p_value']:.3f}", f"{e['breaches']} ({pct(e['breach_rate_pct'])})",
                     f"{e['kupiec']['p_value']:.3f}", f"{e['christoffersen']['p_value']:.3f}", pct(m["end_pct"]),
                     f"{pct(m['peak_pct'])} / {pct(m['trough_pct'])}", frac(m["max_5d_increase"])])
    s.append(table(rows, [21 * mm, 23 * mm, 13 * mm, 13 * mm, 22 * mm, 13 * mm, 13 * mm, 18 * mm, 28 * mm, 18 * mm]))
    s.append(Paragraph(f"Expected breaches at 99%: {mg['instruments'][0]['backtests'][0]['expected_breaches']:.1f} per "
                       "instrument. Pass = p &gt; 0.05 (Kupiec: H0 breach probability = 1%; Christoffersen: H0 "
                       "breaches independent).", SMALL))

    # Model comparison
    s.append(Paragraph("2  Model comparison (average over 4 instruments)", H2))
    summ = {(x["model"], x["level"]): x for x in mg["model_summary"]}
    specs = {m["key"]: m for m in d["model_specs"]}
    rows = [["Model", "Origin", "99% breach rate", "99% pass both", "95% breach rate", "95% pass both",
             "Margin peak/trough (range)"]]
    for k in LABEL:
        ptt = [i["margin_metrics"][k]["peak_to_trough"] for i in mg["instruments"]]
        rows.append([LABEL[k], specs[k]["origin"], pct(summ[(k, 0.99)]["avg_breach_rate_pct"]),
                     f"{summ[(k, 0.99)]['pass_both']} / 4", pct(summ[(k, 0.95)]["avg_breach_rate_pct"]),
                     f"{summ[(k, 0.95)]['pass_both']} / 4", f"{min(ptt):.1f}x to {max(ptt):.1f}x"])
    s.append(table(rows, [36 * mm, 15 * mm, 22 * mm, 22 * mm, 22 * mm, 22 * mm, 43 * mm], num_cols_from=2))
    s.append(Paragraph(f"Forecast accuracy (QLIKE): GARCH-t reduces loss by {mg['avg_qlike_gain_vs_hist21_pct']:.1f}% vs "
                       f"21-day historical volatility and by {mg['avg_qlike_gain_vs_ewma_pct']:.1f}% vs EWMA (average of "
                       "4). 'new' models are additions in this project and were not part of the original research.",
                       SMALL))

    s.append(Spacer(1, 2))
    s.append(margin_chart(d))

    # Material breaches + stress
    s.append(Paragraph("3  Material breach observations and stress windows", H2))
    allb = [(i["name"], b) for i in mg["instruments"] for b in i["material_breaches"] if b["model"] == "garch_t"]
    allb.sort(key=lambda t: -t[1]["excess_loss_pct"])
    rows = [["Date", "Instrument", "Return", "GARCH-t VaR", "Loss beyond VaR"]]
    for n, b in allb[:4]:
        rows.append([b["date"], n, pct(b["return_pct"]), pct(b["var_pct"]), pct(b["excess_loss_pct"])])
    left = table(rows, [17 * mm, 21 * mm, 14 * mm, 17 * mm, 20 * mm], num_cols_from=2)
    adani = [o for o in mg["stress_peer_observations"]]
    st_rows = [["Window (data available)", "Observation"]]
    for w in mg["stress_windows"]:
        ins = [(i["name"], next(x for x in i["stress"] if x["window"] == w["key"])) for i in mg["instruments"]]
        worst = min(ins, key=lambda t: t[1]["cumulative_return_pct"] if t[1]["cumulative_return_pct"] is not None else 0)
        oos = ins[0][1]["oos_observations"]
        if oos:
            br = sum(x["breaches_99"]["garch_t"] or 0 for _, x in ins)
            txt = (f"{oos} trading days, all out-of-sample; GARCH-t 99% breaches across the 4 names: {br}. Adani stocks: "
                   + "; ".join(f"{o['ticker'].replace('.NS', '')} {pct(o['cumulative_return_pct'], 1)}" for o in adani)
                   + " (peer-universe data).")
        else:
            txt = (f"Before out-of-sample start: VaR n/a. Worst cumulative move {worst[0]} "
                   f"{pct(worst[1]['cumulative_return_pct'], 1)}; worst day {pct(worst[1]['worst_return_pct'], 1)} "
                   f"({worst[1]['worst_day']}).")
        st_rows.append([Paragraph(f"<b>{w['name']}</b><br/>{w['start']} to {w['end']}", SMALL), Paragraph(txt, SMALL)])
    right = Table(st_rows, colWidths=[30 * mm, 59 * mm])
    right.setStyle(TableStyle([("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 6.4), ("TEXTCOLOR", (0, 0), (-1, 0), MUTED),
                               ("LINEBELOW", (0, 0), (-1, 0), 0.6, INK), ("VALIGN", (0, 0), (-1, -1), "TOP"),
                               ("LEFTPADDING", (0, 0), (-1, -1), 2), ("TOPPADDING", (0, 0), (-1, -1), 1),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
    two = Table([[left, right]], colWidths=[91 * mm, 91 * mm])
    two.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0)]))
    s.append(two)

    # Peer migration + watchlist
    s.append(Paragraph("4  Peer-risk migration and watchlist", H2))
    mig = peer["tier_migrations"][-1]
    up = sum(c for i, row in enumerate(mig["counts"]) for j, c in enumerate(row) if j > i)
    down = sum(c for i, row in enumerate(mig["counts"]) for j, c in enumerate(row) if j < i)
    same = sum(mig["counts"][i][i] for i in range(len(mig["counts"])))
    win = {w["name"]: w for w in peer["windows"]}
    latest = win[mig["to_window"]]
    top = next(c for c in latest["clusters"] if c["tier"] == peer["k"])
    s.append(Paragraph(f"Window {latest['label']}: {up} stocks moved to a higher risk tier, {down} to a lower tier, "
                       f"{same} unchanged (vs window {mig['from_window']}). Tier {peer['k']} ({top['tier_label']}): "
                       f"{', '.join(m.replace('.NS', '') for m in top['members'])}; average volatility "
                       f"{frac(top['volatility_avg'])}, average max drawdown {frac(top['max_drawdown_avg'])}.", BASE))
    wl = peer["watchlists"][-1]["items"]
    rule_short = {"escalated_to_top_tier": "to top tier", "tier_jump_2plus": "tier +2", "volatility_up_25pct":
                  "vol +25%", "drawdown_beyond_25pct": "drawdown < -25%"}
    rows = [["Stock", "Sector", "Tier", "Volatility", "Max drawdown", "Triggers"]]
    for w in wl[:5]:
        rows.append([w["stock"].replace(".NS", ""), w["sector"] or "n/a", f"{w['tier_prev']} → {w['tier']}",
                     f"{frac(w['volatility_prev'])} → {frac(w['volatility'])}", frac(w["max_drawdown"]),
                     ", ".join(rule_short[r] for r in w["reasons"])])
    s.append(table(rows, [24 * mm, 36 * mm, 14 * mm, 26 * mm, 20 * mm, 62 * mm], num_cols_from=2,
                   left_cols=(5,)))
    if len(wl) > 5:
        s.append(Paragraph(f"{len(wl) - 5} further watchlist entries in the dashboard.", SMALL))

    # Considerations
    s.append(Paragraph("5  Monitoring considerations (rule-based; evidence in the dashboard)", H2))
    for n, o in enumerate(d["committee"]["observations"], 1):
        s.append(Paragraph(f"<b>{n}. {o['title']}.</b> {o['statement']} <i>Consideration:</i> {o['consideration']}",
                           BASE))
        s.append(Spacer(1, 1.5))
    if not d["committee"]["observations"]:
        s.append(Paragraph("No rule-based consideration fired for this period.", BASE))

    s.append(Paragraph("6  Methodology limitations", H2))
    lim = d["limitations"]
    s.append(Paragraph(" ".join(f"({i}) {t}" for i, t in enumerate([lim[0], lim[1], lim[2], lim[6]], 1)), SMALL))
    s.append(Spacer(1, 2))
    s.append(Paragraph(f"<b>{d['metadata']['disclaimer']}</b> Sources: upspal/GARCH-Volatility-Estimation, "
                       "upspal/K-Means-on-Stocks (original research); prices from Yahoo Finance.", SMALL))
    return s


def generate(json_path: Path = DEFAULT_JSON, outs: list[Path] | None = None) -> list[Path]:
    d = RiskDashboard.model_validate(json.loads(json_path.read_text())).model_dump(mode="json")
    outs = outs or DEFAULT_OUTS
    for out in outs:
        out.parent.mkdir(parents=True, exist_ok=True)
        doc = SimpleDocTemplate(str(out), pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=11 * mm,
                                bottomMargin=9 * mm, title="Risk Committee Note",
                                author="Clearing-House Risk Intelligence", subject="Illustrative research prototype")
        frame_w, frame_h = A4[0] - 28 * mm, A4[1] - 20 * mm
        # KeepInFrame with mode="error" fails the build rather than silently spilling onto a second page.
        doc.build([KeepInFrame(frame_w, frame_h, story(d), mode="error")])
    return outs


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--json", type=Path, default=DEFAULT_JSON)
    ap.add_argument("--out", type=Path, action="append")
    a = ap.parse_args()
    for p in generate(a.json, a.out):
        print(f"wrote {p}")


if __name__ == "__main__":
    main()
