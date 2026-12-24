from dtest import case, eq, run, sol

def J(id, hours, priority=0, release=0, needs="lift"):
    return {"id": id, "hours": hours, "priority": priority, "release": release, "needs": needs}

BAYS = [{"id": "B1", "caps": ["lift", "align"]}, {"id": "B2", "caps": ["lift"]}]

def asg(r):
    return [(a["id"], a["bay"], a["start"], a["end"]) for a in r["assignments"]]

@case
def priority_then_release_then_id():
    r = sol().schedule([J("c", 2, 1), J("b", 2, 5), J("a", 2, 1)], BAYS)
    eq(asg(r), [("b", "B1", 0, 2), ("a", "B2", 0, 2), ("c", "B1", 2, 4)])

@case
def bay_order_and_capabilities():
    r = sol().schedule([J("x", 3, needs="align"), J("y", 1)], BAYS)
    eq(asg(r), [("x", "B1", 0, 3), ("y", "B2", 0, 1)])

@case
def release_times_advance_clock():
    r = sol().schedule([J("late", 2, 9, release=5), J("early", 1)], BAYS[:1])
    eq(asg(r), [("early", "B1", 0, 1), ("late", "B1", 5, 7)]); eq(r["makespan"], 7)

@case
def high_priority_released_later_waits_for_free_bay():
    r = sol().schedule([J("long", 4, 0), J("vip", 1, 10, release=1), J("short", 1, 0)], BAYS[:1])
    eq(asg(r), [("long", "B1", 0, 4), ("vip", "B1", 4, 5), ("short", "B1", 5, 6)])

@case
def bay_skipped_when_no_eligible_job():
    r = sol().schedule([J("a1", 2, needs="align"), J("a2", 2, needs="align")], BAYS)
    eq(asg(r), [("a1", "B1", 0, 2), ("a2", "B1", 2, 4)])

@case
def unschedulable_sorted_and_ignored():
    r = sol().schedule([J("z", 1, needs="paint"), J("k", 1), J("m", 2, needs="dyno")], BAYS)
    eq(r["unschedulable"], ["m", "z"]); eq(asg(r), [("k", "B1", 0, 1)])

@case
def utilization():
    r = sol().schedule([J("a", 4), J("b", 1)], BAYS)
    eq(r["makespan"], 4); eq(r["utilization"], {"B1": 100.0, "B2": 25.0})

@case
def utilization_rounding():
    r = sol().schedule([J("a", 3), J("b", 1), J("c", 1)], BAYS)
    eq(r["utilization"], {"B1": 100.0, "B2": 66.7})

@case
def empty():
    eq(sol().schedule([], BAYS), {"assignments": [], "makespan": 0, "unschedulable": [], "utilization": {"B1": 0.0, "B2": 0.0}})

@case
def sorted_by_start_then_bay():
    r = sol().schedule([J("p", 1, 0, release=3), J("q", 5, 1)], [{"id": "B2", "caps": ["lift"]}, {"id": "B1", "caps": ["lift"]}])
    eq(asg(r), [("q", "B1", 0, 5), ("p", "B2", 3, 4)])

run()
