"""CP-SAT over interchangeable seats. Restore exact seat numbers before assigning new ones."""

from collections import defaultdict, Counter
from ortools.sat.python import cp_model


def legal(p, g, s):
    return (
        (not (g["warm"] or g.get("senior")) or not s["cold"])
        and (not s.get("owner") or s["owner"] == g["id"])
        and (not g.get("reserve") or g["reserve"] == s["id"])
        and bool(s.get("senior")) == bool(g.get("senior"))
        and (not g["wheel"] or s["access"])
        and (not p["strict"] or not s["hold"] or s["hold"] == g["cat"])
    )


def check(p, seats):
    index = {s["id"]: s for s in seats}
    used = set()
    assigned = {}
    for g in p["guests"]:
        k = g.get("seat")
        if not k:
            if g.get("reserve") and g["status"] == "Confirmed":
                raise ValueError("A confirmed personal reservation must be honored.")
            if g.get("here"):
                raise ValueError("A checked-in guest needs a seat.")
            continue
        if (
            g["status"] != "Confirmed"
            or k in used
            or k not in index
            or not legal(p, g, index[k])
        ):
            raise ValueError("Invalid or duplicate seat. Review assignments again.")
        used.add(k)
        assigned[g["id"]] = index[k]["table"]
    for g in p["guests"]:
        if g["id"] in assigned and any(
            assigned.get(i) == assigned[g["id"]] for i in g["apart"]
        ):
            raise ValueError("Separate guests cannot share a table.")
    return p


def warm_start(p, seats, active, old):
    free = {s["id"]: s for s in seats}
    result = {}
    sitting = defaultdict(list)

    def valid(g, s):
        return legal(p, g, s) and all(
            o["id"] not in g["apart"] and g["id"] not in o["apart"]
            for o in sitting[s["table"]]
        )

    def place(g, s):
        sitting[s["table"]].append(g)
        result[g["id"]] = s["id"]
        del free[s["id"]]

    for g in active:
        s = free.get(old[g["id"]])
        if s and valid(g, s):
            place(g, s)
    for g in sorted(
        active,
        key=lambda g: (not g["wheel"], not g["warm"], p["categories"].index(g["cat"])),
    ):
        if g["id"] in result:
            continue

        def rank(s):
            return (
                s["hold"] != g["cat"],
                bool(s["hold"] and s["hold"] != g["cat"]),
                s["access"] and not g["wheel"],
                not any(
                    g["group"] and o["group"] == g["group"] for o in sitting[s["table"]]
                ),
                s["walk"] if g["near"] else s["front"],
            )

        s = min((s for s in free.values() if valid(g, s)), key=rank, default=None)
        if s:
            place(g, s)
    return result


def allocate(p, seats, hint=None):
    active = [g for g in p["guests"] if g["status"] == "Confirmed"]
    old = {g["id"]: g.get("seat") for g in active}
    for g in p["guests"]:
        g.pop("seat", None)
    if not active:
        return p
    buckets = defaultdict(list)
    lookup = {}
    for s in seats:
        b = (
            s["table"],
            s["access"],
            s["hold"],
            s["cold"],
            s["heat"],
            s.get("owner"),
            s.get("senior"),
        )
        buckets[b].append(s)
        lookup[s["id"]] = b
    groups = defaultdict(list)
    constrained = {i for g in active for i in g["apart"]}
    for g in active:
        key = (
            g["group"],
            g["cat"],
            g["warm"],
            g["wheel"],
            g["near"],
            g.get("senior"),
            g.get("reserve"),
            lookup.get(old[g["id"]]),
            bool(g.get("here")),
            g["id"] if g["apart"] or g["id"] in constrained else "",
        )
        groups[key].append(g)
    m = cp_model.CpModel()
    usage = defaultdict(list)
    family = defaultdict(list)
    by_id = defaultdict(lambda: defaultdict(list))
    choices = []
    same = []
    holds = []
    score = []
    total = []
    hints = hint or warm_start(p, seats, active, old)
    # A complete legal hint that keeps every prior seat proves both first objectives.
    certified = False
    if all(hints.get(i) and (not k or k == hints[i]) for i, k in old.items()):
        try:
            check(
                {**p, "guests": [dict(g, seat=hints[g["id"]]) for g in active]}, seats
            )
            certified = True
        except ValueError:
            pass
    for group in groups.values():
        sample = group[0]
        prev = lookup.get(old[sample["id"]])
        row = {}
        proposed = Counter(lookup.get(hints.get(g["id"])) for g in group)
        for b, places in buckets.items():
            s = places[0]
            if (certified and prev and b != prev) or not legal(p, sample, s):
                continue
            x = m.new_int_var(0, min(len(group), len(places)), "")
            m.add_hint(x, min(len(group), len(places), proposed[b]))
            row[b] = x
            usage[b].append(x)
            if b == prev:
                same.append(x)
            if s["hold"]:
                holds.append(x * (1 if s["hold"] == sample["cat"] else -1))
            if sample["group"]:
                family[sample["group"], b[0]].append((x, proposed[b]))
            if len(group) == 1:
                by_id[sample["id"]][b[0]].append(x)
            penalty = round(
                s["walk"] if sample["near"] or sample["wheel"] else s["front"]
            )
            if s["heat"] and sample["warm"]:
                penalty -= 70
            if s["access"] and not sample["wheel"]:
                penalty += 250
            score.append(-penalty * x)
        if sample.get("reserve"):
            m.add(sum(row.values()) == len(group))
        if sample.get("here") and prev is not None:
            if prev not in row:
                raise ValueError("Check out affected guests before moving their seats.")
            m.add(row[prev] == len(group))
        m.add(sum(row.values()) <= len(group))
        choices.append((group, row))
        total.extend(row.values())
    for b, xs in usage.items():
        m.add(sum(xs) <= len(buckets[b]))
    for g in active:
        for k in g["apart"]:
            for t, xs in by_id[g["id"]].items():
                if t in by_id[k]:
                    m.add(sum(xs + by_id[k][t]) <= 1)
    for pairs in family.values():
        present = m.new_bool_var("")
        m.add_hint(present, int(any(v for _, v in pairs)))
        m.add(sum(x for x, _ in pairs) <= 60 * present)
        score.append(-10000 * present)
    if not total:
        return check(p, seats)
    # Safe upper bounds let a good incumbent skip expensive optimality searches.
    goals = [
        (sum(total), min(len(active), len(seats))),
        (sum(same), sum(bool(v) for v in old.values())),
        (sum(holds), sum(bool(s["hold"]) for s in seats)),
        (sum(score), None),
    ]
    if certified:
        m.add(sum(total) == len(active))
        goals = goals[2:]
    solver = None
    for expr, upper in goals:
        if isinstance(expr, int):
            continue
        if solver and upper is not None and solver.value(expr) == upper:
            m.add(expr == upper)
            continue
        m.maximize(expr)
        attempt = cp_model.CpSolver()
        attempt.parameters.num_search_workers = 1
        attempt.parameters.max_time_in_seconds = 2.0
        attempt.parameters.cp_model_presolve = False
        status = attempt.solve(m)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            break
        solver = attempt
        val = solver.value(expr)
        if upper is None or (status != cp_model.OPTIMAL and val != upper):
            break
        m.add(expr == val)
        m.clear_hints()
        for i, v in enumerate(solver.response_proto.solution):
            m.add_hint(m.get_int_var_from_proto_index(i), v)
    if not solver and certified:
        for g in active:
            g["seat"] = hints[g["id"]]
        return check(p, seats)
    if not solver:
        raise ValueError(
            "No solver result. Check occupied seats and capacity or reduce the batch."
        )
    taken = set()
    pending = []
    for group, row in choices:
        left = group.copy()
        for b, x in row.items():
            n = solver.value(x)
            for g in list(left):
                if n and lookup.get(old[g["id"]]) == b:
                    g["seat"] = old[g["id"]]
                    taken.add(g["seat"])
                    left.remove(g)
                    n -= 1
            pending.append((left, b, n))
    for left, b, n in pending:
        for s in buckets[b]:
            if not n:
                break
            if s["id"] not in taken:
                g = left.pop(0)
                g["seat"] = s["id"]
                taken.add(s["id"])
                n -= 1
    return check(p, seats)
