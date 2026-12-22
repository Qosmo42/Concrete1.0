from itertools import product

from stage4_client import deployment, equal, finding, pkg, require, requirement
from planning import identity


def acceptances(c):
    name, other, aid = "Accepted.A", "Accepted.B", "Accepted.Finding"
    old = pkg("plain", "sensor", "1.0.0")
    fixed = pkg("plain", "sensor", "2.0.0")
    c.reset([deployment(name, criticality=4), deployment(other, "blue")])
    c.release("plain", "sensor", "1.0.0")
    c.release("plain", "sensor", "2.0.0")
    c.scan(name, 0, [old])
    denied = dict(deployment_id=name, advisory_id=aid, day=0, until=7)
    before_publication = c.expect("POST", "/acceptances", caller="red", body=denied, key="no-exposure",
                                  status=409, code="not_exposed")
    c.publish(finding("plain", aid, "sensor", 0, "2.0.0", severity=95))
    c.expect("POST", "/acceptances", caller="red", body=denied, key="no-exposure",
             status=409, expected=before_publication.body)
    c.expect("POST", f"/advisories/{aid}/exploited", caller="feed", body={"day": 1, "since": 0})
    good = {**denied, "day": 2, "until": 12}
    for caller, status, code in ((None, 401, "unauthenticated"), ("feed", 403, "forbidden"),
                                 ("scanner", 403, "forbidden"), ("blue", 404, "not_found")):
        c.expect("POST", "/acceptances", caller=caller, body=good, status=status, code=code)
    c.expect("POST", "/acceptances", caller="ops", body={**good, "deployment_id": "no.such"},
             status=404, code="not_found")
    for invalid in ({**good, "until": 1}, {**good, "until": True}, {**good, "until": "12"},
                    {**good, "from": 2}, {**good, "advisory_id": "illegal/id"},
                    {key: value for key, value in good.items() if key != "until"}):
        c.invalid("POST", "/acceptances", caller="ops", body=invalid)
    c.invalid("POST", "/acceptances", caller="red", body=good, key=None)
    c.expect("POST", "/acceptances", caller="blue", body={**good, "deployment_id": other},
             status=409, code="not_exposed")
    c.expect("POST", "/acceptances", caller="red", body={**good, "advisory_id": "unknown"},
             status=409, code="not_exposed")
    c.accept(name, aid, 2, 12, caller="red", key="overlap")
    c.accept(name, aid, 3, 18, key="overlap")
    c.accept(name, aid, 3, 7, key="shorter")
    c.expect("POST", "/acceptances", caller="red", body={**good, "until": 13}, key="overlap",
             status=409, code="idempotency_key_reuse")

    def expected(day, accepted_until, opened, overdue=False):
        row = c.exposures(as_of=day, caller="red")["exposures"][0]
        equal([row["accepted_until"], row["opened_day"], row["fix_by"], row["overdue"], row["exploited"]],
              [accepted_until, opened, opened + 7, overdue, True], f"exposure on day {day}")

    c.at(1, 1, exploited=1, risk=3800)
    c.at(2, 1, exploited=1)
    expected(1, None, 0)
    expected(2, 12, 0)
    expected(3, 18, 0)
    c.scan(name, 10, [fixed])
    c.summary(10)
    c.expect("POST", "/acceptances", caller="ops", body={**good, "day": 10, "until": 20},
             status=409, code="not_exposed")
    c.scan(name, 10, [old])
    c.summary(10, 1, exploited=1)
    expected(9, 18, 0)
    expected(10, 18, 10)
    c.release("plain", "clock", "1.0.0", day=19)
    c.at(8, 1, exploited=1, known=9)
    c.at(18, 1, exploited=1)
    c.at(19, 1, overdue=1, exploited=1, risk=19000)
    expected(18, 18, 10)
    expected(19, None, 10, overdue=True)
    c.accept(name, aid, 2, 12, caller="red", key="overlap")
    c.accept(name, aid, 3, 18, key="overlap")
    c.accept(name, aid, 19, 19, caller="red")
    c.summary(19, 1, exploited=1)
    c.release("plain", "clock", "2.0.0", day=20)
    c.summary(20, 1, overdue=1, exploited=1, risk=19000)


STACKS = ("Paired.A", "Paired.B", "Paired.C")
PACKAGES = ("client", "runtime")
BASE = {"client": "1", "runtime": "1"}
UPGRADED = {"client": "2", "runtime": "2"}
REQUIRES = {
    ("client", "1"): ("runtime", "1"),
    ("client", "2"): ("runtime", "2"),
    ("runtime", "2"): ("client", "2"),
}


def check_plan(upgrades, budget, running, accepted):
    """Evaluate both dependency directions and enumerate every extension in the tiny fleet."""
    selected = {name: {} for name in running}
    for upgrade in upgrades:
        equal(sorted(upgrade), ["deployment_id", "ecosystem", "package", "version"], "upgrade fields")
        name, package = upgrade["deployment_id"], upgrade["package"]
        require(name in running and package in running[name], "upgrade targets an installed package")
        equal(upgrade["ecosystem"], "heron", "upgrade ecosystem")
        require(package not in selected[name], "at most one upgrade per deployment and package")
        equal(identity("heron", upgrade["version"]), 2, "upgrade target is equivalent to the released fix")
        selected[name][package] = "2"

    def legal(name, upgrades):
        if any(running[name][package] == "2" for package in upgrades):
            return False
        final = {**running[name], **upgrades}
        for package, version in final.items():
            req = REQUIRES.get((package, version))
            if req is not None:
                dependency, required = req
                if (package in upgrades or dependency in upgrades) and final[dependency] != required:
                    return False
        return True

    used = {item for upgrades in selected.values() for item in upgrades.items()}
    require(len(used) <= budget, "aliased shared upgrades must fit budget")
    for name, upgrades in selected.items():
        require(legal(name, upgrades), f"{name} upgrades both packages simultaneously")
        if len(used) == budget:
            continue
        remaining = [package for package in running[name] if package not in upgrades]
        for choices in product((False, True), repeat=len(remaining)):
            extension = {package: "2" for package, change in zip(remaining, choices) if change}
            if any((name, package) not in accepted for package in extension):
                require(not legal(name, {**upgrades, **extension}) or len(used | set(extension.items())) > budget,
                        f"{name} has a feasible extension that closes unaccepted risk")
    return selected


def failed_and_simultaneous(c):
    c.reset([deployment(name) for name in STACKS])
    c.release("heron", "client", "1", requires=[requirement("runtime", fixed="0!2.0")])
    c.release("heron", "client", "2", requires=[requirement("runtime", introduced="2.0.0")])
    c.release("heron", "runtime", "1")
    c.release("heron", "runtime", "2", requires=[requirement("client", introduced="0!2.0")])
    for package in PACKAGES:
        c.publish(finding("heron", f"Pair-{package}", package, 0, "2.0.0"))
    old = [pkg("heron", package, "0!1.0") for package in PACKAGES]
    for name in STACKS:
        c.scan(name, 0, old)
    accepted = {(name, "runtime") for name in STACKS} | {(STACKS[-1], "client")}
    for name, package in sorted(accepted):
        c.accept(name, f"Pair-{package}", 0, 9)
    running = {name: BASE for name in STACKS}
    equal(c.plan(1, 1), [], "one slot cannot fit a compatible set")
    check_plan(c.plan(2, 2), 2, running, accepted)
    first = c.plan(3, 3, key="failed-upgrades")
    check_plan(first, 3, running, accepted)
    for name in STACKS:
        equal(c.installed(name)["packages"], old, "asking for a plan does not apply it")
    c.summary(3, 6, risk=300)

    # No scanner report for this day models a failed deployment of the recommendation.
    again = check_plan(c.plan(4, 3), 3, running, accepted)
    equal([again[name] for name in STACKS[:2]], [UPGRADED, UPGRADED],
          "spare shared slots close both unaccepted exposures after a failed upgrade")
    c.scan(STACKS[0], 4, [pkg("heron", package, "2.0") for package in PACKAGES])
    running[STACKS[0]] = UPGRADED
    closing = check_plan(c.plan(5, 3), 3, running, accepted)
    equal(closing[STACKS[1]], UPGRADED, "accepted dependency still participates in required set")
    c.summary(5, 4, risk=150)
    equal(c.plan(3, 3, key="failed-upgrades"), first, "failed plan replay preserves exact recommendation")
    check_plan(c.plan(9, 3), 3, running, accepted)
    expired = check_plan(c.plan(10, 3), 3, running, set())
    equal([expired[name] for name in STACKS[1:]], [UPGRADED, UPGRADED],
          "spare shared slots close formerly accepted exposures after expiry")
