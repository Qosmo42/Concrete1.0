"""Build the three hypothetical case-study workbooks with live Excel formulas.

Every company, account and number produced here is HYPOTHETICAL. Inputs are
blue cells on each workbook's Inputs sheet; everything else is a formula, so a
reader can change an assumption and watch the plan move.

Usage:
    python3 models/build_models.py          # writes case-studies/*/model.xlsx and CSV exports
    soffice --headless --convert-to xlsx ... # optional: recalculate (see models/README.md)
"""

from __future__ import annotations

import csv
import re
import random
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter as L

ROOT = Path(__file__).resolve().parent.parent
BLUE = Font(color="1F4FBF")
BOLD = Font(bold=True)
HEAD = PatternFill("solid", fgColor="E8ECF3")
NOTE = Font(italic=True, color="666666")
BANNER = (
    "HYPOTHETICAL MODEL. Company names, accounts and every number are invented for "
    "illustration. Blue cells are assumptions; everything else is a formula."
)

FMT = {
    "$": '"$"#,##0',
    "$k": '"$"#,##0,"K"',
    "%": "0.0%",
    "x": '0.00"x"',
    "n": "#,##0",
    "n1": "#,##0.0",
    "m": '0.0" mo"',
}


class Inputs:
    """Writes labelled assumptions to an Inputs sheet and remembers their addresses."""

    def __init__(self, ws):
        self.ws = ws
        self.row = 3
        self.ref: dict[str, str] = {}
        ws["A1"] = BANNER
        ws["A1"].font = NOTE
        ws.column_dimensions["A"].width = 52
        ws.column_dimensions["B"].width = 16
        ws.column_dimensions["C"].width = 70

    def section(self, title):
        self.row += 1
        c = self.ws.cell(self.row, 1, title)
        c.font = BOLD
        c.fill = HEAD
        self.row += 1

    def add(self, key, label, value, fmt="n", note="[Assumption]"):
        ws = self.ws
        ws.cell(self.row, 1, label)
        c = ws.cell(self.row, 2, value)
        c.number_format = FMT.get(fmt, fmt)
        if not (isinstance(value, str) and value.startswith("=")):
            c.font = BLUE
        ws.cell(self.row, 3, note).font = NOTE
        self.ref[key] = f"Inputs!$B${self.row}"
        self.row += 1
        return self.ref[key]

    def add_row(self, key, label, values, fmt="n", note="[Assumption]"):
        """A horizontal list of inputs (e.g. hires per period) starting in column B."""
        ws = self.ws
        ws.cell(self.row, 1, label)
        for i, v in enumerate(values):
            c = ws.cell(self.row, 2 + i, v)
            c.number_format = FMT.get(fmt, fmt)
            c.font = BLUE
        ws.cell(self.row, 2 + len(values), note).font = NOTE
        self.ref[key] = (self.row, len(values))
        self.row += 1

    def cell_in_row(self, key, i):
        r, _ = self.ref[key]
        return f"Inputs!${L(2 + i)}${r}"

    def range_of(self, key):
        r, n = self.ref[key]
        return f"Inputs!$B${r}:${L(1 + n)}${r}"


class Sheet:
    """A period-by-column model sheet: column A = label, B = unit, C.. = periods."""

    def __init__(self, ws, periods, header):
        self.ws = ws
        self.n = len(periods)
        self.row = 3
        self.rows: dict[str, int] = {}
        ws["A1"] = BANNER
        ws["A1"].font = NOTE
        ws.column_dimensions["A"].width = 46
        ws.column_dimensions["B"].width = 9
        ws.cell(self.row, 1, header).font = BOLD
        for i, p in enumerate(periods):
            c = ws.cell(self.row, 3 + i, p)
            c.font = BOLD
            c.fill = HEAD
            c.alignment = Alignment(horizontal="center")
            ws.column_dimensions[L(3 + i)].width = 13
        self.row += 1

    def col(self, i):
        return L(3 + i)

    def section(self, title):
        self.row += 1
        c = self.ws.cell(self.row, 1, title)
        c.font = BOLD
        c.fill = HEAD
        self.row += 1

    def add(self, key, label, fn, fmt="n", unit=""):
        """fn(i, col_letter) -> formula string for period i (0-based)."""
        r = self.row
        self.rows[key] = r
        self.ws.cell(r, 1, label)
        self.ws.cell(r, 2, unit).font = NOTE
        for i in range(self.n):
            c = self.ws.cell(r, 3 + i, fn(i, self.col(i)))
            c.number_format = FMT.get(fmt, fmt)
        self.rows[key] = r
        self.row += 1
        return r

    def finalize(self):
        pat = re.compile(r"\u00a7(\w+)\u00a7")
        for row in self.ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and "\u00a7" in c.value:
                    c.value = pat.sub(lambda m: str(self.rows[m.group(1)]), c.value)

    def at(self, key, i):
        return f"{self.col(i)}{self.rows[key]}"

    def prev(self, key, i, first):
        return f"{self.col(i - 1)}{self.rows[key]}" if i > 0 else first


def readme_sheet(wb, title, lines):
    ws = wb.active
    ws.title = "README"
    ws["A1"] = title
    ws["A1"].font = Font(bold=True, size=14)
    ws["A3"] = BANNER
    ws["A3"].font = Font(bold=True, color="B00020")
    for i, line in enumerate(lines):
        ws.cell(5 + i, 1, line)
    ws.column_dimensions["A"].width = 120


def write_table(ws, start_row, headers, rows, fmts=None):
    for j, h in enumerate(headers):
        c = ws.cell(start_row, 1 + j, h)
        c.font = BOLD
        c.fill = HEAD
        ws.column_dimensions[L(1 + j)].width = max(ws.column_dimensions[L(1 + j)].width or 0, min(34, len(str(h)) + 4))
    for i, row in enumerate(rows):
        for j, v in enumerate(row):
            c = ws.cell(start_row + 1 + i, 1 + j, v)
            if fmts and fmts[j]:
                c.number_format = FMT.get(fmts[j], fmts[j])


def export_csv(path, headers, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(headers)
        w.writerows(rows)


def fictional_names(rng, n, nouns):
    first = ["Northbay", "Ironwood", "Bluecrest", "Halcyon", "Granite", "Larkspur", "Meridian",
             "Oakhollow", "Pinecrest", "Redfern", "Silverline", "Tidewater", "Westmark", "Ashgrove",
             "Brightwater", "Cedarfield", "Driftwood", "Eastgate", "Foxridge", "Glenrock", "Harrowgate",
             "Juniper", "Kingsbridge", "Lakeshore", "Millbrook", "Northgate", "Orchard", "Prairie",
             "Quarry", "Riverbend", "Stonebridge", "Thornfield", "Upland", "Valecrest", "Willowmere"]
    rng.shuffle(first)
    return [f"{first[i % len(first)]} {nouns[i % len(nouns)]}" for i in range(n)]


def scoring_sheet(wb, title, criteria, accounts, tiers, csv_path, extra_cols):
    """criteria: list of (name, weight, description). accounts: list of dicts with name, extras, scores.

    Writes a weights block and an account table where Score = SUMPRODUCT(weights, scores) / (5 * SUM(weights)) * 100.
    """
    ws = wb.create_sheet("Account scoring")
    ws["A1"] = BANNER
    ws["A1"].font = NOTE
    ws["A3"] = title
    ws["A3"].font = BOLD
    ws["A4"] = "Each criterion is scored 0 to 5 from the evidence named in the case study. Weights sum to 100."
    ws["A4"].font = NOTE
    write_table(ws, 6, ["Criterion", "Weight", "What earns a 5"], [(c[0], c[1], c[2]) for c in criteria])
    for i in range(len(criteria)):
        ws.cell(7 + i, 2).font = BLUE
    wrow = 6  # header row of weights
    w_first, w_last = 7, 6 + len(criteria)
    trow = w_last + 3
    ws.cell(trow - 1, 1, "Tier thresholds").font = BOLD
    tier_cells = {}
    for k, (tname, cut) in enumerate(tiers):
        ws.cell(trow + k, 1, tname)
        c = ws.cell(trow + k, 2, cut)
        c.font = BLUE
        tier_cells[tname] = f"$B${trow + k}"
    arow = trow + len(tiers) + 2
    headers = ["Account (fictional)"] + extra_cols + [c[0] for c in criteria] + ["Score (0-100)", "Tier"]
    first_score_col = 2 + len(extra_cols)
    last_score_col = first_score_col + len(criteria) - 1
    rows_out = []
    for i, a in enumerate(accounts):
        r = arow + 1 + i
        row = [a["name"]] + a["extras"] + a["scores"]
        sc = L(first_score_col)
        ec = L(last_score_col)
        # weights are vertical; use MMULT-free SUMPRODUCT with TRANSPOSE avoided: build explicit sum
        terms = "+".join(f"{L(first_score_col + j)}{r}*$B${w_first + j}" for j in range(len(criteria)))
        score = f"=ROUND(({terms})/(5*SUM($B${w_first}:$B${w_last}))*100,1)"
        sref = f"{L(last_score_col + 1)}{r}"
        (t1, _), (t2, _), (t3, _) = tiers[0], tiers[1], tiers[2]
        tier = (f'=IF({sref}>={tier_cells[t1]},"{t1}",IF({sref}>={tier_cells[t2]},"{t2}",'
                f'IF({sref}>={tier_cells[t3]},"{t3}","Nurture")))')
        rows_out.append(row + [score, tier])
    write_table(ws, arow, headers, rows_out)
    ws.column_dimensions["A"].width = 36
    # CSV export with the score computed in Python (same formula) for readers without Excel
    wsum = sum(c[1] for c in criteria)
    csv_rows = []
    for a in accounts:
        s = round(sum(x * c[1] for x, c in zip(a["scores"], criteria)) / (5 * wsum) * 100, 1)
        t = "Nurture"
        for tname, cut in tiers:
            if s >= cut:
                t = tname
                break
        csv_rows.append([a["name"]] + a["extras"] + a["scores"] + [s, t])
    csv_rows.sort(key=lambda x: -x[-2])
    export_csv(csv_path, headers, csv_rows)
    return csv_rows


# ---------------------------------------------------------------------------
# Case study 1: Kestrel, Series A AI infrastructure entering enterprise
# ---------------------------------------------------------------------------

def build_kestrel():
    out = ROOT / "case-studies" / "01-series-a-ai-infrastructure-enterprise"
    wb = Workbook()
    readme_sheet(wb, "Kestrel (hypothetical): enterprise GTM capacity and efficiency model", [
        "Sheets: Inputs (assumptions), Ramp (AE cohort ramp matrix), Plan (8-quarter ARR, pipeline, headcount, spend, efficiency),",
        "Territory (named-account territory carve and workload balance), Account scoring (weighted fit + signal model).",
        "Quarters run Q1 to Q8 from the start of the enterprise motion. Enterprise ARR starts at zero; core ARR is the existing self-serve and mid-market base.",
        "Change any blue cell on Inputs and every downstream number recalculates.",
    ])
    I = Inputs(wb.create_sheet("Inputs"))
    I.section("Starting position")
    I.add("core_arr", "Core ARR at start (self-serve + mid-market)", 4_000_000, "$")
    I.add("core_new", "Core gross new ARR per quarter (self-serve + inside sales)", 380_000, "$")
    I.add("core_exp", "Core expansion per quarter, % of opening core ARR", 0.045, "%")
    I.add("core_churn", "Core gross churn per quarter, % of opening core ARR", 0.03, "%")
    I.add("core_sm", "Core S&M spend per quarter (existing team + marketing)", 1_150_000, "$")
    I.section("Enterprise motion")
    I.add_row("hires", "Enterprise AE hires by quarter (Q1..Q8)", [2, 2, 2, 1, 2, 1, 1, 0])
    I.add_row("ramp", "Productivity by tenure quarter (1st..5th+)", [0, 0.25, 0.6, 0.85, 1.0], "%")
    I.add("quota", "Annual new-ARR quota per fully ramped AE", 1_400_000, "$")
    I.add("attain", "Average quota attainment", 0.70, "%")
    I.add("acv", "Average enterprise land ACV", 165_000, "$")
    I.add("win", "Win rate, stage 2+ pipeline to closed-won", 0.22, "%")
    I.add("cover", "Pipeline coverage target at quarter start", "=1/" + "B0", "x", "Derived: 1 / win rate")
    I.add("ent_exp", "Enterprise expansion per quarter, % of opening enterprise ARR (usage growth)", 0.08, "%")
    I.add("ent_churn", "Enterprise gross churn per quarter", 0.015, "%")
    I.section("Pipeline source mix (must sum to 100%)")
    I.add("src_sdr", "SDR signal-based outbound", 0.35, "%")
    I.add("src_ae", "AE and executive sourced", 0.20, "%")
    I.add("src_pqa", "Product-qualified accounts (engineers already on self-serve)", 0.30, "%")
    I.add("src_partner", "Partners (cloud marketplace, SI)", 0.15, "%")
    I.section("Cost structure")
    I.add("ae_ote", "Enterprise AE OTE", 320_000, "$")
    I.add("se_ratio", "Solutions engineers per AE", 0.5, "n1")
    I.add("se_ote", "Solutions engineer OTE", 245_000, "$")
    I.add("sdr_ratio", "SDRs per AE", 0.5, "n1")
    I.add("sdr_ote", "SDR OTE", 105_000, "$")
    I.add("load", "Loaded cost multiplier on OTE (benefits, tax, tools, T&E)", 1.25, "x")
    I.add("lead", "Enterprise leadership + RevOps, loaded per year", 640_000, "$")
    I.add("prog_fixed", "Enterprise marketing programs, fixed per quarter", 120_000, "$")
    I.add("prog_ae", "Enterprise programs per AE per quarter (events, ABM, POC credits)", 35_000, "$")
    I.add("gm", "Gross margin (inference compute is in COGS)", 0.62, "%")
    # fix the derived coverage formula now that win rate address is known
    r = int(I.ref["cover"].split("$")[-1])
    I.ws.cell(r, 2, f"=1/{I.ref['win'].replace('Inputs!', '')}")

    Q = [f"Q{i}" for i in range(1, 9)]
    # Ramp matrix
    R = wb.create_sheet("Ramp")
    R["A1"] = BANNER
    R["A1"].font = NOTE
    R["A3"] = "Ramped AE equivalents: row = hire cohort, column = quarter"
    R["A3"].font = BOLD
    for j, q in enumerate(Q):
        R.cell(4, 3 + j, q).font = BOLD
    ramp_rng = I.range_of("ramp")
    for i in range(8):
        R.cell(5 + i, 1, f"Cohort hired {Q[i]}")
        R.cell(5 + i, 2, f"={I.cell_in_row('hires', i)}")
        for j in range(8):
            age = j - i + 1
            R.cell(5 + i, 3 + j, f"=IF({age}>=1,$B{5 + i}*INDEX({ramp_rng},1,MIN({age},5)),0)" if age >= 1 else 0)
            R.cell(5 + i, 3 + j).number_format = "0.00"
    R.cell(13, 1, "Ramped AE equivalents").font = BOLD
    for j in range(8):
        R.cell(13, 3 + j, f"=SUM({L(3 + j)}5:{L(3 + j)}12)").number_format = "0.00"

    S = Sheet(wb.create_sheet("Plan"), Q, "Kestrel enterprise plan (hypothetical)")
    ref = I.ref
    S.section("Enterprise capacity")
    S.add("hires", "AE hires", lambda i, c: f"={I.cell_in_row('hires', i)}")
    S.add("aes", "AEs on staff (end of quarter)", lambda i, c: f"=SUM($C{S.rows['hires']}:{c}{S.rows['hires']})")
    S.add("ramped", "Ramped AE equivalents", lambda i, c: f"=Ramp!{c}13", "n1")
    S.add("ent_new", "New enterprise ARR booked", lambda i, c: f"={c}{S.rows['ramped']}*{ref['quota']}/4*{ref['attain']}", "$")
    S.add("deals", "Enterprise deals won", lambda i, c: f"={c}{S.rows['ent_new']}/{ref['acv']}", "n1")
    S.section("Pipeline required")
    S.add("pipe", "Stage 2+ pipeline needed for the quarter's bookings", lambda i, c: f"={c}{S.rows['ent_new']}/{ref['win']}", "$")
    S.add("p_sdr", "  from SDR signal-based outbound", lambda i, c: f"={c}{S.rows['pipe']}*{ref['src_sdr']}", "$")
    S.add("p_ae", "  from AE and executive sourcing", lambda i, c: f"={c}{S.rows['pipe']}*{ref['src_ae']}", "$")
    S.add("p_pqa", "  from product-qualified accounts", lambda i, c: f"={c}{S.rows['pipe']}*{ref['src_pqa']}", "$")
    S.add("p_par", "  from partners", lambda i, c: f"={c}{S.rows['pipe']}*{ref['src_partner']}", "$")
    S.add("opps", "Stage 2+ opportunities needed", lambda i, c: f"={c}{S.rows['pipe']}/{ref['acv']}", "n1")
    S.section("Enterprise ARR")
    S.add("e_open", "Opening enterprise ARR", lambda i, c: "=0" if i == 0 else f"={S.col(i - 1)}\u00a7e_close\u00a7", "$")
    S.add("e_new", "+ New enterprise ARR", lambda i, c: f"={c}{S.rows['ent_new']}", "$")
    S.add("e_exp", "+ Expansion (usage growth)", lambda i, c: f"={c}{S.rows['e_open']}*{ref['ent_exp']}", "$")
    S.add("e_churn", "- Gross churn", lambda i, c: f"=-{c}{S.rows['e_open']}*{ref['ent_churn']}", "$")
    S.add("e_close", "Closing enterprise ARR", lambda i, c: f"=SUM({c}{S.rows['e_open']}:{c}{S.rows['e_churn']})", "$")
    S.section("Core ARR")
    S.add("c_open", "Opening core ARR", lambda i, c: f"={ref['core_arr']}" if i == 0 else f"={S.col(i - 1)}\u00a7c_close\u00a7", "$")
    S.add("c_new", "+ Gross new", lambda i, c: f"={ref['core_new']}", "$")
    S.add("c_exp", "+ Expansion", lambda i, c: f"={c}{S.rows['c_open']}*{ref['core_exp']}", "$")
    S.add("c_churn", "- Gross churn", lambda i, c: f"=-{c}{S.rows['c_open']}*{ref['core_churn']}", "$")
    S.add("c_close", "Closing core ARR", lambda i, c: f"=SUM({c}{S.rows['c_open']}:{c}{S.rows['c_churn']})", "$")
    S.section("Company totals")
    S.add("arr", "Total ARR", lambda i, c: f"={c}{S.rows['e_close']}+{c}{S.rows['c_close']}", "$")
    S.add("nn", "Net new ARR in quarter", lambda i, c: f"={c}{S.rows['arr']}-" + (f"{ref['core_arr']}" if i == 0 else f"{S.col(i - 1)}{S.rows['arr']}"), "$")
    S.add("ent_share", "Enterprise share of ARR", lambda i, c: f"={c}{S.rows['e_close']}/{c}{S.rows['arr']}", "%")
    S.section("Go-to-market headcount and spend")
    S.add("ses", "Solutions engineers", lambda i, c: f"=ROUNDUP({c}{S.rows['aes']}*{ref['se_ratio']},0)")
    S.add("sdrs", "SDRs", lambda i, c: f"=ROUNDUP({c}{S.rows['aes']}*{ref['sdr_ratio']},0)")
    S.add("cost_ae", "Enterprise AE cost", lambda i, c: f"={c}{S.rows['aes']}*{ref['ae_ote']}*{ref['load']}/4", "$")
    S.add("cost_se", "SE cost", lambda i, c: f"={c}{S.rows['ses']}*{ref['se_ote']}*{ref['load']}/4", "$")
    S.add("cost_sdr", "SDR cost", lambda i, c: f"={c}{S.rows['sdrs']}*{ref['sdr_ote']}*{ref['load']}/4", "$")
    S.add("cost_lead", "Leadership + RevOps", lambda i, c: f"={ref['lead']}/4", "$")
    S.add("cost_prog", "Enterprise programs", lambda i, c: f"={ref['prog_fixed']}+{c}{S.rows['aes']}*{ref['prog_ae']}", "$")
    S.add("ent_sm", "Enterprise S&M", lambda i, c: f"=SUM({c}{S.rows['cost_ae']}:{c}{S.rows['cost_prog']})", "$")
    S.add("sm", "Total S&M (enterprise + core)", lambda i, c: f"={c}{S.rows['ent_sm']}+{ref['core_sm']}", "$")
    S.section("Efficiency")
    S.add("magic", "Magic number (net new ARR / prior-quarter S&M)",
          lambda i, c: f"={c}{S.rows['nn']}/" + (f"{c}{S.rows['sm']}" if i == 0 else f"{S.col(i - 1)}{S.rows['sm']}"), "x")
    S.add("payback", "CAC payback, months (S&M / (net new ARR x GM / 12))",
          lambda i, c: f"=IFERROR({c}{S.rows['sm']}/({c}{S.rows['nn']}*{ref['gm']}/12),\"n/a\")", "m")
    S.add("ent_eff", "Enterprise efficiency (new + expansion ARR / enterprise S&M)",
          lambda i, c: f"=({c}{S.rows['e_new']}+{c}{S.rows['e_exp']})/{c}{S.rows['ent_sm']}", "x")
    S.add("cum_eff", "Cumulative enterprise ARR / cumulative enterprise S&M",
          lambda i, c: f"={c}{S.rows['e_close']}/SUM($C{S.rows['ent_sm']}:{c}{S.rows['ent_sm']})", "x")

    # Territory carve
    T = wb.create_sheet("Territory")
    T["A1"] = BANNER
    T["A1"].font = NOTE
    T["A3"] = "Named-account territory carve for the first seven enterprise AEs (account counts are assumptions). Hires 8-11 split TECH-W, FS-EAST, HLS and RETAIL as those books reach 70% coverage."
    T["A3"].font = BOLD
    T["A4"] = "Workload points = Tier A x 3 + Tier B x 1.5 + Tier C x 0.5. Target 120 to 140 points per AE, within plus or minus 10% of the average."
    T["A4"].font = NOTE
    terr = [
        ("ENT-FS-EAST", "Financial services: banks, insurers, asset managers", "Northeast + Mid-Atlantic", 18, 34, 60, "Data residency, model risk mgmt (SR 11-7 style reviews), private VPC"),
        ("ENT-FS-CW", "Financial services", "Central + West", 16, 30, 58, "Same as above; more regional banks and fintech"),
        ("ENT-HLS", "Healthcare, payers, life sciences", "National", 17, 32, 62, "PHI handling, BAA, on-prem/VPC inference"),
        ("ENT-RETAIL", "Retail, CPG, marketplaces", "National", 15, 36, 70, "Search/catalog AI at scale, cost per token pressure"),
        ("ENT-INDUS", "Industrial, logistics, energy", "National", 14, 30, 66, "Edge + VPC deployment, document AI"),
        ("ENT-TECH-E", "Software and internet (1,000+ employees)", "East", 17, 33, 55, "Platform teams replacing a self-built inference stack"),
        ("ENT-TECH-W", "Software and internet (1,000+ employees)", "West", 19, 35, 52, "Same; highest PQA density from self-serve usage"),
        ("ENT-PUBSEC", "Public sector and regulated research (hold)", "National", 0, 0, 0, "Deferred until FedRAMP path is funded; route inbound to partners"),
    ]
    hdr = ["Territory", "Vertical", "Region", "Tier A", "Tier B", "Tier C", "Total accounts", "Workload points", "Variance vs avg", "Entry wedge"]
    write_table(T, 6, hdr, [])
    for k, t in enumerate(terr):
        r = 7 + k
        for j, v in enumerate(t[:6]):
            c = T.cell(r, 1 + j, v)
            if j >= 3:
                c.font = BLUE
        T.cell(r, 7, f"=SUM(D{r}:F{r})")
        T.cell(r, 8, f"=D{r}*3+E{r}*1.5+F{r}*0.5")
        T.cell(r, 9, f'=IF(H{r}=0,"held",H{r}/AVERAGEIF($H$7:$H$14,">0")-1)').number_format = "0%"
        T.cell(r, 10, t[6])
    T.cell(15, 1, "Total").font = BOLD
    for col in "DEFGH":
        T[f"{col}15"] = f"=SUM({col}7:{col}14)"
    for col, w in zip("ABCDEFGHIJ", [14, 44, 24, 8, 8, 8, 14, 15, 15, 70]):
        T.column_dimensions[col].width = w
    export_csv(out / "territory-plan.csv", hdr[:6] + ["Total accounts", "Workload points", "Entry wedge"],
               [list(t[:6]) + [t[3] + t[4] + t[5], t[3] * 3 + t[4] * 1.5 + t[5] * 0.5, t[6]] for t in terr])

    # Account scoring
    rng = random.Random(11)
    criteria = [
        ("Production AI workload signal", 25, "Public job posts or engineering blog show LLM features in production, not pilots"),
        ("Self-serve footprint (PQA)", 20, "3+ engineers from the domain active on Kestrel self-serve in the last 30 days"),
        ("Deployment constraint", 20, "Regulated data that cannot leave a VPC or region; named in security docs or job posts"),
        ("Inference spend pain", 15, "GPU/ML platform hiring, cost-optimization initiatives, or public complaints about token costs"),
        ("Buying-group access", 10, "Known champion plus a reachable VP Eng/Platform or CDO"),
        ("Timing trigger", 10, "New CTO/CDO, AI budget announced, or cloud commit renewal inside 2 quarters"),
    ]
    verts = ["Regional bank", "Health insurer", "Retailer", "Logistics", "Software", "Asset manager", "Medtech", "Marketplace"]
    names = fictional_names(rng, 30, ["Financial", "Health", "Retail", "Freight", "Systems", "Capital", "Bio", "Commerce"])
    accts = []
    for i, n in enumerate(names):
        base = rng.choice([1, 2, 3, 4])
        scores = [max(0, min(5, base + rng.choice([-1, 0, 1, 2]))) for _ in criteria]
        accts.append({"name": n, "extras": [verts[i % len(verts)], rng.choice(["East", "Central", "West"]), rng.choice([1200, 2500, 4800, 9000, 15000, 32000])], "scores": scores})
    scoring_sheet(wb, "Kestrel enterprise account score (hypothetical accounts)", criteria, accts,
                  [("Tier A", 72), ("Tier B", 55), ("Tier C", 40)], out / "account-scoring.csv",
                  ["Vertical", "Region", "Employees"])
    out.mkdir(parents=True, exist_ok=True)
    S.finalize()
    wb.save(out / "model.xlsx")


# ---------------------------------------------------------------------------
# Case study 2: Policyloom, vertical AI for independent insurance agencies
# ---------------------------------------------------------------------------

def build_policyloom():
    out = ROOT / "case-studies" / "02-vertical-ai-first-1m-arr"
    wb = Workbook()
    readme_sheet(wb, "Policyloom (hypothetical): path to $1M ARR, monthly model", [
        "Sheets: Inputs, Plan (24 months of customers, MRR, ARR, channel mix, costs, cash), Territory (beachhead sequencing), Account scoring.",
        "New customers are modeled as expected values per month, so fractional agencies appear. Read them as run rates, not a forecast of exact logos.",
        "Change any blue cell on Inputs and every downstream number recalculates.",
    ])
    I = Inputs(wb.create_sheet("Inputs"))
    I.section("Starting position (month 0)")
    I.add("cust0", "Paying agencies at start", 14)
    I.add("mrr0", "MRR at start", 11_900, "$")
    I.add("cash0", "Cash at start (seed round)", 2_400_000, "$")
    I.section("Pricing and mix of new agencies")
    I.add("p_s", "Small agency (1-10 staff) monthly price", 450, "$")
    I.add("p_m", "Mid agency (11-50 staff) monthly price", 1_350, "$")
    I.add("p_l", "Large agency or cluster (51+ staff) monthly price", 3_900, "$")
    I.add("mix_s", "Share of new agencies: small", 0.50, "%")
    I.add("mix_m", "Share of new agencies: mid", 0.42, "%")
    I.add("mix_l", "Share of new agencies: large", 0.08, "%")
    I.add("blend", "Blended starting MRR per new agency", "=0", "$", "Derived from price x mix")
    I.section("Acquisition channels (new agencies per month)")
    I.add("f_early", "Founder-led sales, months 1-6", 2.5, "n1")
    I.add("f_late", "Founder-led sales, month 7 onward (founder moves to partners and the biggest deals)", 1.0, "n1")
    I.add_row("ae_hire", "AE start months (AE1, AE2, AE3)", [3, 9, 15])
    I.add_row("ae_ramp", "AE productivity by month of tenure (1st..5th+)", [0, 0.25, 0.5, 0.75, 1.0], "%")
    I.add("ae_full", "New agencies per fully ramped AE per month", 3.0, "n1")
    I.add("par_start", "Month the partner channel (agency network + AMS marketplace) starts producing", 7)
    I.add("par_first", "Partner-sourced agencies in first producing month", 0.5, "n1")
    I.add("par_step", "Monthly increase in partner-sourced agencies", 0.35, "n1")
    I.add("par_cap", "Partner-sourced agencies per month, cap", 5.0, "n1")
    I.add("ref_rate", "Referral rate: new agencies per month as % of customer base", 0.012, "%")
    I.section("Retention and expansion")
    I.add("churn", "Monthly logo churn", 0.012, "%")
    I.add("expand", "Monthly expansion, % of opening MRR (seats, locations, modules)", 0.015, "%")
    I.section("Costs")
    I.add("founders", "Founder salaries, total per month", 16_000, "$")
    I.add("eng", "Engineering + product payroll per month", 58_000, "$")
    I.add("ae_ote", "AE OTE (annual)", 125_000, "$")
    I.add("load", "Loaded multiplier on payroll", 1.2, "x")
    I.add_row("csm_hire", "CSM start months (CSM1, CSM2)", [6, 14])
    I.add("csm_ote", "CSM salary (annual)", 80_000, "$")
    I.add("cogs", "LLM + infrastructure + AMS API cost per agency per month", 160, "$")
    I.add("par_share", "Partner revenue share on partner-sourced MRR", 0.15, "%")
    I.add("mktg", "Marketing and events per month", 6_000, "$")
    I.add("assoc", "Association sponsorships per month from partner start month", 3_500, "$")
    I.add("ga", "G&A, tools, insurance, legal per month", 9_000, "$")
    ref = I.ref
    r = int(ref["blend"].split("$")[-1])
    a = lambda k: ref[k].replace("Inputs!", "")
    I.ws.cell(r, 2, f"={a('p_s')}*{a('mix_s')}+{a('p_m')}*{a('mix_m')}+{a('p_l')}*{a('mix_l')}")

    M = [f"M{i}" for i in range(1, 25)]
    S = Sheet(wb.create_sheet("Plan"), M, "Policyloom monthly plan (hypothetical)")
    S.section("Sales capacity")

    def ae_ramped(i, c):
        m = i + 1
        terms = []
        for k in range(3):
            h = I.cell_in_row("ae_hire", k)
            terms.append(f"IF({m}>={h},INDEX({I.range_of('ae_ramp')},1,MIN({m}-{h}+1,5)),0)")
        return "=" + "+".join(terms)

    S.add("aes", "AEs on staff", lambda i, c: "=" + "+".join(f"IF({i + 1}>={I.cell_in_row('ae_hire', k)},1,0)" for k in range(3)))
    S.add("ramped", "Ramped AE equivalents", ae_ramped, "n1")
    S.section("New agencies by channel")
    S.add("n_f", "Founder-led", lambda i, c: f"={ref['f_early']}" if i < 6 else f"={ref['f_late']}", "n1")
    S.add("n_ae", "AE-sourced and closed", lambda i, c: f"={c}{S.rows['ramped']}*{ref['ae_full']}", "n1")
    S.add("n_p", "Partner-sourced (agency networks, AMS marketplace)",
          lambda i, c: f"=IF({i + 1}>={ref['par_start']},MIN({ref['par_cap']},{ref['par_first']}+{ref['par_step']}*({i + 1}-{ref['par_start']})),0)", "n1")
    S.add("n_r", "Referral", lambda i, c: "=" + (ref["cust0"] if i == 0 else f"{S.col(i - 1)}\u00a7cust\u00a7") + f"*{ref['ref_rate']}", "n1")
    S.add("n_tot", "Total new agencies", lambda i, c: f"=SUM({c}{S.rows['n_f']}:{c}{S.rows['n_r']})", "n1")
    S.section("Customers and revenue")
    S.add("cust_open", "Opening agencies", lambda i, c: f"={ref['cust0']}" if i == 0 else f"={S.col(i - 1)}\u00a7cust\u00a7", "n1")
    S.add("churned", "Churned agencies", lambda i, c: f"={c}{S.rows['cust_open']}*{ref['churn']}", "n1")
    S.add("cust", "Closing agencies", lambda i, c: f"={c}{S.rows['cust_open']}-{c}{S.rows['churned']}+{c}{S.rows['n_tot']}", "n1")
    S.add("mrr_open", "Opening MRR", lambda i, c: f"={ref['mrr0']}" if i == 0 else f"={S.col(i - 1)}\u00a7mrr\u00a7", "$")
    S.add("mrr_new", "+ New MRR", lambda i, c: f"={c}{S.rows['n_tot']}*{ref['blend']}", "$")
    S.add("mrr_exp", "+ Expansion MRR", lambda i, c: f"={c}{S.rows['mrr_open']}*{ref['expand']}", "$")
    S.add("mrr_churn", "- Churned MRR", lambda i, c: f"=-{c}{S.rows['mrr_open']}*{ref['churn']}", "$")
    S.add("mrr", "Closing MRR", lambda i, c: f"=SUM({c}{S.rows['mrr_open']}:{c}{S.rows['mrr_churn']})", "$")
    S.add("arr", "ARR (closing MRR x 12)", lambda i, c: f"={c}{S.rows['mrr']}*12", "$")
    S.add("hit", "Reached $1M ARR?", lambda i, c: f'=IF({c}{S.rows["arr"]}>=1000000,"YES","")')
    S.add("par_mrr", "Cumulative partner-sourced MRR (for rev share)",
          lambda i, c: "=" + ("" if i == 0 else f"{S.col(i - 1)}{S.rows['par_mrr']}*(1-{ref['churn']})+") + f"{c}{S.rows['n_p']}*{ref['blend']}", "$")
    S.section("Costs and cash")
    S.add("csms", "CSMs on staff", lambda i, c: "=" + "+".join(f"IF({i + 1}>={I.cell_in_row('csm_hire', k)},1,0)" for k in range(2)))
    S.add("c_people", "Payroll (founders, eng, AEs, CSMs), loaded",
          lambda i, c: f"=({ref['founders']}+{ref['eng']}+{c}{S.rows['aes']}*{ref['ae_ote']}/12+{c}{S.rows['csms']}*{ref['csm_ote']}/12)*{ref['load']}", "$")
    S.add("c_cogs", "COGS (LLM, infra, AMS APIs)", lambda i, c: f"={c}{S.rows['cust']}*{ref['cogs']}", "$")
    S.add("c_par", "Partner revenue share", lambda i, c: f"={c}{S.rows['par_mrr']}*{ref['par_share']}", "$")
    S.add("c_mktg", "Marketing, events, sponsorships",
          lambda i, c: f"={ref['mktg']}+IF({i + 1}>={ref['par_start']},{ref['assoc']},0)", "$")
    S.add("c_ga", "G&A", lambda i, c: f"={ref['ga']}", "$")
    S.add("cost", "Total cost", lambda i, c: f"=SUM({c}{S.rows['c_people']}:{c}{S.rows['c_ga']})", "$")
    S.add("burn", "Net burn (cost - revenue)", lambda i, c: f"={c}{S.rows['cost']}-{c}{S.rows['mrr']}", "$")
    S.add("cash", "Ending cash", lambda i, c: f"={ref['cash0']}-{c}{S.rows['burn']}" if i == 0 else f"={S.col(i - 1)}{S.rows['cash']}-{c}{S.rows['burn']}", "$")
    S.add("gm", "Gross margin (after COGS and partner share)", lambda i, c: f"=1-({c}{S.rows['c_cogs']}+{c}{S.rows['c_par']})/{c}{S.rows['mrr']}", "%")
    S.add("bm", "Burn multiple, trailing 3 months (net burn / net new ARR)",
          lambda i, c: '=""' if i < 3 else f'=IFERROR(SUM({S.col(i - 2)}{S.rows["burn"]}:{c}{S.rows["burn"]})/({c}{S.rows["arr"]}-{S.col(i - 3)}{S.rows["arr"]}),"")', "x")
    S.section("Summary")
    lastc = S.col(23)
    S.ws.cell(S.row + 1, 1, "First month at or above $1M ARR").font = BOLD
    S.ws.cell(S.row + 1, 3, f'=IFERROR(INDEX($C$3:${lastc}$3,MATCH("YES",$C${S.rows["hit"]}:${lastc}${S.rows["hit"]},0)),"not in 24 months")')
    S.ws.cell(S.row + 2, 1, "Lowest cash balance in 24 months").font = BOLD
    c = S.ws.cell(S.row + 2, 3, f"=MIN($C${S.rows['cash']}:${lastc}${S.rows['cash']})")
    c.number_format = FMT["$"]
    S.ws.cell(S.row + 3, 1, "Agencies at month 24").font = BOLD
    S.ws.cell(S.row + 3, 3, f"={lastc}{S.rows['cust']}").number_format = "0"
    S.ws.cell(S.row + 4, 1, "Share of month-24 new agencies from partners + referral").font = BOLD
    S.ws.cell(S.row + 4, 3, f"=({lastc}{S.rows['n_p']}+{lastc}{S.rows['n_r']})/{lastc}{S.rows['n_tot']}").number_format = "0%"
    summary_row = S.row + 1

    # Territory / beachhead sequencing
    T = wb.create_sheet("Territory")
    T["A1"] = BANNER
    T["A1"].font = NOTE
    T["A3"] = "Beachhead sequencing. National total of about 39,000 independent P&C agencies (Big I / Future One, 2024 Agency Universe Study); the split by state and AMS share are assumptions to replace with a licensed list."
    T["A3"].font = BOLD
    terr = [
        ("Wave 1 (M1-M6)", "Gulf South: AL, MS, LA, FL Panhandle", 2400, 0.45, "Founder", "Hurricane-exposed books make renewal remarketing and policy checking urgent every spring"),
        ("Wave 1 (M1-M6)", "Georgia + Tennessee", 2900, 0.40, "Founder + AE1", "Dense mid-size commercial agencies; strong state association events"),
        ("Wave 2 (M7-M12)", "Texas", 6000, 0.40, "AE1 + partner", "Largest single state market; cluster/network membership common"),
        ("Wave 2 (M7-M12)", "Carolinas + Virginia", 3800, 0.40, "AE2", "Commercial lines heavy; AMS consolidation underway"),
        ("Wave 3 (M13-M24)", "Midwest (OH, IN, IL, MI)", 7200, 0.35, "AE3 + partner", "Mature agency networks; partner-led motion"),
        ("Wave 3 (M13-M24)", "Rest of US", 16700, 0.30, "Partner + inbound only", "No direct coverage until unit economics prove out"),
    ]
    hdr = ["Wave", "Geography", "Independent agencies (assumed)", "Share using a supported AMS (assumed)", "Coverage", "Serviceable agencies", "Why this order"]
    write_table(T, 5, hdr, [])
    for k, t in enumerate(terr):
        r = 6 + k
        T.cell(r, 1, t[0]); T.cell(r, 2, t[1])
        T.cell(r, 3, t[2]).font = BLUE
        cc = T.cell(r, 4, t[3]); cc.font = BLUE; cc.number_format = "0%"
        T.cell(r, 5, t[4])
        T.cell(r, 6, f"=ROUND(C{r}*D{r},0)").number_format = "#,##0"
        T.cell(r, 7, t[5])
    T.cell(12, 1, "Total").font = BOLD
    T["C12"] = "=SUM(C6:C11)"; T["F12"] = "=SUM(F6:F11)"
    for col, w in zip("ABCDEFG", [16, 36, 18, 18, 20, 16, 80]):
        T.column_dimensions[col].width = w
    export_csv(out / "territory-plan.csv", hdr, [list(t[:5]) + [round(t[2] * t[3]), t[5]] for t in terr])

    rng = random.Random(31)
    criteria = [
        ("Commercial lines share", 20, "60%+ of premium is commercial lines (more certificates, endorsements, policy checks)"),
        ("Supported AMS in use", 20, "Runs an agency management system Policyloom integrates with today"),
        ("Staffing strain", 20, "Open CSR or account manager roles for 60+ days, or recent turnover posted"),
        ("Growth or M&A trigger", 15, "Acquired a book, joined a network, or opened a location in the last 12 months"),
        ("Principal reachable", 15, "Owner or COO active in state association or reachable through a mutual connection"),
        ("Cat-exposed book", 10, "Meaningful coastal or wind-exposed property book (renewal remarketing pressure)"),
    ]
    names = fictional_names(rng, 30, ["Insurance Group", "Agency", "Risk Partners", "Insurance", "Underwriters", "Insurance Services"])
    states = ["AL", "MS", "LA", "FL", "GA", "TN", "TX"]
    accts = []
    for n in names:
        base = rng.choice([1, 2, 3, 4])
        scores = [max(0, min(5, base + rng.choice([-1, 0, 1, 2]))) for _ in criteria]
        accts.append({"name": n, "extras": [rng.choice(states), rng.choice([4, 8, 14, 22, 35, 60, 90])], "scores": scores})
    scoring_sheet(wb, "Policyloom agency score (hypothetical agencies)", criteria, accts,
                  [("Tier A", 70), ("Tier B", 52), ("Tier C", 38)], out / "account-scoring.csv", ["State", "Staff"])
    out.mkdir(parents=True, exist_ok=True)
    S.finalize()
    wb.save(out / "model.xlsx")


# ---------------------------------------------------------------------------
# Case study 3: Tillwright, established AP automation SaaS, outbound efficiency
# ---------------------------------------------------------------------------

def build_tillwright():
    out = ROOT / "case-studies" / "03-outbound-efficiency-without-headcount"
    wb = Workbook()
    readme_sheet(wb, "Tillwright (hypothetical): outbound efficiency at flat headcount", [
        "Sheets: Inputs, Funnel (current state vs three future-state scenarios, per SDR and team), Capacity (SDR time reallocation),",
        "Pilot (sample size for the holdout test), Territory (signal-density pods), Account scoring.",
        "Headcount is held flat at 12 SDRs and 20 AEs in every scenario. The question is output per head and cost per pipeline dollar.",
    ])
    I = Inputs(wb.create_sheet("Inputs"))
    I.section("Team (held flat)")
    I.add("sdrs", "SDRs", 12)
    I.add("sdr_cost", "SDR loaded cost per year", 128_000, "$")
    I.add("tools_now", "Current outbound tool stack per year (sequencer, data, dialer)", 186_000, "$")
    I.add("tools_add", "Added for the new motion per year (signals, enrichment credits, research platform)", 96_000, "$")
    I.add("llm_cost", "LLM + enrichment cost per researched account", 0.85, '"$"0.00')
    I.add("ramp_months", "Months of the first year lost to rollout and learning", 2)
    ref = I.ref

    F = wb.create_sheet("Funnel")
    F["A1"] = BANNER
    F["A1"].font = NOTE
    cols = ["Current (volume)", "Future: conservative", "Future: base", "Future: stretch"]
    F["A3"] = "Per SDR per month unless stated"
    F["A3"].font = BOLD
    for j, h in enumerate(cols):
        c = F.cell(3, 2 + j, h); c.font = BOLD; c.fill = HEAD
        F.column_dimensions[L(2 + j)].width = 22
    F.column_dimensions["A"].width = 58
    inputs = [
        ("accts", "Accounts worked", [400, 170, 160, 150], "n"),
        ("cpa", "Contacts per account", [3.0, 2.6, 2.6, 2.6], "n1"),
        ("reply", "Reply rate (any reply, per contact)", [0.016, 0.035, 0.048, 0.060], "%"),
        ("pos", "Positive share of replies", [0.32, 0.36, 0.40, 0.44], "%"),
        ("book", "Meetings booked per positive reply", [0.62, 0.65, 0.68, 0.70], "%"),
        ("calls_mtg", "Meetings booked from calls (per SDR per month)", [3.0, 3.2, 3.4, 3.7], "n1"),
        ("held", "Show rate", [0.78, 0.81, 0.84, 0.86], "%"),
        ("sqo", "Held meeting to sales-qualified opportunity", [0.42, 0.48, 0.52, 0.55], "%"),
        ("win", "SQO to closed-won", [0.20, 0.21, 0.22, 0.23], "%"),
        ("acv", "Average new-logo ACV", [41_000, 43_000, 44_000, 45_000], "$"),
    ]
    rr = {}
    r = 4
    F.cell(r, 1, "Inputs [Assumption]").font = BOLD
    r += 1
    for key, label, vals, fmt in inputs:
        F.cell(r, 1, label)
        for j, v in enumerate(vals):
            c = F.cell(r, 2 + j, v); c.font = BLUE; c.number_format = FMT[fmt]
        rr[key] = r
        r += 1
    r += 1
    F.cell(r, 1, "Outputs").font = BOLD
    r += 1

    def out_row(key, label, f, fmt):
        nonlocal r
        F.cell(r, 1, label)
        for j in range(4):
            c = L(2 + j)
            cell = F.cell(r, 2 + j, f(c))
            cell.number_format = FMT.get(fmt, fmt)
        rr[key] = r
        r += 1

    g = lambda k, c: f"{c}{rr[k]}"
    out_row("contacts", "Contacts touched", lambda c: f"={g('accts', c)}*{g('cpa', c)}", "n")
    out_row("replies", "Replies", lambda c: f"={g('contacts', c)}*{g('reply', c)}", "n1")
    out_row("mtg_email", "Meetings booked from email and LinkedIn", lambda c: f"={g('replies', c)}*{g('pos', c)}*{g('book', c)}", "n1")
    out_row("mtg", "Total meetings booked", lambda c: f"={g('mtg_email', c)}+{g('calls_mtg', c)}", "n1")
    out_row("mtg_held", "Meetings held", lambda c: f"={g('mtg', c)}*{g('held', c)}", "n1")
    out_row("sqos", "SQOs", lambda c: f"={g('mtg_held', c)}*{g('sqo', c)}", "n1")
    out_row("pipe", "Pipeline created ($)", lambda c: f"={g('sqos', c)}*{g('acv', c)}", "$")
    out_row("won", "Expected new ARR from that pipeline ($)", lambda c: f"={g('pipe', c)}*{g('win', c)}", "$")
    r += 1
    F.cell(r, 1, "Team, annualized (12 SDRs)").font = BOLD
    r += 1
    out_row("t_mtg", "Meetings held per year", lambda c: f"={g('mtg_held', c)}*12*{ref['sdrs']}", "n")
    out_row("t_sqo", "SQOs per year", lambda c: f"={g('sqos', c)}*12*{ref['sdrs']}", "n")
    out_row("t_pipe", "Pipeline per year ($)", lambda c: f"={g('pipe', c)}*12*{ref['sdrs']}", "$")
    out_row("t_won", "Expected new ARR per year ($)", lambda c: f"={g('won', c)}*12*{ref['sdrs']}", "$")
    out_row("t_pipe_y1", "Year-1 pipeline after rollout months ($)",
            lambda c: f"=IF(\"{c}\"=\"B\",{g('t_pipe', c)},$B{rr['t_pipe']}*{ref['ramp_months']}/12+{g('t_pipe', c)}*(12-{ref['ramp_months']})/12)", "$")
    out_row("cost", "Outbound cost per year (SDRs + tools + research)",
            lambda c: f"={ref['sdrs']}*{ref['sdr_cost']}+{ref['tools_now']}+IF(\"{c}\"=\"B\",0,{ref['tools_add']}+{g('accts', c)}*12*{ref['sdrs']}*{ref['llm_cost']})", "$")
    out_row("cpm", "Cost per meeting held", lambda c: f"={g('cost', c)}/{g('t_mtg', c)}", "$")
    out_row("cpsqo", "Cost per SQO", lambda c: f"={g('cost', c)}/{g('t_sqo', c)}", "$")
    out_row("ppd", "Pipeline per $1 of outbound cost", lambda c: f"={g('t_pipe', c)}/{g('cost', c)}", "x")
    out_row("d_pipe", "Change in annual pipeline vs current", lambda c: f"={g('t_pipe', c)}/$B{rr['t_pipe']}-1", "%")
    out_row("d_cpsqo", "Change in cost per SQO vs current", lambda c: f"={g('cpsqo', c)}/$B{rr['cpsqo']}-1", "%")
    r += 1
    F.cell(r, 1, "Break-even check").font = BOLD
    r += 1
    out_row("be_reply", "Reply rate needed to match current SQOs at the scenario's other rates",
            lambda c: f"=MAX(0,($B{rr['sqos']}/({g('held', c)}*{g('sqo', c)})-{g('calls_mtg', c)})/({g('contacts', c)}*{g('pos', c)}*{g('book', c)}))", "%")
    funnel_rows = dict(rr)

    C = wb.create_sheet("Capacity")
    C["A1"] = BANNER
    C["A1"].font = NOTE
    C["A3"] = "SDR time per month (hours). 160 working hours; the new motion moves hours from list work to research review and calls."
    C["A3"].font = BOLD
    act = [
        ("List building and data cleanup", 28, 6, "Signals + enrichment waterfall produce the list"),
        ("Manual account and contact research", 40, 20, "AI research brief drafted; SDR verifies 3 facts and the hook"),
        ("Writing emails", 24, 14, "Fewer, signal-specific emails; drafts start from the brief"),
        ("Calling", 30, 68, "Freed hours go to live conversations with Tier A contacts"),
        ("LinkedIn and multi-channel touches", 12, 24, "Connection notes and comments tied to the same signal"),
        ("CRM logging and admin", 18, 8, "Activity capture + auto-logging"),
        ("Coaching, enablement, meetings", 8, 20, "Weekly signal review and message calibration"),
    ]
    write_table(C, 5, ["Activity", "Current hours", "Future hours", "How the change happens"], [])
    for k, a in enumerate(act):
        rrw = 6 + k
        C.cell(rrw, 1, a[0]); C.cell(rrw, 2, a[1]).font = BLUE; C.cell(rrw, 3, a[2]).font = BLUE; C.cell(rrw, 4, a[3])
    C["A13"] = "Total"; C["A13"].font = BOLD
    C["B13"] = "=SUM(B6:B12)"; C["C13"] = "=SUM(C6:C12)"
    C["A14"] = "Selling-time share (calling + LinkedIn)"
    C["B14"] = "=(B9+B10)/B13"; C["C14"] = "=(C9+C10)/C13"
    C["B14"].number_format = C["C14"].number_format = "0%"
    for col, w in zip("ABCD", [40, 15, 15, 70]):
        C.column_dimensions[col].width = w

    P = wb.create_sheet("Pilot")
    P["A1"] = BANNER
    P["A1"].font = NOTE
    P["A3"] = "Holdout pilot sizing: accounts per arm to detect a lift in meeting rate per account (two-sided, two-proportion z-test)"
    P["A3"].font = BOLD
    pins = [("Baseline meetings booked per account worked", 0.035, "%"), ("Target meetings booked per account worked", 0.055, "%"),
            ("Alpha (two-sided)", 0.05, "%"), ("Power", 0.80, "%"), ("Accounts one SDR can work in the pilot window", 320, "n"),
            ("SDRs per arm", 6, "n")]
    for k, (lab, v, fmt) in enumerate(pins):
        P.cell(5 + k, 1, lab); c = P.cell(5 + k, 2, v); c.font = BLUE; c.number_format = FMT[fmt]
    P["A12"] = "z alpha/2"; P["B12"] = "=NORMSINV(1-B7/2)"
    P["A13"] = "z beta"; P["B13"] = "=NORMSINV(B8)"
    P["A14"] = "Pooled rate"; P["B14"] = "=(B5+B6)/2"
    P["A15"] = "Accounts needed per arm"; P["A15"].font = BOLD
    P["B15"] = "=ROUNDUP((B12*SQRT(2*B14*(1-B14))+B13*SQRT(B5*(1-B5)+B6*(1-B6)))^2/(B6-B5)^2,0)"
    P["A16"] = "Accounts available per arm"; P["B16"] = "=B9*B10"
    P["A17"] = "Enough to read the test?"; P["B17"] = '=IF(B16>=B15,"Yes","No: extend the window or pool more SDRs")'
    P["A19"] = "Randomize at the account level, not the contact level, so two SDRs never touch the same buying group in different arms."
    P["A19"].font = NOTE
    P.column_dimensions["A"].width = 60
    P.column_dimensions["B"].width = 18

    T = wb.create_sheet("Territory")
    T["A1"] = BANNER
    T["A1"].font = NOTE
    T["A3"] = "From alphabetical territories to signal-density pods. Each pod = SDRs aligned to AEs on one segment."
    T["A3"].font = BOLD
    pods = [
        ("Pod 1: Mid-market manufacturing", "200-2,000 employees; NetSuite, Sage Intacct, Dynamics", 2400, 0.09, 3, 5),
        ("Pod 2: Healthcare services groups", "Multi-site clinics, home health, dental service orgs", 1600, 0.11, 3, 5),
        ("Pod 3: PE-backed roll-ups", "Platform companies doing add-on acquisitions", 900, 0.18, 3, 5),
        ("Pod 4: Distribution and wholesale", "High invoice volume, thin finance teams", 2100, 0.08, 2, 3),
        ("Pod 5: Tier C nurture + inbound overflow", "Everything else in ICP; automated sequences only", 6500, 0.03, 1, 2),
    ]
    hdr = ["Pod", "Definition", "ICP accounts", "Monthly signal rate (assumed)", "SDRs", "AEs", "Signal accounts per month", "Signal accounts per SDR per month"]
    write_table(T, 5, hdr, [])
    for k, p in enumerate(pods):
        rrw = 6 + k
        T.cell(rrw, 1, p[0]); T.cell(rrw, 2, p[1])
        T.cell(rrw, 3, p[2]).font = BLUE
        c = T.cell(rrw, 4, p[3]); c.font = BLUE; c.number_format = "0%"
        T.cell(rrw, 5, p[4]).font = BLUE; T.cell(rrw, 6, p[5]).font = BLUE
        T.cell(rrw, 7, f"=ROUND(C{rrw}*D{rrw},0)")
        T.cell(rrw, 8, f"=ROUND(G{rrw}/E{rrw},0)")
    T["A11"] = "Total"; T["A11"].font = BOLD
    for col in "CEFG":
        T[f"{col}11"] = f"=SUM({col}6:{col}10)"
    for col, w in zip("ABCDEFGH", [36, 52, 12, 16, 7, 7, 16, 18]):
        T.column_dimensions[col].width = w
    export_csv(out / "territory-plan.csv", hdr,
               [list(p) + [round(p[2] * p[3]), round(p[2] * p[3] / p[4])] for p in pods])

    rng = random.Random(37)
    criteria = [
        ("Invoice volume proxy", 20, "Multi-entity, 3+ locations, or distribution/manufacturing with high vendor count"),
        ("ERP fit", 20, "Runs an ERP Tillwright integrates with natively"),
        ("Finance-team strain", 20, "Open AP specialist or controller roles 45+ days; AP job posts mention manual entry"),
        ("Change trigger", 20, "New CFO/controller in 120 days, acquisition, ERP migration, or audit finding"),
        ("Legacy AP tool up for renewal", 10, "Installed legacy AP tool or bill-pay product with renewal inside 2 quarters"),
        ("Engagement", 10, "Website visits from the domain, webinar attendance, or a reply in the last 90 days"),
    ]
    names = fictional_names(rng, 30, ["Manufacturing", "Health Partners", "Holdings", "Supply", "Distribution", "Dental Group"])
    accts = []
    for i, n in enumerate(names):
        base = rng.choice([1, 2, 3, 4])
        scores = [max(0, min(5, base + rng.choice([-1, 0, 1, 2]))) for _ in criteria]
        accts.append({"name": n, "extras": [pods[i % 4][0].split(": ")[1], rng.choice([180, 350, 600, 1100, 1800])], "scores": scores})
    scoring_sheet(wb, "Tillwright account score (hypothetical accounts)", criteria, accts,
                  [("Tier A", 70), ("Tier B", 52), ("Tier C", 38)], out / "account-scoring.csv", ["Pod", "Employees"])
    out.mkdir(parents=True, exist_ok=True)
    wb.save(out / "model.xlsx")
    return funnel_rows


if __name__ == "__main__":
    build_kestrel()
    build_policyloom()
    build_tillwright()
    print("built")
