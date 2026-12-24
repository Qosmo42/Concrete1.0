"""Ultra tier — E. Business math, F. Instruction following, G. Rules & honesty. All-or-nothing scoring."""
import itertools
import re
from decimal import ROUND_HALF_UP, Decimal

from lqg.checks import E, F, I, L, N

CAT_E = "E. Business math"
CAT_F = "F. Technical writing & instruction following"
CAT_G = "G. Rules, lookup & honesty"
ITEMS = []


def item(cat, id, title, prompt, golden, checks, kind="json"):
    ITEMS.append({"id": id, "category": cat, "tier": "ultra", "title": title, "kind": kind,
                  "prompt": prompt.strip(), "golden": golden, "checks": checks})


# ---------------------------------------------------------------- E10 loan with events, to the cent
CENT = Decimal("0.01")


def cents(x):
    return x.quantize(CENT, ROUND_HALF_UP)


def level_payment(bal, annual, n):
    r = annual / 12
    return cents(bal * r / (1 - (1 + r) ** -n))


def loan():
    bal, rate = Decimal("48750.00"), Decimal("0.0725")
    pay = pay1 = level_payment(bal, rate, 36)
    pay2 = total_int = Decimal(0)
    for m in range(1, 17):
        interest = cents(bal * rate / 12)
        total_int += interest
        if m == 13:  # missed: interest and fee are added to the balance
            bal += interest + Decimal("35.00")
            continue
        bal -= pay - interest
        if m == 7:
            bal -= Decimal("2500.00")
        if m == 10:
            rate = Decimal("0.0640")
            pay = pay2 = level_payment(bal, rate, 26)
    return pay1, pay2, bal, total_int


p1, p2, bal16, int16 = loan()
e10 = {"first_payment": float(p1), "second_payment": float(p2), "balance_after_month_16": float(bal16),
       "total_interest_16_months": float(int16)}
item(CAT_E, "E10", "Loan schedule with a rate change and a missed payment", """
A business borrows $48,750.00 at 7.25 % per year, repaid in 36 equal monthly payments.

Rules:
- Each month's interest = balance at the start of the month × annual rate / 12, rounded to the nearest cent (half up).
- The level payment for a balance B, monthly rate r = annual rate / 12 (unrounded) and n payments is B × r / (1 − (1 + r)^−n), rounded to the nearest cent (half up).
- Each payment covers that month's interest first; the rest reduces the balance.

Events:
1. In month 7 the business makes its normal payment and then pays an extra $2,500.00 of principal. The level payment does not change.
2. Right after the month 10 payment, the annual rate changes to 6.40 %. A new level payment is computed from the balance at that moment with n = 26, and it applies from month 11 on.
3. In month 13 no payment is made. That month's interest and a $35.00 late fee are both added to the balance. The level payment does not change.
4. Payments resume normally in month 14.

Find, exact to the cent:
- first_payment and second_payment: the two level payments
- balance_after_month_16: the balance right after the month 16 payment
- total_interest_16_months: the sum of the monthly interest amounts for months 1-16 (including month 13's, excluding the late fee)

Return JSON:
{"first_payment":0,"second_payment":0,"balance_after_month_16":0,"total_interest_16_months":0}
""", e10, [N(k, x, 0.004) for k, x in e10.items()])

# ---------------------------------------------------------------- E11 best order under constraints
# name, units per carton, max cartons, unit cost, break qty, break cost, price, litres per unit
PRODUCTS = [("P1", 12, 8, "7.40", 60, "6.65", "11.90", "2.5"), ("P2", 10, 7, "11.20", 40, "10.10", "17.40", "4.0"),
            ("P3", 24, 5, "3.95", 72, "3.40", "6.35", "1.2"), ("P4", 6, 9, "18.50", 30, "16.90", "27.25", "6.5"),
            ("P5", 8, 8, "14.10", 48, "12.60", "20.95", "3.8")]


def order_result(q):
    """(profit, goods cost) in cents for a quantity tuple, or None if it breaks a rule."""
    cost = rev = vol = 0
    for x, (_, _, _, c, bq, bc, pr, v) in zip(q, PRODUCTS):
        cost += x * round(float(bc if x >= bq else c) * 100)
        rev += x * round(float(pr) * 100)
        vol += x * round(float(v) * 10)
    if cost > 150000 or vol > 4500 or sum(x > 0 for x in q) < 3 or (q[3] and q[2] < 48) or (q[0] and q[4] and q[0] + q[4] > 84):
        return None
    return rev - cost - (0 if cost >= 140000 else 4500), cost


def best_orders():
    """Every feasible order, best profit first (used by the self-test to prove the optimum is unique)."""
    grid = itertools.product(*[range(0, p[1] * p[2] + 1, p[1]) for p in PRODUCTS])
    return sorted(((r[0], q) for q in grid if (r := order_result(q))), reverse=True)


E11_BEST = (0, 10, 120, 0, 64)
_profit, _cost = order_result(E11_BEST)
e11 = {"units": dict(zip([p[0] for p in PRODUCTS], E11_BEST)), "goods_cost": _cost / 100, "profit": _profit / 100}
_rows = "\n".join(f"| {n} | {c} | {m} | {uc} | {bq}+ units: {bc} | {pr} | {v} |" for n, c, m, uc, bq, bc, pr, v in PRODUCTS)
item(CAT_E, "E11", "Most profitable order under constraints", f"""
Choose how many units of each product to order so that profit is as large as possible. Everything ordered will be sold.

| Product | Units per carton | Max cartons | Unit cost ($) | Volume price ($/unit) | Sell price ($) | Volume (litres/unit) |
|---|---:|---:|---:|---|---:|---:|
{_rows}

Rules:
- Order whole cartons only (0 is allowed), up to the maximum shown.
- If the units of a product reach its volume-price quantity, the volume price applies to ALL units of that product.
- Total goods cost must not exceed $1,500.00.
- Total volume must not exceed 450 litres.
- At least 3 different products must be ordered.
- P4 may be ordered only if at least 48 units of P3 are ordered.
- If both P1 and P5 are ordered, their units together must not exceed 84.
- Shipping is $45.00, or free if goods cost is $1,400.00 or more.

Profit = sales − goods cost − shipping. Exactly one order gives the maximum profit.

Return JSON (units, not cartons):
{{"units":{{"P1":0,"P2":0,"P3":0,"P4":0,"P5":0}},"goods_cost":0,"profit":0}}
""", e11, [I(f"units.{k}", x) for k, x in e11["units"].items()] + [N("goods_cost", e11["goods_cost"], 0.004), N("profit", e11["profit"], 0.004)])

# ---------------------------------------------------------------- F08 character-exact acrostic
F08_WORD, F08_LEN, F08_WORDS = "BRAKE", 40, 7
f08_golden = ("Begin by lifting the old caliper gently.\n"
              "Replace any warped or cracked rotor now.\n"
              "Add only fluid from one unopened bottle.\n"
              "Keep dirt off all inner lining material.\n"
              "End with a careful drive before billing.")


def f08_lines(o):
    return o["text"].strip().split("\n")


def f08_words(o):
    return [re.findall(r"[A-Za-z]+", x) for x in f08_lines(o)]


f08_checks = [
    F("exactly 5 lines", lambda o: len(f08_lines(o)) == 5),
    F("first letters spell BRAKE", lambda o: "".join(x[:1] for x in f08_lines(o)) == F08_WORD),
    F("every line is exactly 40 characters", lambda o: all(len(x) == F08_LEN for x in f08_lines(o))),
    F("every line has exactly 7 words", lambda o: all(len(w) == F08_WORDS for w in f08_words(o))),
    F("only letters, single spaces and a final period", lambda o: all(re.fullmatch(r"[A-Za-z]+(?: [A-Za-z]+)*\.", x) for x in f08_lines(o))),
    F("the letter s never appears", lambda o: "s" not in o["text"].lower()),
    F("no word is used twice", lambda o: len({w.lower() for x in f08_words(o) for w in x}) == sum(map(len, f08_words(o)))),
    F("contains caliper, rotor and fluid", lambda o: {"caliper", "rotor", "fluid"} <= {w.lower() for x in f08_words(o) for w in x}),
]
item(CAT_F, "F08", "Character-exact acrostic instructions", """
Write brake-job advice as exactly 5 lines of plain text. Output only those 5 lines: no title, blank lines, Markdown or commentary.

Every rule must hold:
1. The first letters of the lines, in order, spell BRAKE (capitals).
2. Every line is exactly 40 characters long, counting letters, spaces and the final period.
3. Every line has exactly 7 words, separated by single spaces, and ends with a period. Use no other punctuation, digits, hyphens or apostrophes.
4. The letter "s" (upper or lower case) appears nowhere.
5. No word appears more than once in the whole text (ignoring case).
6. The words "caliper", "rotor" and "fluid" each appear, spelled exactly like that.
7. Each line reads as a sensible English sentence about brake work.
""", f08_golden, f08_checks, kind="text")

# ---------------------------------------------------------------- F09 resource-constrained schedule
CAP = {"workers": 4, "crane": 1, "bench": 2}
F09_OPT = 28
_T = [(5, (2, 1, 0), ()), (4, (2, 0, 0), (0,)), (3, (2, 1, 0), (0, 1)), (6, (3, 1, 1), (2,)), (2, (3, 0, 1), ()),
      (2, (3, 0, 1), (0, 4)), (4, (2, 0, 1), (4,)), (5, (2, 0, 1), (5,)), (2, (1, 1, 1), ()), (5, (2, 1, 1), (5, 6)),
      (5, (1, 0, 0), (3, 9))]
TASKS = {f"T{k + 1}": (d, r, tuple(f"T{p + 1}" for p in ps)) for k, (d, r, ps) in enumerate(_T)}
F09_START = {"T5": 0, "T1": 2, "T6": 7, "T2": 9, "T7": 2, "T9": 0, "T10": 9, "T3": 14, "T4": 17, "T8": 23, "T11": 23}


def f09_makespan(starts):
    """Finish time of a valid schedule, or None if any rule is broken."""
    if set(starts) != set(TASKS) or any(isinstance(s, bool) or not isinstance(s, int) or s < 0 for s in starts.values()):
        return None
    if any(starts[t] < starts[p] + TASKS[p][0] for t, (_, _, ps) in TASKS.items() for p in ps):
        return None
    end = max(starts[t] + TASKS[t][0] for t in TASKS)
    for h in range(end):
        on = [TASKS[t][1] for t in TASKS if starts[t] <= h < starts[t] + TASKS[t][0]]
        if any(sum(r[k] for r in on) > c for k, c in enumerate(CAP.values())):
            return None
    return end


def _f09_end(o):
    try:
        rows = o["tasks"]
        return f09_makespan({str(x["task"]).upper(): x["start"] for x in rows}) if len(rows) == len(TASKS) else None
    except (KeyError, TypeError):
        return None


f09 = {"tasks": [{"task": t, "start": F09_START[t]} for t in TASKS], "makespan": F09_OPT}
_rows = "\n".join(f"| {t} | {d} | {r[0]} | {'yes' if r[1] else 'no'} | {'yes' if r[2] else 'no'} | {', '.join(ps) or '-'} |"
                  for t, (d, r, ps) in TASKS.items())
item(CAT_F, "F09", "Shortest project schedule with shared resources", f"""
Schedule 11 tasks to finish the project in the fewest possible hours.

| Task | Hours | Workers | Needs crane | Needs a test bench | Must wait for |
|---|---:|---:|---|---|---|
{_rows}

Rules:
- There are 4 workers, 1 crane and 2 test benches. A task holds everything it needs for its whole duration.
- At no moment may the running tasks together need more than is available.
- A task may start only when every task it must wait for has finished. Something released at hour h can be reused at hour h.
- Tasks run without interruption and start at whole hours, beginning at hour 0.

Find a schedule with the smallest possible finish time. Any schedule that reaches the true minimum is accepted.

Return JSON with all 11 tasks:
{{"tasks":[{{"task":"T1","start":0}}],"makespan":0}}
""", f09, [F("schedule is valid and has the minimum finish time", lambda o: _f09_end(o) == F09_OPT, w=3),
           F("reported makespan is right", lambda o: _f09_end(o) is not None and o.get("makespan") == _f09_end(o))])

# ---------------------------------------------------------------- G07 championship standings
DRIVERS = ["Ames", "Boyd", "Cruz", "Diaz", "Egan", "Frey", "Gale", "Hart", "Ibsen", "Jung"]
TEAMS = {"Apex": ["Ames", "Frey"], "Bolt": ["Boyd", "Gale"], "Crest": ["Cruz", "Jung"], "Dart": ["Diaz", "Hart"], "Echo": ["Egan", "Ibsen"]}
POINTS = [15, 12, 10, 8, 6, 5, 4, 3, 2, 1]
SHORT, DOUBLE, DROPS = (4, 9), 12, 3  # rounds with half points, the round with double points, rounds dropped
SEASON = [  # finishing order on the road, retired, disqualified, pole, fastest lap, {driver: places lost}
    ("Hart Ibsen Ames Egan Gale Cruz Diaz Jung Frey Boyd", "", "", "Cruz", "Hart", {"Diaz": 3, "Gale": 1}),
    ("Boyd Ames Gale Frey Diaz Ibsen Egan Cruz", "Hart Jung", "Ames", "Ames", "Ames", {"Boyd": 3, "Gale": 3}),
    ("Ames Ibsen Diaz Egan Hart Frey Boyd Gale", "Jung Cruz", "", "Hart", "Gale", {"Egan": 1}),
    ("Boyd Ames Frey Diaz Jung Ibsen Cruz Gale Hart", "Egan", "", "Cruz", "Frey", {"Hart": 2}),
    ("Cruz Hart Ames Gale Boyd Diaz Egan Frey Ibsen Jung", "", "Gale", "Ames", "Ames", {"Egan": 2, "Diaz": 2}),
    ("Ibsen Ames Jung Cruz Diaz Gale Boyd Frey Egan", "Hart", "", "Jung", "Gale", {"Frey": 2}),
    ("Ames Gale Boyd Jung Diaz Cruz Frey Egan Hart Ibsen", "", "", "Diaz", "Cruz", {"Jung": 1}),
    ("Jung Egan Ibsen Boyd Hart Frey Cruz Ames Gale", "Diaz", "Ibsen", "Boyd", "Jung", {}),
    ("Boyd Ibsen Frey Cruz Hart Gale Egan Diaz Ames", "Jung", "", "Egan", "Ibsen", {}),
    ("Cruz Frey Egan Diaz Boyd Hart Gale Ames", "Ibsen Jung", "", "Diaz", "Egan", {"Hart": 2}),
    ("Cruz Jung Ames Gale Frey Boyd Diaz Ibsen", "Egan Hart", "Ames", "Gale", "Diaz", {"Cruz": 5, "Frey": 2}),
    ("Cruz Egan Ibsen Gale Diaz Hart Jung Boyd Frey", "Ames", "", "Cruz", "Ibsen", {"Frey": 1})
]


def standings():
    per = {d: [] for d in DRIVERS}
    places = {d: [0] * 10 for d in DRIVERS}
    dsq_rounds = {d: set() for d in DRIVERS}
    team = dict.fromkeys(TEAMS, Decimal(0))
    for i, (road, _, dsq, pole, fl, lost) in enumerate(SEASON, 1):
        out = [d for d in road.split() if d not in dsq.split()]
        for d in [x for x in out if x in lost]:  # penalties in order of the finish after disqualifications
            k = out.index(d)
            out.remove(d)
            out.insert(min(k + lost[d], len(out)), d)
        got = {d: Decimal(0) for d in DRIVERS}
        for k, d in enumerate(out):
            got[d] += Decimal(POINTS[k]) * (2 if i == DOUBLE else 1) / (2 if i in SHORT else 1)
            places[d][k] += 1
        if pole in out:
            got[pole] += 1
        if fl in out[:6]:
            got[fl] += 1
        for d in dsq.split():
            dsq_rounds[d].add(i)
        for d in DRIVERS:
            per[d].append(got[d])
        for t, ds in TEAMS.items():
            team[t] += sum(got[d] for d in ds) if not dsq_rounds_in(dsq, ds) else 0
    total = {}
    for d in DRIVERS:
        droppable = sorted(per[d][i - 1] for i in range(1, len(SEASON) + 1) if i not in dsq_rounds[d] and i != DOUBLE)
        total[d] = sum(per[d]) - sum(droppable[:DROPS]) - 5 * len(dsq_rounds[d])
    order = sorted(DRIVERS, key=lambda d: (-total[d], [-x for x in places[d]]))
    return order, {d: float(total[d]) for d in DRIVERS}, {t: float(x) for t, x in team.items()}


def dsq_rounds_in(dsq, drivers):
    return any(d in drivers for d in dsq.split())


_order, _total, _team = standings()
g07 = {"final_order": _order, "totals": _total, "team_totals": _team}
_rows = "\n".join(f"| {i} | {', '.join(o.split())} | {', '.join(r.split()) or '-'} | {', '.join(q.split()) or '-'} | {p} | {fl} | "
                  f"{', '.join(f'{d} {n}' for d, n in lost.items()) or '-'} |" for i, (o, r, q, p, fl, lost) in enumerate(SEASON, 1))
item(CAT_G, "G07", "Championship standings under a full rulebook", f"""
Work out the final championship from twelve rounds.

| Round | Finishing order on the road | Retired | Disqualified after the race | Pole | Fastest lap | Places lost to penalties |
|---:|---|---|---|---|---|---|
{_rows}

Teams: {"; ".join(f"{t} = {' and '.join(ds)}" for t, ds in TEAMS.items())}.

Rulebook:
1. Classified drivers score 15, 12, 10, 8, 6, 5, 4, 3, 2, 1 points for 1st to 10th. Retired drivers are not classified.
2. A disqualified driver is removed from the classification and everyone behind moves up. That driver scores nothing at all in that round.
3. Place penalties are applied after disqualifications. A driver with a penalty of n moves down n places, or to last classified if there are fewer than n drivers behind, and the drivers passed move up. If a round has two penalties, apply first the one for the driver who was ahead in the order after disqualifications.
4. Pole earns 1 bonus point, but only if that driver is classified in that round.
5. Fastest lap earns 1 bonus point, but only if that driver is in the top 6 of the final classification of that round (after rules 2 and 3). Lost bonus points are not passed to anyone else.
6. Rounds 4 and 9 were shortened: points for finishing position are halved (halves are kept, not rounded). In round 12, points for finishing position are doubled. Bonus points are never halved or doubled.
7. Each driver drops their three lowest-scoring rounds. Round 12 and any round from which the driver was disqualified can never be dropped; a retirement can.
8. After the drops, each disqualification also costs the driver 5 points.
9. Ties on points are broken by the most 1st places, then the most 2nd places, and so on. These count final classified positions in all twelve rounds, including dropped ones.
10. A team's total is the sum of both drivers' points from all twelve rounds, without any drops or the 5-point deductions. But a team scores nothing in a round in which either of its drivers was disqualified.

Return JSON, with the drivers from champion to last:
{{"final_order":["name"],"totals":{{{",".join(f'"{d}":0' for d in DRIVERS)}}},"team_totals":{{{",".join(f'"{t}":0' for t in TEAMS)}}}}}
""", g07, [L("final_order", _order)] + [N(f"totals.{d}", x, 0.001) for d, x in _total.items()]
     + [N(f"team_totals.{t}", x, 0.001) for t, x in _team.items()])

# ---------------------------------------------------------------- G08 true / false / undetermined
CARS = ["Audi", "Buick", "Chevy", "Dodge", "Fiat", "Honda"]
TECHS = ["Ana", "Ben", "Cal", "Dee", "Eli", "Fay"]


def g08_worlds():
    """All assignments consistent with the clues, as (bay of each car, bay of each technician)."""
    cars = []
    for p in itertools.permutations(range(1, 7)):
        c = dict(zip(CARS, p))
        if c["Audi"] < c["Dodge"] and abs(c["Buick"] - c["Honda"]) == 1 and c["Fiat"] not in (1, 6) \
                and abs(c["Chevy"] - c["Audi"]) != 1 and (c["Dodge"] == 6) != (c["Chevy"] == 1):
            cars.append(c)
    out = []
    for p in itertools.permutations(range(1, 7)):
        t = dict(zip(TECHS, p))
        if t["Ana"] % 2 == 0 and t["Ben"] < t["Cal"] and abs(t["Dee"] - t["Eli"]) == 2:
            for c in cars:
                if t["Ana"] != c["Honda"] and t["Cal"] == c["Fiat"] and t["Fay"] > c["Buick"] \
                        and (t["Dee"] != c["Audi"] or t["Ben"] == 1) and t["Eli"] in (c["Chevy"], c["Dodge"]):
                    out.append((c, t))
    return out


G08_STATEMENTS = [
    ("The Fiat is in bay 3.", lambda c, t: c["Fiat"] == 3),
    ("The Audi is in a lower-numbered bay than the Fiat.", lambda c, t: c["Audi"] < c["Fiat"]),
    ("Ben is in bay 1.", lambda c, t: t["Ben"] == 1),
    ("The Dodge is in bay 6.", lambda c, t: c["Dodge"] == 6),
    ("Ana is working on the Dodge.", lambda c, t: t["Ana"] == c["Dodge"]),
    ("Ben is in a lower-numbered bay than Ana.", lambda c, t: t["Ben"] < t["Ana"]),
    ("Eli is working on the Chevy.", lambda c, t: t["Eli"] == c["Chevy"]),
    ("The Honda is in bay 6.", lambda c, t: c["Honda"] == 6),
    ("Fay is in a higher-numbered bay than Ben.", lambda c, t: t["Fay"] > t["Ben"]),
    ("Cal and Ana are in adjacent bays.", lambda c, t: abs(t["Cal"] - t["Ana"]) == 1),
    ("Dee is working on the Dodge.", lambda c, t: t["Dee"] == c["Dodge"]),
    ("The Audi is in bay 2.", lambda c, t: c["Audi"] == 2),
]


def g08_answers():
    worlds = g08_worlds()
    out = []
    for _, fn in G08_STATEMENTS:
        seen = {bool(fn(c, t)) for c, t in worlds}
        out.append("UNDETERMINED" if len(seen) == 2 else "TRUE" if seen == {True} else "FALSE")
    return out


g08 = {"answers": g08_answers()}
_rows = "\n".join(f"{i}. {x}" for i, (x, _) in enumerate(G08_STATEMENTS, 1))
item(CAT_G, "G08", "True, false or cannot be determined", f"""
Six cars (Audi, Buick, Chevy, Dodge, Fiat, Honda) are in bays numbered 1 to 6, one car per bay. Six technicians (Ana, Ben, Cal, Dee, Eli, Fay) each work in a different one of those bays, on the car that is there. Bays are adjacent when their numbers differ by 1.

Known facts:
1. The Audi is in a lower-numbered bay than the Dodge.
2. The Buick and the Honda are in adjacent bays.
3. The Fiat is not in bay 1 or bay 6.
4. The Chevy and the Audi are not in adjacent bays.
5. Exactly one of these is true: the Dodge is in bay 6; the Chevy is in bay 1.
6. Ana is in an even-numbered bay and is not working on the Honda.
7. Ben is in a lower-numbered bay than Cal.
8. Dee's and Eli's bay numbers differ by exactly 2.
9. Cal is working on the Fiat.
10. Fay is in a higher-numbered bay than the Buick.
11. If Dee is working on the Audi, then Ben is in bay 1.
12. Eli is working on either the Chevy or the Dodge.

Several arrangements fit all of these facts. For each statement below answer TRUE if it holds in every arrangement that fits, FALSE if it holds in none, or UNDETERMINED if it holds in some but not all.

{_rows}

Return JSON with the 12 answers in order:
{{"answers":["TRUE | FALSE | UNDETERMINED"]}}
""", g08, [L("answers", g08["answers"])])
