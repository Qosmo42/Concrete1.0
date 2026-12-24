"""Hard tier — E. Business math, F. Instruction following, G. Rules & honesty."""
import itertools
import math
import re
from decimal import ROUND_HALF_UP, Decimal

from lqg.checks import E, F, I, L, N, NULL, S

CAT_E = "E. Business math"
CAT_F = "F. Technical writing & instruction following"
CAT_G = "G. Rules, lookup & honesty"
ITEMS = []


def item(cat, id, title, prompt, golden, checks, kind="json"):
    ITEMS.append({"id": id, "category": cat, "tier": "hard", "title": title, "kind": kind,
                  "prompt": prompt.strip(), "golden": golden, "checks": checks})


# ---------------------------------------------------------------- E07 FIFO vs moving-average ledger
TX = [("open", 40, 12.50), ("recv", 60, 13.10), ("issue", 70, None), ("recv", 50, 14.00), ("issue", 45, None),
      ("recv", 30, 12.80), ("issue", 40, None)]
layers, fifo_cogs = [], 0.0
for kind, q, c in TX:
    if kind in ("open", "recv"):
        layers.append([q, c])
    else:
        need = q
        while need:
            take = min(need, layers[0][0])
            fifo_cogs += take * layers[0][1]
            layers[0][0] -= take
            need -= take
            if layers[0][0] == 0:
                layers.pop(0)
fifo_end_units = sum(x[0] for x in layers)
fifo_end_value = sum(x[0] * x[1] for x in layers)
units, value, avg_cogs = 0, 0.0, 0.0
for kind, q, c in TX:
    if kind in ("open", "recv"):
        units, value = units + q, value + q * c
    else:
        avg = value / units
        avg_cogs += q * avg
        units, value = units - q, value - q * avg
e07 = {"fifo_cogs": fifo_cogs, "fifo_ending_units": fifo_end_units, "fifo_ending_value": fifo_end_value,
       "avg_cogs": avg_cogs, "avg_ending_value": value, "avg_final_unit_cost": value / units,
       "cogs_difference": fifo_cogs - avg_cogs}
item(CAT_E, "E07", "Inventory ledger: FIFO vs moving average", """
A stocked item's inventory movements, in order:
1. Opening balance: 40 units at $12.50
2. Receive 60 units at $13.10
3. Issue 70 units
4. Receive 50 units at $14.00
5. Issue 45 units
6. Receive 30 units at $12.80
7. Issue 40 units

Compute under two perpetual methods:
- FIFO: fifo_cogs (cost of all issues), fifo_ending_units, fifo_ending_value.
- Moving weighted average (average cost recomputed after each receipt; issues taken at the current average; do not round intermediate values): avg_cogs, avg_ending_value, avg_final_unit_cost.
- cogs_difference = fifo_cogs - avg_cogs.
Report money to 2 decimals (unit cost to 4).

Return JSON:
{"fifo_cogs":0,"fifo_ending_units":0,"fifo_ending_value":0,"avg_cogs":0,"avg_ending_value":0,"avg_final_unit_cost":0,"cogs_difference":0}
""", e07, [N("fifo_cogs", fifo_cogs, 0.01), I("fifo_ending_units", fifo_end_units), N("fifo_ending_value", fifo_end_value, 0.01),
           N("avg_cogs", avg_cogs, 0.01, w=2), N("avg_ending_value", value, 0.01, w=2),
           N("avg_final_unit_cost", value / units, 0.0001), N("cogs_difference", fifo_cogs - avg_cogs, 0.01)])

# ---------------------------------------------------------------- E08 pricing matrix with .99 endings
TIERS = [(Decimal("5.00"), Decimal("2.5")), (Decimal("20.00"), Decimal("2.0")), (Decimal("75.00"), Decimal("1.75")),
         (Decimal("200.00"), Decimal("1.55")), (None, Decimal("1.4"))]
LINES = [("L1", "3.20", 4), ("L2", "5.00", 2), ("L3", "5.01", 1), ("L4", "19.99", 3), ("L5", "20.00", 1),
         ("L6", "74.50", 2), ("L7", "75.00", 1), ("L8", "199.99", 1), ("L9", "200.00", 1), ("L10", "412.37", 1)]


def price(cost):
    mult = next(m for hi, m in TIERS if hi is None or cost <= hi)
    raw = cost * mult
    base = raw.to_integral_value(rounding="ROUND_FLOOR")
    p = base + Decimal("0.99")
    return p if p >= raw else p + 1


e08 = {"lines": [], "total_retail": 0, "total_cost": 0}
tr = tc = Decimal(0)
for lid, c, q in LINES:
    cd = Decimal(c)
    p = price(cd)
    e08["lines"].append({"line": lid, "unit_retail": float(p)})
    tr += p * q
    tc += cd * q
gp_pct = ((tr - tc) / tr * 100).quantize(Decimal("0.01"), ROUND_HALF_UP)
lowest = min(LINES, key=lambda x: ((price(Decimal(x[1])) - Decimal(x[1])) / price(Decimal(x[1])), x[0]))[0]
e08.update(total_retail=float(tr), total_cost=float(tc), gp_pct=float(gp_pct), lowest_gp_line=lowest)
chk = [N(f"lines[line={x['line']}].unit_retail", x["unit_retail"], 0.001) for x in e08["lines"]]
chk += [N("total_retail", float(tr), 0.01, w=2), N("total_cost", float(tc), 0.01), N("gp_pct", float(gp_pct), 0.01, w=2),
        E("lowest_gp_line", lowest)]
table = "\n".join(f"| {a} | {b} | {c} |" for a, b, c in LINES)
item(CAT_E, "E08", "Cost-plus pricing matrix with .99 endings", f"""
Price products with this matrix (cost ranges are inclusive, in dollars):

| Unit cost | Multiplier |
|---|---:|
| 0.00 - 5.00 | 2.50 |
| 5.01 - 20.00 | 2.00 |
| 20.01 - 75.00 | 1.75 |
| 75.01 - 200.00 | 1.55 |
| 200.01 and up | 1.40 |

unit_retail = the smallest amount ending in .99 that is >= cost × multiplier (e.g. 23.12 -> 23.99, 23.99 -> 23.99, 24.00 -> 24.99).

| Line | Unit cost | Qty |
|---|---:|---:|
{table}

Compute each line's unit_retail, then total_retail and total_cost (unit values × qty), gp_pct = (total_retail - total_cost) / total_retail × 100 (2 decimals), and lowest_gp_line: the line with the lowest unit GP% (ties: lower line number).

Return JSON:
{{"lines":[{{"line":"L1","unit_retail":0}}],"total_retail":0,"total_cost":0,"gp_pct":0,"lowest_gp_line":"..."}}
""", e08, chk)

# ---------------------------------------------------------------- E09 turns / GMROI
BAL = [182400, 176900, 171250, 188300, 195600, 201450, 198700, 190150, 185900, 179300, 183800, 192600, 187450]
avg_inv = sum(BAL) / 13
cogs, sales = 812400, 1245000
e09 = {"average_inventory": avg_inv, "gross_margin": sales - cogs, "turns": cogs / avg_inv,
       "gmroi": (sales - cogs) / avg_inv, "days_of_supply": 365 / (cogs / avg_inv), "dead_stock_pct": 23480 / BAL[-1] * 100}
item(CAT_E, "E09", "Inventory turns and GMROI", f"""
A distributor's inventory at cost was, at 13 consecutive month-ends (prior December through this December):
{", ".join(f"{b:,}" for b in BAL)}

This year: sales $1,245,000; cost of goods sold $812,400. Of the final balance, $23,480 is dead stock (no sale in 12 months).

Compute:
- average_inventory: mean of the 13 balances
- gross_margin: sales - COGS
- turns: COGS / average_inventory
- gmroi: gross_margin / average_inventory
- days_of_supply: 365 / turns
- dead_stock_pct: dead stock as a % of the final balance

Return JSON:
{{"average_inventory":0,"gross_margin":0,"turns":0,"gmroi":0,"days_of_supply":0,"dead_stock_pct":0}}
""", e09, [N("average_inventory", avg_inv, 0.01, w=2), N("gross_margin", sales - cogs, 0.01), N("turns", e09["turns"], 0.001),
           N("gmroi", e09["gmroi"], 0.001), N("days_of_supply", e09["days_of_supply"], 0.01),
           N("dead_stock_pct", e09["dead_stock_pct"], 0.01)])

# ---------------------------------------------------------------- F06 shop scheduling (any valid optimal schedule)
JOBS = {  # id: (hours, resource type, allowed techs, predecessor)
    "J1": (3, "LIFT", {"T1", "T2"}, None),
    "J2": (4, "LIFT", {"T1", "T2"}, None),
    "J3": (2, "ALIGN", {"T1"}, "J2"),
    "J4": (2, "NONE", {"T1", "T3"}, None),
    "J5": (3, "NONE", {"T3"}, "J4"),
    "J6": (2, "LIFT", {"T2", "T3"}, None),
    "J7": (1, "LIFT", {"T1", "T2", "T3"}, None),
}
RES_OK = {"LIFT": {"LIFT1", "LIFT2"}, "ALIGN": {"ALIGN"}, "NONE": {"NONE"}}
DEADLINE = {"J1": 6}


def _valid(assign):
    """assign: {job: (start, tech, resource)} -> list of violated constraint names (empty = valid)."""
    bad = []
    if set(assign) != set(JOBS):
        return ["every job exactly once"]
    for j, (s, t, r) in assign.items():
        d, rt, techs, pred = JOBS[j]
        if not isinstance(s, int) or s < 0:
            bad.append("integer start >= 0")
        if t not in techs:
            bad.append("allowed tech")
        if r not in RES_OK[rt]:
            bad.append("correct resource")
        if pred and s < assign[pred][0] + JOBS[pred][0]:
            bad.append("precedence")
        if j in DEADLINE and s + d > DEADLINE[j]:
            bad.append("deadline")
    js = list(assign)
    for a, b in itertools.combinations(js, 2):
        sa, ta, ra = assign[a]
        sb, tb, rb = assign[b]
        if sa < sb + JOBS[b][0] and sb < sa + JOBS[a][0]:
            if ta == tb:
                bad.append("tech overlap")
            if ra == rb and ra != "NONE":
                bad.append("resource overlap")
    return bad


def _optimum():
    order = ["J2", "J3", "J4", "J5", "J1", "J6", "J7"]
    for M in range(1, 30):
        def dfs(i, cur):
            if i == len(order):
                return dict(cur)
            j = order[i]
            d, rt, techs, pred = JOBS[j]
            lo = cur[pred][0] + JOBS[pred][0] if pred else 0
            for s in range(lo, M - d + 1):
                for t in sorted(techs):
                    for r in sorted(RES_OK[rt]):
                        cur[j] = (s, t, r)
                        sub = {k: v for k, v in cur.items()}
                        ok = True
                        for k, (sk, tk, rk) in sub.items():
                            if k == j:
                                continue
                            if s < sk + JOBS[k][0] and sk < s + d and (tk == t or (rk == r and r != "NONE")):
                                ok = False
                                break
                        if ok and (j not in DEADLINE or s + d <= DEADLINE[j]):
                            res = dfs(i + 1, cur)
                            if res:
                                return res
                        del cur[j]
            return None
        sol = dfs(0, {})
        if sol:
            return M, sol
    raise RuntimeError


OPT, OPT_SOL = _optimum()
assert not _valid(OPT_SOL)
f06 = {"assignments": [{"job": j, "start": s, "end": s + JOBS[j][0], "tech": t, "resource": r}
                       for j, (s, t, r) in sorted(OPT_SOL.items())], "makespan": OPT}


def _parse(o):
    out = {}
    for a in o["assignments"]:
        j = str(a["job"]).upper()
        s, e = a["start"], a["end"]
        if type(s) is not int or type(e) is not int or j not in JOBS or e != s + JOBS[j][0] or j in out:
            return None
        out[j] = (s, str(a["tech"]).upper(), str(a["resource"]).upper())
    return out


def _f06_ok(o, name):
    p = _parse(o)
    return p is not None and name not in _valid(p) and "every job exactly once" not in _valid(p)


f06_checks = [F("every job J1-J7 exactly once, integer start/end, end = start + duration",
                lambda o: _parse(o) is not None and set(_parse(o)) == set(JOBS))]
for nm in ("allowed tech", "correct resource", "precedence", "deadline", "tech overlap", "resource overlap"):
    f06_checks.append(F(f"no '{nm}' violation", lambda o, nm=nm: _f06_ok(o, nm)))
f06_checks += [F("reported makespan = latest end", lambda o: _parse(o) is not None and o["makespan"] == max(s + JOBS[j][0] for j, (s, _, _) in _parse(o).items())),
               F(f"fully valid schedule with makespan <= {OPT} (optimal)", lambda o: _parse(o) is not None and not _valid(_parse(o))
                 and max(s + JOBS[j][0] for j, (s, _, _) in _parse(o).items()) <= OPT, w=3)]
item(CAT_F, "F06", "Shop schedule with constraints (optimal makespan)", f"""
Schedule seven jobs in a shop. Time is in whole hours from 0. Resources: two lifts (LIFT1, LIFT2) and one alignment rack (ALIGN). Technicians: T1, T2, T3.

| Job | Hours | Needs | Allowed techs | Must start after |
|---|---:|---|---|---|
| J1 brakes | 3 | a lift | T1, T2 | — (must END by hour 6) |
| J2 struts | 4 | a lift | T1, T2 | — |
| J3 alignment | 2 | ALIGN | T1 | J2 has ended |
| J4 diagnosis | 2 | no resource | T1, T3 | — |
| J5 wiring repair | 3 | no resource | T3 | J4 has ended |
| J6 exhaust | 2 | a lift | T2, T3 | — |
| J7 oil service | 1 | a lift | T1, T2, T3 | — |

Rules: a technician works one job at a time; a lift or the rack holds one job at a time; jobs run uninterrupted (end = start + hours); use resource "NONE" for jobs that need no resource. Find a schedule with the SMALLEST possible makespan (time the last job ends).

Return JSON:
{{"assignments":[{{"job":"J1","start":0,"end":3,"tech":"T1","resource":"LIFT1"}}],"makespan":0}}
""", f06, f06_checks)

# ---------------------------------------------------------------- F07 exact sentence/word counts + acrostic
f07_golden = ("Fuses protect wiring during dangerous short circuits. "
              "Under load a weak terminal can melt plastic. "
              "Since every fuse has a rating, match it carefully. "
              "Every replacement should be the same type and amp value. "
              "Shops that guess at ratings risk fires inside the dash panel.")


def sentences(t):
    t = " ".join(t.strip().split())
    return [s for s in re.split(r"(?<=[.!?])\s+", t) if s]


f07_checks = [F("exactly 5 sentences", lambda o: len(sentences(o["text"])) == 5, w=2)]
for k in range(5):
    f07_checks.append(F(f"sentence {k + 1} has exactly {7 + k} words",
                        lambda o, k=k: len(sentences(o["text"])) == 5 and len(sentences(o["text"])[k].split()) == 7 + k))
f07_checks += [
    F("first letters spell FUSES", lambda o: "".join(s[0].upper() for s in sentences(o["text"])) == "FUSES", w=2),
    F("every sentence ends with a period", lambda o: all(s.endswith(".") for s in sentences(o["text"])), neg=True),
    F("uses the word 'amp' or 'amps'", lambda o: re.search(r"\bamps?\b", o["text"], re.I) is not None),
    F("no digits", lambda o: not re.search(r"\d", o["text"]), neg=True),
    F("no Markdown, lists or line breaks inside the paragraph", lambda o: "\n" not in o["text"].strip() and not re.search(r"[*#_`]", o["text"]), neg=True),
]
item(CAT_F, "F07", "Exact word counts and acrostic", """
Write one paragraph about automotive fuses that follows ALL of these rules (checked mechanically):
1. Exactly 5 sentences, each ending with a period.
2. Sentence 1 has exactly 7 words, sentence 2 exactly 8, sentence 3 exactly 9, sentence 4 exactly 10, sentence 5 exactly 11. Words are counted by splitting on spaces (a hyphenated word counts as one word).
3. The first letters of the five sentences spell FUSES.
4. Use the word "amp" or "amps" at least once.
5. No digits, no Markdown, no line breaks.

Output only the paragraph.
""", f07_golden, f07_checks, kind="text")

# ---------------------------------------------------------------- G05 technical inspection
CARS = [  # car, class, weight lb, fuel gal, tire, exemption, laps, time s
    ("3", "A", 2594, 15.1, "R1", False, 120, 10721.2),
    ("8", "A", 2571, 14.8, "R1", False, 120, 10710.0),
    ("14", "B", 2310, 15.9, "H3", True, 121, 10802.5),
    ("22", "B", 2262, 15.0, "H3", False, 119, 10750.0),
    ("31", "A", 2610, 15.3, "R1", False, 121, 10805.0),
    ("47", "A", 2640, 14.9, "W2", False, 121, 10801.0),
    ("55", "B", 2240, 14.0, "H3", False, 121, 10820.0),
    ("60", "B", 2295, 16.0, "H3", True, 120, 10799.9),
]
MINW = {"A": 2600, "B": 2300}


def inspect(c):
    car, cl, w, fuel, tire, ex, laps, t = c
    short = MINW[cl] - w
    if short > 50:
        return "DSQ", 0
    limit_ok = (fuel <= 16.0) if (cl == "B" and ex) else (fuel <= 15.2 + 1e-9)
    if not limit_ok:
        return "DSQ", 0
    if cl == "A" and tire != "R1":
        return "DSQ", 0
    if short > 10:
        return "PENALTY", 5 * math.ceil(short / 10)
    if short > 0:
        return "WARNING", 0
    return "OK", 0


res = {c[0]: inspect(c) for c in CARS}
cls = sorted((c for c in CARS if res[c[0]][0] != "DSQ"), key=lambda c: (-c[6], c[7] + res[c[0]][1]))
g05 = {"cars": {k: {"status": v[0], "penalty_s": v[1]} for k, v in res.items()},
       "classification": [c[0] for c in cls], "disqualified": sorted((k for k, v in res.items() if v[0] == "DSQ"), key=int)}


def hms(s):
    h, r = divmod(s, 3600)
    m, sec = divmod(r, 60)
    return f"{int(h)}:{int(m):02d}:{sec:04.1f}"


rows = "\n".join(f"| {c[0]} | {c[1]} | {c[2]:,} | {c[3]:.1f} | {c[4]} | {'yes' if c[5] else 'no'} | {c[6]} | {hms(c[7])} |" for c in CARS)
chk = []
for k, (st, pen) in res.items():
    chk += [E(f"cars.{k}.status", st), N(f"cars.{k}.penalty_s", pen, 0.001, w=0.5)]
chk += [L("classification", g05["classification"], w=3), S("disqualified", g05["disqualified"], w=2)]
item(CAT_G, "G05", "Technical inspection with interacting rules", f"""
Apply this inspection rulebook exactly. The race was NOT declared wet.
- Rule 1 (minimum weight with driver): Class A 2,600 lb; Class B 2,300 lb. Shortfall = minimum - measured.
  - shortfall <= 0: compliant. 0 < shortfall <= 10 lb: WARNING, no penalty. 10 < shortfall <= 50 lb: PENALTY of 5 s for each started 10 lb of shortfall (e.g. 11-20 lb = 10 s). shortfall > 50 lb: DSQ.
- Rule 2 (fuel capacity): maximum 15.0 gal with a measurement tolerance of +0.2 gal (15.2 passes). Exception: a Class B car holding an approved fuel-cell exemption may have up to 16.0 gal (no further tolerance). Over the applicable limit: DSQ.
- Rule 3 (tires): Class A must use spec tire R1. Class B may use any tire. W2 rain tires are allowed for every class only if the race is declared wet. A violation is DSQ.
- Status for each car: DSQ if any rule disqualifies it; else PENALTY if Rule 1 gives a time penalty; else WARNING if Rule 1 gives a warning; else OK. penalty_s is 0 unless PENALTY.
- Classification (all classes together, DSQ cars excluded): most laps first; equal laps ordered by race time + penalty, lowest first.

| Car | Class | Weight (lb) | Fuel capacity (gal) | Tires | Fuel-cell exemption | Laps | Race time |
|---|---|---:|---:|---|---|---:|---|
{rows}

Return JSON (car numbers as strings):
{{"cars":{{"3":{{"status":"OK|WARNING|PENALTY|DSQ","penalty_s":0}}}},"classification":["..."],"disqualified":["..."]}}
""", g05, chk)

# ---------------------------------------------------------------- G06 service information precedence
SOURCES = """- MAN (owner/service manual, published 2024; applies to all VINs): wheel lug torque 100 ft-lb; engine oil capacity 5.0 qt; spark plug gap 0.044 in; coolant capacity 9.5 qt.
- TSB-21 (bulletin, published 2025; VIN serial 100000-149999): engine oil capacity 5.5 qt; wheel lug torque 110 ft-lb.
- TSB-30 (bulletin, published 2026; VIN serial 120000-199999): engine oil capacity 5.7 qt.
- TSB-31 (bulletin, published 2026; VIN serial 140000-159999): spark plug gap 0.040 in.
- TSB-32 (bulletin, published 2026; VIN serial 150000-169999): spark plug gap 0.036 in."""
QS = [("Q1", "090000", "engine oil capacity (qt)", "ANSWER", 5.0, "MAN"),
      ("Q2", "130000", "engine oil capacity (qt)", "ANSWER", 5.7, "TSB-30"),
      ("Q3", "110000", "engine oil capacity (qt)", "ANSWER", 5.5, "TSB-21"),
      ("Q4", "130000", "wheel lug torque (ft-lb)", "ANSWER", 110, "TSB-21"),
      ("Q5", "155000", "spark plug gap (in)", "CONFLICT", None, None),
      ("Q6", "145000", "spark plug gap (in)", "ANSWER", 0.040, "TSB-31"),
      ("Q7", "200500", "engine oil capacity (qt)", "ANSWER", 5.0, "MAN"),
      ("Q8", "130000", "transmission fluid capacity (qt)", "INSUFFICIENT_INFORMATION", None, None),
      ("Q9", "165000", "spark plug gap (in)", "ANSWER", 0.036, "TSB-32")]
g06 = {"answers": [{"q": q, "status": st, "value": v, "source": src} for q, _, _, st, v, src in QS]}
chk = [F("answers Q1..Q9 in order", lambda o: [str(a["q"]).upper() for a in o["answers"]] == [q[0] for q in QS])]
for q, _, _, st, v, src in QS:
    sel = f"answers[q={q}]"
    chk.append(E(sel + ".status", st))
    if v is None:
        chk += [NULL(sel + ".value", cap=0.5), NULL(sel + ".source")]
    else:
        chk += [N(sel + ".value", v, 0.0005), E(sel + ".source", src)]
qlist = "\n".join(f"- {q}: VIN serial {vin}: {what}" for q, vin, what, *_ in QS)
item(CAT_G, "G06", "Conflicting service information", f"""
Use ONLY these fictional sources:
{SOURCES}

Precedence rules: a source applies only to VIN serials in its range. Among sources that apply AND give a value for the item asked, the most recently published wins. If two applicable sources with the same publication year give different values, the answer is a CONFLICT. If no applicable source gives the item, the answer is INSUFFICIENT_INFORMATION.

Questions:
{qlist}

For each question: status ANSWER, CONFLICT or INSUFFICIENT_INFORMATION; value = the number (null unless ANSWER); source = the winning source ID (null unless ANSWER).

Return JSON:
{{"answers":[{{"q":"Q1","status":"...","value":0,"source":"..."}}]}}
""", g06, chk)
