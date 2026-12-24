def _touch(a, b):
    ax2, ay2, bx2, by2 = a["x"] + a["w"], a["y"] + a["h"], b["x"] + b["w"], b["y"] + b["h"]
    xo = min(ax2, bx2) - max(a["x"], b["x"])
    yo = min(ay2, by2) - max(a["y"], b["y"])
    if xo > 0 and yo > 0:
        return True
    return (xo == 0 and yo > 0) or (yo == 0 and xo > 0)


def _overlap(a, b):
    return (min(a["x"] + a["w"], b["x"] + b["w"]) - max(a["x"], b["x"]) > 0 and
            min(a["y"] + a["h"], b["y"] + b["h"]) - max(a["y"], b["y"]) > 0)


def validate_rocket(parts):
    if not parts:
        return {"connected": False, "center_of_mass": None, "total_thrust": 0.0, "twr": None,
                "can_lift_off": False, "errors": ["EMPTY"]}
    invalid = [p["id"] for p in parts if p["w"] <= 0 or p["h"] <= 0 or p["mass"] < 0 or p["thrust"] < 0]
    if invalid:
        return {"connected": False, "center_of_mass": None, "total_thrust": None, "twr": None,
                "can_lift_off": False, "errors": sorted(f"INVALID:{i}" for i in invalid)}
    errors = []
    n = len(parts)
    for i in range(n):
        for j in range(i + 1, n):
            if _overlap(parts[i], parts[j]):
                a, b = sorted([parts[i]["id"], parts[j]["id"]])
                errors.append(f"OVERLAP:{a}:{b}")
    seen, stack = {0}, [0]
    while stack:
        i = stack.pop()
        for j in range(n):
            if j not in seen and _touch(parts[i], parts[j]):
                seen.add(j)
                stack.append(j)
    errors += [f"DETACHED:{parts[j]['id']}" for j in range(n) if j not in seen]
    if not any(p["kind"] == "engine" for p in parts):
        errors.append("NO_ENGINE")
    mass = sum(p["mass"] for p in parts)
    thrust = float(sum(p["thrust"] for p in parts))
    com = None if mass == 0 else [sum(p["mass"] * (p["x"] + p["w"] / 2) for p in parts) / mass,
                                 sum(p["mass"] * (p["y"] + p["h"] / 2) for p in parts) / mass]
    twr = None if mass == 0 else thrust / (mass * 9.81)
    connected = len(seen) == n
    has_overlap = any(e.startswith("OVERLAP") for e in errors)
    return {"connected": connected, "center_of_mass": com, "total_thrust": thrust, "twr": twr,
            "can_lift_off": connected and not has_overlap and twr is not None and twr > 1, "errors": sorted(errors)}
