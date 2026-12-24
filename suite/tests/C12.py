from dtest import case, close, eq, run, sol

def P(id, kind, x, y, w, h, mass=1.0, thrust=0.0):
    return {"id": id, "kind": kind, "x": x, "y": y, "w": w, "h": h, "mass": mass, "thrust": thrust}

STACK = [P("cap", "capsule", 1, 0, 2, 2, 2.0), P("tank", "tank", 1, 2, 2, 4, 6.0), P("eng", "engine", 1, 6, 2, 2, 2.0, 200.0)]

@case
def vertical_stack_ok():
    r = sol().validate_rocket(STACK)
    eq(r["connected"], True); eq(r["errors"], []); eq(r["can_lift_off"], True)

@case
def center_of_mass():
    c = sol().validate_rocket(STACK)["center_of_mass"]
    close(c[0], 2.0, 1e-9); close(c[1], (2 * 1 + 6 * 4 + 2 * 7) / 10, 1e-9)

@case
def thrust_and_twr():
    r = sol().validate_rocket(STACK)
    close(r["total_thrust"], 200.0, 1e-9); close(r["twr"], 200 / (10 * 9.81), 1e-9)

@case
def horizontal_edge_contact_connects():
    r = sol().validate_rocket(STACK + [P("finL", "fin", 0, 6, 1, 2), P("finR", "fin", 3, 7, 1, 1)])
    eq(r["connected"], True); eq(r["errors"], [])

@case
def corner_only_contact_detached():
    r = sol().validate_rocket(STACK + [P("fin", "fin", 3, 8, 1, 1)])
    eq(r["connected"], False); eq(r["errors"], ["DETACHED:fin"]); eq(r["can_lift_off"], False)

@case
def gap_detached_sorted_errors():
    r = sol().validate_rocket(STACK + [P("zz", "fin", 10, 0, 1, 1), P("aa", "fin", 10, 5, 1, 1)])
    eq(r["errors"], ["DETACHED:aa", "DETACHED:zz"])

@case
def detached_relative_to_first_part():
    r = sol().validate_rocket([P("lone", "fin", 20, 20, 1, 1)] + STACK)
    eq(r["errors"], ["DETACHED:cap", "DETACHED:eng", "DETACHED:tank"])

@case
def overlap_reported():
    r = sol().validate_rocket(STACK + [P("b", "fin", 2, 3, 2, 1)])
    eq(r["errors"], ["OVERLAP:b:tank"]); eq(r["can_lift_off"], False)

@case
def no_engine_warning():
    r = sol().validate_rocket(STACK[:2])
    eq(r["errors"], ["NO_ENGINE"]); eq(r["can_lift_off"], False); close(r["twr"], 0.0, 1e-12)

@case
def low_twr_cannot_lift():
    r = sol().validate_rocket([P("e", "engine", 0, 0, 1, 1, 10.0, 98.0)])
    eq(r["connected"], True); eq(r["can_lift_off"], False)

@case
def empty_input():
    eq(sol().validate_rocket([]), {"connected": False, "center_of_mass": None, "total_thrust": 0.0, "twr": None,
                                   "can_lift_off": False, "errors": ["EMPTY"]})

@case
def invalid_parts_only_invalid_errors():
    r = sol().validate_rocket(STACK + [P("bad", "fin", 50, 50, 0, 1), P("neg", "fin", 60, 60, 1, 1, -1.0)])
    eq(r["errors"], ["INVALID:bad", "INVALID:neg"]); eq(r["connected"], False)
    eq((r["center_of_mass"], r["total_thrust"], r["twr"], r["can_lift_off"]), (None, None, None, False))

@case
def zero_mass():
    r = sol().validate_rocket([P("e", "engine", 0, 0, 1, 1, 0.0, 5.0)])
    eq((r["center_of_mass"], r["twr"], r["can_lift_off"]), (None, None, False))

run()
