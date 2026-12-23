"""Check chair envelopes and clear paths, then issue individual seat inventory."""

from datetime import datetime, timedelta, timezone
from math import hypot, pi, cos, sin
from shapely.geometry import Polygon, box, Point
from shapely.ops import unary_union

ENV = {"Heating", "Sunlight", "Draught"}
FURNITURE = {"Round", "Square", "Rectangle", "Row"}


def validate(p):
    if not (
        6 <= p["width"] <= 160 and 6 <= p["height"] <= 160 and 1.2 <= p["aisle"] <= 5
    ):
        raise ValueError("Check hall dimensions and aisle width.")
    if len(p["items"]) > 500 or len(p["guests"]) > 1000 or len(p["border"]) > 300:
        raise ValueError("Maximum 500 objects, 300 vertices and 1,000 guests.")
    if (
        p.get("roof", "Roofed") not in ("Roofed", "Roofless")
        or not 1 <= p.get("heaterRange", 6) <= 20
    ):
        raise ValueError("Check roof type and heater range.")

    def stock(used, available, kind):
        if available is not None and (
            type(available) is not int or not 0 <= used <= available
        ):
            raise ValueError(kind + " stock exceeded or invalid.")

    stock(sum(t.get("cap", 0) for t in p["items"]), p.get("chairStock"), "Chair")
    heaters = [t for t in p["items"] if t["kind"] == "Heater"]
    stock(
        len(heaters),
        p.get("heaterStock") if p.get("roof") == "Roofless" else 0,
        "Heater",
    )
    if any(t["w"] != 0.5 or t["h"] != 0.5 for t in heaters):
        raise ValueError("Invalid heater footprint.")
    for k in FURNITURE:
        spec = p.get("specs", {}).get(k, {})
        if spec.get("quantity") or spec.get("limited"):
            stock(sum(t["kind"] == k for t in p["items"]), spec.get("quantity", 0), k)
    if (
        type(p.get("seniorHolds", 0)) is not int
        or not 0 <= p.get("seniorHolds", 0) <= 1000
    ):
        raise ValueError("Check the senior reservation count.")
    for group in [p["guests"], p["items"]]:
        if len(set(o["id"] for o in group)) != len(group):
            raise ValueError("Duplicate IDs.")
    for g in p["guests"]:
        if (
            not g["name"].strip()
            or g["cat"] not in p["categories"]
            or g["status"] not in ("Confirmed", "Pending", "Declined")
        ):
            raise ValueError("Invalid guest details.")
    for t in p["items"]:
        if (t["kind"] in FURNITURE) != bool(t.get("cap")) or min(t["w"], t["h"]) <= 0:
            raise ValueError("Invalid object size or type.")
        if t.get("cap"):
            n = t["cap"]
            if not isinstance(n, int) or not 1 <= n <= 60:
                raise ValueError("Check unit capacity.")
            k = t["kind"]
            a, b = (t["w"], t["h"]) if k == "Row" else (t["w"] - 1.6, t["h"] - 1.6)
            limit = int((a * (pi if k == "Round" else 1) + 1e-7) / 0.65) * {
                "Rectangle": 2,
                "Square": 4,
            }.get(k, 1)
            if (
                a < 0.65 - 1e-6
                or b < 0.8 - 1e-6
                or n > limit
                or (k in ("Round", "Square") and abs(a - b) > 0.00001)
            ):
                raise ValueError(t["id"] + " is too small for its chairs.")
    return p


def envelope(t):
    x, y = t["x"], t["y"]
    return box(x - t["w"] / 2, y - t["h"] / 2, x + t["w"] / 2, y + t["h"] / 2)


def inventory(p):
    room = Polygon([(v["x"], v["y"]) for v in p["border"]])
    if not room.is_valid or not box(0, 0, p["width"], p["height"]).buffer(1e-6).covers(
        room
    ):
        raise ValueError("Invalid venue boundary.")
    objects = p["items"]
    geo = {t["id"]: envelope(t) for t in objects}
    doors = [t for t in objects if t["kind"] == "Entrance"]
    if not doors:
        raise ValueError("Mark an entrance.")
    r = p["aisle"] / 2 - 1e-5
    hard = [t for t in objects if t["kind"] not in ENV]
    for i, t in enumerate(hard):
        a = geo[t["id"]]
        if not room.buffer(1e-6).covers(a) or (
            t.get("cap") and room.boundary.distance(a) < r
        ):
            raise ValueError(t["id"] + " exceeds the venue clearance.")
        for o in hard[:i]:
            b = geo[o["id"]]
            need = (
                2 * r
                if (t.get("cap") or o.get("cap"))
                and "Aisle" not in (o["kind"], t["kind"])
                else 0
            )
            if a.distance(b) < need or (
                a.intersects(b) and a.intersection(b).area > 1e-6
            ):
                raise ValueError("Check space between " + t["id"] + " and " + o["id"])
    blocks = unary_union(
        [geo[o["id"]].buffer(r) for o in hard if o["kind"] not in ("Entrance", "Aisle")]
    )
    clear = room.buffer(-r).difference(blocks)
    regions = list(getattr(clear, "geoms", [clear]))
    for d in doors:
        if (
            max(d["w"], d["h"]) < p["aisle"]
            or geo[d["id"]].distance(room.boundary) > 0.15
        ):
            raise ValueError("Place each entrance on the perimeter with enough width.")
    paths = [
        z for z in regions if any(z.intersects(geo[d["id"]].buffer(r)) for d in doors)
    ]
    stage = next(
        (o for o in objects if o["kind"] == "Stage"), dict(x=p["width"] / 2, y=0)
    )
    outdoors = p.get("roof") == "Roofless"
    heaters = [o for o in objects if o["kind"] == "Heater"]
    seats = []
    when = datetime.fromisoformat(p["date"] + "T00:00:00+05:30") - timedelta(
        hours=p["release"]
    )
    held = p["release"] < 0 or datetime.now(timezone.utc) < when
    for t in objects:
        if not t.get("cap"):
            continue
        a = geo[t["id"]]
        if not any(z.distance(a) < r + 0.02 for z in paths):
            raise ValueError(
                "Unreachable unit " + t["id"] + ". Add a clear path to an entrance."
            )
        x, y = t["x"], t["y"]
        # Check the corridor next to seat one, matching the rendered chair.
        approach = Point(x + t["w"] / 2 + r, y)
        if t["kind"] in ("Rectangle", "Square"):
            sides = 2 if t["kind"] == "Rectangle" else 4
            count = (t["cap"] + sides - 1) // sides
            approach = Point(
                x + (t["w"] - 1.6) * (0.5 / count - 0.5), y + t["h"] / 2 + r
            )
        if t.get("accessible") and not any(z.distance(approach) < 0.02 for z in paths):
            raise ValueError("No clear wheelchair approach to " + t["id"])
        walk = min(hypot(x - d["x"], y - d["y"]) for d in doors)
        env = {
            o["kind"]
            for o in objects
            if o["kind"] in ENV and geo[o["id"]].covers(Point(x, y))
        }
        n = t["cap"]
        for i in range(n):
            dx, dy = (t["w"] / 2 - 0.4) * cos(2 * pi * i / n), (t["h"] / 2 - 0.4) * sin(
                2 * pi * i / n
            )
            if t["kind"] in ("Square", "Rectangle"):
                sides = 4 if t["kind"] == "Square" else 2
                side = i % sides
                qty = (n - side + sides - 1) // sides
                frac = (i // sides + 0.5) / qty - 0.5
                dx = (
                    (t["w"] - 1.6) * frac
                    if side < 2
                    else (1 if side == 2 else -1) * (t["w"] / 2 - 0.4)
                )
                dy = (
                    (1 if side == 0 else -1) * (t["h"] / 2 - 0.4)
                    if side < 2
                    else (t["h"] - 1.6) * frac
                )
            if t["kind"] == "Row":
                dx, dy = t["w"] * (0.5 - (i + 0.5) / n), 0
            heat = (
                any(
                    (x + dx - o["x"]) ** 2 + (y + dy - o["y"]) ** 2
                    <= p.get("heaterRange", 6) ** 2 + 1e-8
                    for o in heaters
                )
                if outdoors
                else bool(env & {"Heating", "Sunlight"})
            )
            seats.append(
                dict(
                    id=t["id"] + "." + str(i + 1),
                    table=t["id"],
                    access=bool(t.get("accessible") and i == 0),
                    cold="Draught" in env or walk < 8 or (outdoors and not heat),
                    heat=heat,
                    walk=walk,
                    x=x + dx,
                    y=y + dy,
                    front=hypot(x - stage["x"], y - stage["y"]),
                    hold=(t.get("priority") or "") if held else "",
                )
            )
    roster = [g for g in p["guests"] if g["status"] != "Declined"]
    reserved = {g["reserve"] for g in roster if g.get("reserve")}
    if held:
        order = sorted(seats, key=lambda s: s["front"])
        for c in p["categories"]:
            left = p["holds"].get(c, 0) - sum(s["hold"] == c for s in seats)
            need = sum(
                g["cat"] == c and g["wheel"] and g["status"] != "Declined"
                for g in p["guests"]
            ) - sum(s["access"] and s["hold"] == c for s in seats)
            for s in order:
                if (
                    left > 0
                    and s["id"] not in reserved
                    and need > 0
                    and s["access"]
                    and not s["hold"]
                ):
                    s["hold"] = c
                    left -= 1
                    need -= 1
            for s in order:
                if (
                    left > 0
                    and s["id"] not in reserved
                    and not s["access"]
                    and not s["hold"]
                ):
                    s["hold"] = c
                    left -= 1
    places = {s["id"]: s for s in seats}
    named = {}
    for g in roster:
        if not g.get("reserve"):
            continue
        s = places.get(g["reserve"])
        if (
            not s
            or s.get("owner")
            or (g["wheel"] and not s["access"])
            or ((g["warm"] or g.get("senior")) and s["cold"])
            or (p["strict"] and s["hold"] and s["hold"] != g["cat"])
        ):
            raise ValueError("Missing, incompatible or duplicate private reservation.")
        s.update(owner=g["id"], senior=bool(g.get("senior")))
        named[g["id"]] = s["table"]
    for g in roster:
        if g["id"] in named and any(named.get(i) == named[g["id"]] for i in g["apart"]):
            raise ValueError("Private reservations must respect separate tables.")
    rows = {o["id"] for o in objects if o["kind"] == "Row"}
    close = sorted(
        [s for s in seats if not s["cold"] and not s.get("owner")],
        key=lambda s: (s["table"] in rows, s["walk"], s["front"]),
    )
    for g in sorted(
        [g for g in roster if g.get("senior") and not g.get("reserve")],
        key=lambda g: not g["wheel"],
    ):
        choices = [
            s
            for s in close
            if not s.get("senior")
            and (not g["wheel"] or s["access"])
            and (not s["hold"] or s["hold"] == g["cat"])
        ]
        if choices:
            min(
                choices,
                key=lambda s: (
                    s["access"] != g["wheel"],
                    s["access"] == g["wheel"] and s["hold"] != g["cat"],
                ),
            )["senior"] = True
    left = p.get("seniorHolds", 0) - sum(bool(s.get("senior")) for s in seats)
    for s in close:
        if left > 0 and not s.get("senior") and not s["hold"] and not s["access"]:
            s["senior"] = True
            left -= 1
    return seats
