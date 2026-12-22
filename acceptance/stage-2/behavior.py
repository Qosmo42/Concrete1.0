import re
from collections import Counter

from common import TOKENS, deployment, equal, finding, fixture, parallel_calls, pkg, require


def inherited_and_auth(c):
    c.reset()
    allowed = {
        ("POST", "/releases"): ("feed",),
        ("POST", "/advisories"): ("feed",),
        ("POST", "/advisories/A/exploited"): ("feed",),
        ("POST", "/deployments/Edge:West/scans"): ("scanner",),
        ("POST", "/deployments/Edge:West/changes"): ("ops",),
        ("POST", "/yanks"): ("feed",),
        ("POST", "/freezes"): ("ops", "red", "blue"),
        ("POST", "/plans"): ("ops",),
        ("POST", "/tokens"): ("ops",),
        ("GET", "/advisories/A"): ("ops",),
        ("GET", "/summary"): ("ops",),
        ("GET", "/exposures"): ("ops", "red", "blue"),
        ("GET", "/deployments/Edge:West"): ("ops", "red", "blue"),
    }
    for (method, path), roles in allowed.items():
        c.expect(method, path, status=401, code="unauthenticated")
        c.expect(method, path, token="wrong-secret", status=401, code="unauthenticated")
        for role in sorted(TOKENS.keys() - set(roles)):
            c.expect(method, path, caller=role, status=403, code="forbidden", raw=b'{')
    c.expect("GET", "/health")
    c.expect("GET", "/deployments/Edge:West", caller="blue", status=404, code="not_found")
    c.expect("GET", "/deployments/unknown", caller="ops", status=404, code="not_found")
    c.expect("POST", "/deployments/unknown/scans", caller="scanner", status=404, code="not_found", raw=b'{')
    c.expect("POST", "/advisories/unknown/exploited", caller="feed", status=404, code="not_found", raw=b'{')
    c.expect("GET", "/exposures", caller="blue", query={"deployment_id": "Edge:West"}, status=404, code="not_found")
    c.expect("GET", "/exposures", caller="ops", query={"deployment_id": "unknown"}, status=404, code="not_found")
    for query in ({"limit": 0}, {"limit": 501}, {"limit": "1.5"}, {"after": "once"}, {"after": "a/b/c"}):
        c.invalid("GET", "/exposures", query=query, caller="ops")
    c.expect("GET", "/deployments/Edge:West", caller="red", expected={"deployment": {
        **deployment("Edge:West", windows=(0, 3)), "packages": [], "last_scan_day": None,
    }})
    c.release("plain", "stock", "1.0.0", 4, key="legacy-key", explicit=False)
    c.scan("Edge:West", 4, [pkg("plain", "stock", "1.0.0")])
    valid = fixture()
    for patch in (
        {"ops_token": ""}, {"scanner_token": valid["feed_token"]}, {"extra": 1},
        {"teams": valid["teams"] + [valid["teams"][0]]},
        {"teams": [{**valid["teams"][0], "unknown": 0}, valid["teams"][1]]},
        {"deployments": valid["deployments"] + [valid["deployments"][0]]},
    ):
        c.invalid("POST", "/_test/reset", body={**valid, **patch})
    for patch in (
        {"windows": []}, {"windows": [0, 0]}, {"windows": [7]}, {"windows": [True]}, {"criticality": 0},
        {"criticality": True}, {"team_id": "absent"}, {"deployment_id": "a" * 65}, {"extra": 1},
    ):
        c.invalid("POST", "/_test/reset", body={**valid, "deployments": [{**valid["deployments"][0], **patch}]})
    c.invalid("POST", "/_test/reset", raw=b'{"teams":')
    c.summary(4)
    equal(c.installed("Edge:West")["packages"], [pkg("plain", "stock", "1.0.0")], "invalid reset preserves fleet")
    body = {"day": 4, "package": "stock", "version": "1.0.0"}
    for patch in ({"day": True}, {"day": -1}, {"day": 4.0}, {"package": "Bad"}, {"package": "p" * 65},
                  {"extra": "no"}):
        c.invalid("POST", "/releases", caller="feed", body={**body, **patch}, key="legacy-key")
    for key in (None, "", "k" * 201):
        c.invalid("POST", "/releases", caller="feed", body=body, key=key)
    c.expect("POST", "/releases", caller="feed", body={**body, "day": 0}, key="legacy-key", status=409,
             code="idempotency_key_reuse")
    c.expect("POST", "/releases", caller="feed", body={**body, "day": 0}, status=409, code="stale_time")
    c.expect("POST", "/releases", caller="feed", body={**body, "day": 99}, status=409, code="already_released")
    c.expect("POST", "/deployments/Edge:West/scans", caller="scanner",
             body={"day": 0, "packages": [pkg("plain", "absent", "1.0.0")]}, status=409, code="stale_time")
    c.summary(4)
    c.release("plain", "k" * 64, "0.0.0", 4, key="k" * 200)
    draft = finding("plain", "Bad-Finding", "stock", 99, "2.0.0")
    for patch in ({"severity": -1}, {"severity": 101}, {"severity": True}, {"likelihood": -1},
                  {"likelihood": 1001}, {"ranges": []}, {"ranges": draft["ranges"] * 11},
                  {"ranges": [{"introduced": None}]}, {"advisory_id": "bad id"}, {"extra": 0}):
        c.invalid("POST", "/advisories", caller="feed", body={**draft, **patch})
    for patch in ({}, {"criticality": 6}, {"windows": [1, 1]}, {"windows": [0], "extra": 0}):
        c.invalid("POST", "/deployments/Edge:West/changes", caller="ops", body={"day": 4, **patch})
    for slots in (-1, 1001, True, 1.0):
        c.invalid("POST", "/plans", caller="ops", body={"day": 5, "slots": slots})
    equal(c.plan(4, 0), [], "zero slots")
    c.expect("POST", "/plans", caller="ops", body={"day": 4, "slots": 0}, status=409, code="already_planned")
    for patch in ({"role": "ops"}, {"role": "feed", "team_id": "red"}, {"team_id": "red", "token": ""},
                  {"role": "feed", "extra": 0}):
        c.invalid("POST", "/tokens", caller="ops", body={"day": 5, "token": "ops-requested", **patch})
    c.expect("POST", "/tokens", caller="ops", status=404, code="not_found",
             body={"day": 5, "team_id": "missing", "token": "unknown-team-token"})
    c.expect("POST", "/tokens", caller="ops", status=409, code="token_taken",
             body={"day": 5, "role": "feed", "token": TOKENS["scanner"]})
    c.expect("POST", "/tokens", caller="ops", body={"day": 5, "role": "feed", "token": "new-feed-stage-two"})
    c.expect("POST", "/releases", caller="feed", body=body, key="legacy-key", status=401, code="unauthenticated")
    c.expect("POST", "/releases", token="new-feed-stage-two", body=body, key="legacy-key", status=201,
             expected={"release": {**body, "ecosystem": "plain"}})
    c.expect("POST", "/tokens", caller="ops", status=409, code="token_taken",
             body={"day": 9, "role": "feed", "token": TOKENS["feed"]})
    c.summary(5)
    c.reset()
    c.summary(0)
    c.release("plain", "stock", "1.0.0", 0, key="legacy-key")
    c.release("plain", "large-clock", "0.0.0", 10**25)
    c.summary(10**25)


def risk_boundaries(c):
    name = "risk-boundary"
    dep = "Risk.Node"
    c.reset([deployment(dep)])
    c.release("heron", name, "1")
    c.release("heron", name, "2")
    c.scan(dep, 0, [pkg("heron", name, "0!1.0.0")])
    delays = ((0, 180), (39, 180), (40, 90), (69, 90), (70, 30), (89, 30), (90, 7), (100, 7))
    for severity, _ in delays:
        body = finding("heron", f"Risk-{severity}", name, 0, "2", severity=severity)
        body["likelihood"] = 0
        c.publish(body)
    c.expect("POST", "/advisories/Risk-100/exploited", caller="feed", body={"day": 0})
    for day in (7, 8, 30, 31, 90, 91, 180, 181):
        c.release("plain", "clock-only", f"0.0.{day}", day)
        overdue = sum(day > delay for _, delay in delays)
        risk = sum(2 * severity * (5 if day > delay else 1) * (10 if severity == 100 else 1)
                   for severity, delay in delays)
        c.summary(day, count=8, overdue=overdue, exploited=1, risk=risk)
        results = {row["advisory_id"]: row for row in c.exposures()["exposures"]}
        for severity, delay in delays:
            row = results[f"Risk-{severity}"]
            equal([row["opened_day"], row["fix_by"], row["overdue"], row["version"]],
                  [0, delay, day > delay, "0!1.0.0"], "risk deadline and spelling")
    c.scan(dep, 181, [pkg("heron", name, "2.0")])
    c.summary(181)
    c.scan(dep, 182, [pkg("heron", name, "1.0")])
    results = {row["advisory_id"]: row for row in c.exposures()["exposures"]}
    for severity, delay in delays:
        row = results[f"Risk-{severity}"]
        equal([row["opened_day"], row["fix_by"], row["exploited"], row["overdue"], row["version"]],
              [182, 182 + delay, severity == 100, False, "1.0"], "a reopened exposure receives a new deadline")


def released_two(ecosystem, text):
    """Match the unique target used in the plan fixtures, including its legal aliases."""
    if not isinstance(text, str) or len(text) > 64:
        return False
    patterns = {
        "plain": r"2\.0\.0",
        "heron": r"(?:0!)?2(?:\.0){0,4}",
        "wren": r"2\.0\.0(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?",
        "crane": r"0{0,8}2(?:-0{1,9})?|0:0{0,8}2(?:-0{1,9})?",
    }
    return re.fullmatch(patterns[ecosystem], text) is not None


def plan_cases(c):
    fleet = [deployment("H.one"), deployment("H.two"), deployment("H.three"), deployment("H.held", "blue"),
             deployment("P.one"), deployment("P.two"), deployment("C.one"), deployment("W.one"),
             deployment("Y.one"), deployment("NoWindow", windows=(6,))]
    c.reset(fleet)
    definitions = {
        "heron": ("1", "2.0"), "wren": ("1.0.0+source", "2.0.0+shipped"),
        "crane": ("1", "2"), "plain": ("1.0.0", "2.0.0"),
    }
    for e, (old, new) in definitions.items():
        c.release(e, "shared", old)
        c.release(e, "shared", new)
        c.publish(finding(e, "Patch-" + e, "shared", 0, new))
    c.release("heron", "blocked", "1")
    c.release("heron", "blocked", "2.0")
    c.publish(finding("heron", "Patch-yanked", "blocked", 0, "2"))
    c.expect("POST", "/yanks", caller="feed", body={**pkg("heron", "blocked", "0!2.0.0"), "day": 0})
    installed = {}
    for obj in fleet:
        name = obj["deployment_id"]
        e = {"H": "heron", "P": "plain", "C": "crane", "W": "wren"}.get(name[0], "heron")
        installed[name] = pkg(e, "blocked" if name == "Y.one" else "shared", definitions[e][0])
        c.scan(name, 0, [installed[name]])
    for body in (
        {"deployment_id": "H.one", "from": 0, "until": 2, "day": 1},
        {"deployment_id": "H.one", "from": 4, "until": 3, "day": 1},
        {"deployment_id": "H.one", "from": True, "until": 3, "day": 1},
        {"deployment_id": "H.one", "from": 1, "until": 3.0, "day": 1},
        {"deployment_id": "H.one", "from": 1, "until": 3, "day": 1, "extra": 1},
        {"deployment_id": "not valid", "from": 1, "until": 3, "day": 1},
    ):
        c.invalid("POST", "/freezes", caller="ops", body=body)
    absent = {"deployment_id": "missing", "from": 1, "until": 3, "day": 1}
    c.expect("POST", "/freezes", caller="ops", body=absent, status=404, code="not_found")
    hidden = {**absent, "deployment_id": "H.held"}
    c.expect("POST", "/freezes", caller="red", body=hidden, status=404, code="not_found")
    c.invalid("POST", "/freezes", caller="blue", body=hidden, key=None)
    c.freeze("H.held", 2, 3, 1, caller="blue", key="team-freeze")
    c.freeze("H.held", 3, 4, 1)
    c.freeze("W.one", 2, 2, 1)
    c.freeze("P.two", 1, 3, 1, caller="red", key="team-freeze")

    def verify(day, slots, eligible, key):
        plan = c.plan(day, slots, key=key)
        seen = set()
        groups = set()
        for row in plan:
            equal(sorted(row), ["deployment_id", "ecosystem", "package", "version"], "upgrade fields")
            name = row["deployment_id"]
            require(name in eligible, f"ineligible deployment in plan for day {day}")
            old = installed[name]
            e = row["ecosystem"]
            equal((e, row["package"]), (old["ecosystem"], old["package"]), "upgrade uses installed package identity")
            require(released_two(e, row["version"]), "upgrade version is the released newer version")
            require(name not in seen, "at most one upgrade per deployment and package")
            seen.add(name)
            groups.add((e, row["package"], name if e == "plain" else 2))
        require(len(groups) <= slots, "grouped slot budget")
        if len(groups) < slots:
            equal(sorted(seen), sorted(eligible), "spare slots require every remaining feasible exposure closure")
        return plan

    early = {"H.one", "H.two", "H.three", "P.one", "C.one"}
    plan = verify(2, 4, early, "underfilled")
    equal(len(plan), 5, "three heron deployments share a slot")
    verify(3, 2, early | {"W.one"}, "saturated")
    verify(4, 7, early | {"W.one", "P.two"}, "inclusive-last-day")
    verify(5, 7, early | {"W.one", "P.two", "H.held"}, "after-freeze")
    for name, original in installed.items():
        equal(c.installed(name)["packages"], [original], "planning preserves scans")
    row = next(entry for entry in plan if entry["deployment_id"] == "H.one")
    c.scan("H.one", 5, [{key: value for key, value in row.items() if key != "deployment_id"}])
    equal(c.exposures(deployment_id="H.one"), {"exposures": [], "has_more": False},
          "scan applies the plan and closes exposure")
    c.freeze("H.held", 2, 3, 1, caller="blue", key="team-freeze")
    c.expect("POST", "/freezes", caller="blue", body={"deployment_id": "H.held", "from": 2, "until": 4, "day": 1},
             key="team-freeze", status=409, code="idempotency_key_reuse")
    c.expect("POST", "/deployments/NoWindow/changes", caller="ops", body={"day": 7, "windows": [0]})
    verify(7, 8, (early - {"H.one"}) | {"W.one", "P.two", "H.held", "NoWindow"}, "changed-window")


def races(c):
    dep = "Race.Node"
    c.reset([deployment(dep)])
    release = {**pkg("heron", "race-check", "1"), "day": 0}
    replies = parallel_calls(50, lambda _: c.request("POST", "/releases", caller="feed", body=release, key="first"))
    for reply in replies:
        equal(reply.result, (201, {"release": release}), "concurrent identical release retries")
    c.release("heron", "race-check", "2.0")
    c.scan(dep, 0, [pkg("heron", "race-check", "1.0")])
    c.publish(finding("heron", "Race-Finding", "race-check", 0, "2"))
    plan_body = {"day": 31, "slots": 3}
    sides = parallel_calls(50, lambda index: (
        c.request("POST", "/plans", caller="ops", body=plan_body) if index < 12
        else c.request("GET", "/summary", caller="ops") if index < 40
        else c.request("GET", "/exposures", caller="red")
    ))
    equal(Counter(reply.status for reply in sides[:12]), {201: 1, 409: 11}, "concurrent plan creation")
    for reply in sides[:12]:
        if reply.status == 409:
            equal(reply.body["error"]["code"], "already_planned", "race plan refusal")
        else:
            plan = reply.body["plan"]
            equal([plan["day"], plan["slots"], len(plan["upgrades"])], [31, 3, 1], "winning plan survives race")
            row = plan["upgrades"][0]
            equal([row["deployment_id"], row["ecosystem"], row["package"]],
                  [dep, "heron", "race-check"], "race plan upgrade target")
            require(released_two("heron", row["version"]), "race plan version is released")
    for reply in sides[12:40]:
        equal(reply.status, 200, "summary during writes")
        before = dict(day=0, open_exposures=1, overdue=0, exploited_open=0, risk=150)
        after = dict(day=31, open_exposures=1, overdue=1, exploited_open=0, risk=750)
        require(reply.body in (before, after), "a concurrent summary must represent one consistent state")
    for reply in sides[40:]:
        row = reply.body["exposures"][0]
        equal([reply.status, row["opened_day"], row["fix_by"], row["version"]], [200, 0, 30, "1.0"],
              "exposure reads during plan creation preserve scan")
    c.summary(31, 1, overdue=1, risk=750)
    equal(c.installed(dep)["packages"], [pkg("heron", "race-check", "1.0")], "racing plan never applies scans")
