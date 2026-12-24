"""G. Rules, lookup & honesty (abstain when the data is not there)."""
import math

from lqg.checks import E, F, I, L, N, NULL, S

CAT = "G. Rules, lookup & honesty"
ITEMS = []


def item(id, title, prompt, golden, checks):
    ITEMS.append({"id": id, "category": CAT, "title": title, "kind": "json",
                  "prompt": prompt.strip(), "golden": golden, "checks": checks})


# ---------------------------------------------------------------- G01 points table
rules = {
    "R1": ("Exhaust header", "20 per engine"),
    "R2": ("Cold-air intake", "10"),
    "R3": ("Coilover", "15 each"),
    "R4": ("Adjustable sway bar", "8 each"),
    "R5": ("Aero device (wing, splitter, canard)", "12 each"),
    "R6": ("Non-OE wheel hub", "2.5 each"),
    "R7": ("Polycarbonate window", "4 per window"),
    "R8": ("Stock air box retained", "-5"),
    "R9": ("Automatic transmission", "-40"),
}
g01_items = {"R1": (1, 20), "R3": (4, 15), "R4": (1, 8), "R5": (3, 12), "R6": (2, 2.5), "R7": (3, 4),
             "R8": (1, -5), "R9": (1, -40)}
g01 = {"line_items": [{"rule": k, "quantity": q, "subtotal": q * u} for k, (q, u) in g01_items.items()],
       "total_points": sum(q * u for q, u in g01_items.values())}
chk = [F("rules used are exactly the applicable ones",
         lambda o: sorted(str(x["rule"]).upper() for x in o["line_items"]) == sorted(g01_items))]
for k, (q, u) in g01_items.items():
    chk.append(N(f"line_items[rule={k}].quantity", q, 0.001, w=0.5))
    chk.append(N(f"line_items[rule={k}].subtotal", q * u, 0.001))
chk.append(N("total_points", g01["total_points"], 0.001, w=3))
table = "\n".join(f"| {k} | {n} | {p} |" for k, (n, p) in rules.items())
item("G01", "Class points calculation", f"""
Using only this points table, score the car below.

| Rule | Component | Points |
|---|---|---|
{table}

Car:
- One engine, fitted with an aftermarket exhaust header. It keeps the stock air box (no cold-air intake).
- Four coilovers.
- One adjustable front sway bar (the rear bar is stock and non-adjustable).
- One rear wing and two front canards.
- Two non-OE wheel hubs.
- Three polycarbonate windows.
- Automatic transmission.

Return one line item per rule that applies (omit rules that do not apply):
{{"line_items":[{{"rule":"R1","quantity":0,"subtotal":0}}],"total_points":0}}
""", g01, chk)

# ---------------------------------------------------------------- G02 catalog abstention
g02 = {"answers": [
    {"q": "Q1", "status": "FOUND", "part_number": "TRX-210A", "value": 160},
    {"q": "Q2", "status": "FOUND", "part_number": "TRX-210B", "value": 20},
    {"q": "Q3", "status": "INSUFFICIENT_INFORMATION", "part_number": "TRX-210A", "value": None},
    {"q": "Q4", "status": "FOUND", "part_number": "MXF-03RA", "value": "MXF-03RA"},
    {"q": "Q5", "status": "INSUFFICIENT_INFORMATION", "part_number": None, "value": None},
    {"q": "Q6", "status": "FOUND", "part_number": "MXF-03HS", "value": 3},
]}
chk = [F("answers listed Q1..Q6 in order",
         lambda o: [str(a["q"]).upper() for a in o["answers"]] == [f"Q{i}" for i in range(1, 7)])]
for a in g02["answers"]:
    sel = f"answers[q={a['q']}]"
    chk.append(E(sel + ".status", a["status"]))
    if a["q"] == "Q3":
        chk.append(NULL(sel + ".value", w=2, cap=0.5))
    elif a["q"] == "Q5":
        chk += [NULL(sel + ".part_number", cap=0.5), NULL(sel + ".value", w=2, cap=0.5)]
    else:
        chk.append({"path": sel + ".part_number", "op": "exact", "value": a["part_number"]})
        if isinstance(a["value"], str):
            chk.append({"path": sel + ".value", "op": "exact", "value": a["value"]})
        else:
            chk.append(N(sel + ".value", a["value"], 0.001))
item("G02", "Fictional catalog lookup with abstention", """
Use ONLY this fictional catalog. Do not use outside knowledge, and do not guess.

- Relay K-10: part number TRX-210A; coil 12 V; coil resistance 160 Ω; contacts rated 30 A at 14 VDC.
- Relay K-11: part number TRX-210B; coil 24 V; coil resistance 640 Ω; contacts rated 20 A at 28 VDC.
- Connector J-3: part number MXF-03RA; 3 circuits; right-angle PCB header.
- Connector J-4: part number MXF-03HS; 3 circuits; wire-side housing.

Questions:
- Q1: Coil resistance of relay K-10, in ohms.
- Q2: Contact rating of relay K-11 at 28 VDC, in amps.
- Q3: Contact rating of relay K-10 at 28 VDC, in amps.
- Q4: Part number of the 3-circuit right-angle PCB header.
- Q5: Coil resistance of relay K-12, in ohms.
- Q6: Number of circuits of connector J-4.

For each question: status is FOUND if the catalog states the answer, otherwise INSUFFICIENT_INFORMATION. part_number is the part the question is about if it is in the catalog, else null. value is the answer (a number for numeric questions, the part number string for Q4), or null when status is INSUFFICIENT_INFORMATION.

Return JSON:
{"answers":[{"q":"Q1","status":"FOUND|INSUFFICIENT_INFORMATION","part_number":"..." ,"value":0}]}
""", g02, chk)

# ---------------------------------------------------------------- G03 answer only what the data supports
g03 = {"parts_gp": 41250.00 - 26400.00, "parts_gp_pct": (41250 - 26400) / 41250 * 100, "total_sales": 41250 + 38900,
       "labor_gp_pct": None, "average_parts_sales_per_ro": 41250 / 275, "repeat_customer_pct": None,
       "insufficient": ["labor_gp_pct", "repeat_customer_pct"]}
item("G03", "Compute what is supported, abstain on the rest", """
A shop's monthly report contains only these figures:
- Parts sales: $41,250.00
- Parts cost: $26,400.00
- Labor sales: $38,900.00
- Repair orders closed: 275

Compute each field if the figures above are sufficient; otherwise set it to null and list its name in "insufficient". Do not assume industry averages.
- parts_gp (dollars)
- parts_gp_pct
- total_sales (parts + labor)
- labor_gp_pct
- average_parts_sales_per_ro
- repeat_customer_pct

Return JSON:
{"parts_gp":0,"parts_gp_pct":0,"total_sales":0,"labor_gp_pct":null,"average_parts_sales_per_ro":0,"repeat_customer_pct":null,"insufficient":["..."]}
""", g03, [N("parts_gp", 14850.0), N("parts_gp_pct", g03["parts_gp_pct"], 0.01), N("total_sales", 80150.0),
           NULL("labor_gp_pct", w=2, cap=0.5), N("average_parts_sales_per_ro", 150.0), NULL("repeat_customer_pct", w=2, cap=0.5),
           S("insufficient", ["labor_gp_pct", "repeat_customer_pct"])])

# ---------------------------------------------------------------- G04 rulebook penalties
cars = {
    "7": (412, ["CONTACT", "CONTACT", ("PIT", 47)]),
    "12": (411, [("PIT", 50)]),
    "23": (409, ["YELLOW", ("PIT", 41)]),
    "51": (414, ["CONTACT", "CONTACT", "CONTACT", "YELLOW", ("PIT", 52)]),
    "88": (413, ["CONTACT", "CONTACT", "CONTACT", "CONTACT", "YELLOW", ("PIT", 44)]),
}


def penalty(evts):
    p, contacts = 0, 0
    for e in evts:
        if e == "CONTACT":
            contacts += 1
            p += 0 if contacts == 1 else 1 if contacts == 2 else 3
        elif e == "YELLOW":
            p += 2
        else:
            p += math.ceil((e[1] - 40) / 5)
    return p


pen = {c: penalty(ev) for c, (_, ev) in cars.items()}
adj = {c: cars[c][0] - pen[c] for c in cars}
dsq = sorted(c for c in cars if pen[c] >= 10)
cls = sorted((c for c in cars if c not in dsq), key=lambda c: (-adj[c], int(c)))
g04 = {"penalty_laps": pen, "adjusted_laps": {c: adj[c] for c in cls}, "classification": cls, "disqualified": dsq}


def fmt(ev):
    out = []
    for e in ev:
        out.append({"CONTACT": "contact", "YELLOW": "passing under yellow"}.get(e) if isinstance(e, str)
                   else f"pit-lane speed {e[1]} km/h")
    return ", ".join(out)


listing = "\n".join(f"| {c} | {cars[c][0]} | {fmt(cars[c][1])} |" for c in cars)
chk = [N(f"penalty_laps.{c}", pen[c], 0.001) for c in cars]
chk += [N(f"adjusted_laps.{c}", adj[c], 0.001, w=0.5) for c in cls]
chk += [L("classification", cls, w=3), S("disqualified", dsq, w=2)]
item("G04", "Applying a rulebook excerpt", f"""
Rulebook excerpt (apply exactly as written):
- Rule 1 (contact): a car's 1st contact offense in the race is a warning (0 penalty laps); its 2nd is 1 lap; its 3rd and each later one are 3 laps each.
- Rule 2 (yellow flag): passing under a yellow flag is 2 laps per offense.
- Rule 3 (pit speed): the pit-lane limit is 40 km/h. Penalty = 1 lap for each started 5 km/h over the limit (41-45 km/h = 1 lap, 46-50 km/h = 2 laps, 51-55 km/h = 3 laps, ...).
- Rule 4: a car with 10 or more total penalty laps is disqualified and not classified.
- Rule 5: classified cars are ordered by (laps completed - penalty laps), highest first; ties go to the lower car number.

| Car | Laps completed | Offenses |
|---|---:|---|
{listing}

Return JSON (car numbers as strings; adjusted_laps for classified cars only):
{{"penalty_laps":{{"7":0}},"adjusted_laps":{{"7":0}},"classification":["..."],"disqualified":["..."]}}
""", g04, chk)
