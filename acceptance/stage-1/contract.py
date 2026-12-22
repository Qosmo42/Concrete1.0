from client import advisory, advisory_record, deployment, equal, fixture, item, require


WEST = "Edge:West"
EAST = "edge.East"


def reset_and_permissions(c):
    c.expect("GET", "/health")
    c.reset()
    defaults = {**deployment(WEST, windows=(0, 3)), "packages": [], "last_scan_day": None}
    c.expect("GET", f"/deployments/{WEST}", caller="red", expected={"deployment": defaults})
    c.expect("GET", f"/deployments/{WEST}", caller="ops", expected={"deployment": defaults})
    c.expect("GET", f"/deployments/{WEST}", caller="blue", status=404, code="not_found")
    c.expect("GET", "/deployments/unknown", caller="ops", status=404, code="not_found")
    c.expect("GET", "/advisories/unknown", caller="ops", status=404, code="not_found")
    c.expect("GET", "/exposures", caller="blue", query={"deployment_id": WEST}, status=404, code="not_found")
    c.expect("GET", "/exposures", caller="ops", query={"deployment_id": "unknown"}, status=404, code="not_found")
    c.summary(0)

    matrix = (
        ("POST", "/releases", {"feed"}),
        ("POST", "/advisories", {"feed"}),
        ("POST", "/advisories/unknown/exploited", {"feed"}),
        ("POST", "/deployments/unknown/scans", {"scanner"}),
        ("POST", f"/deployments/{WEST}/changes", {"ops"}),
        ("POST", "/tokens", {"ops"}),
        ("POST", "/plans", {"ops"}),
        ("GET", f"/deployments/{WEST}", {"ops", "red", "blue"}),
        ("GET", "/exposures", {"ops", "red", "blue"}),
        ("GET", "/advisories/unknown", {"ops"}),
        ("GET", "/summary", {"ops"}),
    )
    for method, path, allowed in matrix:
        c.expect(method, path, status=401, code="unauthenticated")
        c.expect(method, path, token="unregistered-token", status=401, code="unauthenticated")
        for caller in {"ops", "feed", "scanner", "red", "blue"} - allowed:
            c.expect(method, path, caller=caller, status=403, code="forbidden")

    c.release("reset-check", "1.0.0", 4)
    c.scan(WEST, 4, [item("reset-check", "1.0.0")])
    valid = fixture()
    invalid = [
        {**valid, "extra": True},
        {**valid, "ops_token": ""},
        {**valid, "scanner_token": valid["feed_token"]},
        {**valid, "ops_token": valid["teams"][0]["token"]},
        {**valid, "teams": valid["teams"] + [valid["teams"][0]]},
        {**valid, "teams": [{"team_id": "bad id", "token": "new"}]},
        {**valid, "teams": [{**valid["teams"][0], "extra": 0}, valid["teams"][1]]},
        {**valid, "deployments": valid["deployments"] + [valid["deployments"][0]]},
    ]
    for patch in (
        {"team_id": "absent"}, {"criticality": 0}, {"criticality": 6}, {"criticality": True},
        {"windows": []}, {"windows": [3, 3]}, {"windows": [-1]}, {"windows": [7]},
        {"windows": [True]}, {"deployment_id": "a" * 65}, {"extra": 1},
    ):
        invalid.append({**valid, "deployments": [{**valid["deployments"][0], **patch}]})
    for body in invalid:
        c.invalid("POST", "/_test/reset", body=body)
    c.invalid("POST", "/_test/reset", raw=b'{"teams":')
    c.summary(4)
    c.expect("GET", f"/deployments/{WEST}", caller="red", expected={"deployment": {
        **defaults, "packages": [item("reset-check", "1.0.0")], "last_scan_day": 4,
    }})
    c.reset()
    c.summary(0)
    c.expect("GET", f"/deployments/{WEST}", caller="red", expected={"deployment": defaults})
    c.expect("POST", f"/deployments/{WEST}/scans", caller="scanner", status=409,
             code="unknown_release", body={"day": 0, "packages": [item("reset-check", "1.0.0")]})


def validation_and_clock(c):
    c.reset()
    release = {"day": 99, **item("valid-0", "1.0.0")}
    for value in (-1, True, "99", 99.0, None):
        c.invalid("POST", "/releases", caller="feed", body={**release, "day": value})
    for value in ("", "-a", "Abc", "has_dot", "x" * 65, "ümlaut", "abc\n"):
        c.invalid("POST", "/releases", caller="feed", body={**release, "package": value})
    for value in ("", "1.0", "1.0.0.0", "01.0.0", "1.-1.0", "1.0.0\n", "1.0.١",
                  "1000000000.0.0", 1, None):
        c.invalid("POST", "/releases", caller="feed", body={**release, "version": value})
    for body in ([], {"day": 99}, {**release, "extra": 1}):
        c.invalid("POST", "/releases", caller="feed", body=body)
    for raw in (b'{"day":', b'null', b'true', b''):
        c.invalid("POST", "/releases", caller="feed", raw=raw)
    for key in (None, "", "k" * 201):
        c.invalid("POST", "/releases", caller="feed", body=release, key=key)

    body = advisory("future:1", "not-yet-released", 75, 99)
    for patch in (
        {"advisory_id": ""}, {"advisory_id": "a" * 65}, {"advisory_id": "bad/id"},
        {"ranges": []}, {"ranges": [body["ranges"][0]] * 11},
        {"ranges": [{"introduced": "1.0.0", "fixed": "1.0.0"}]},
        {"ranges": [{"introduced": "1.10.0", "fixed": "1.9.0"}]},
        {"ranges": [{"introduced": "1.0.0"}]},
        {"ranges": [{"introduced": None, "fixed": "2.0.0", "extra": 1}]},
        {"ranges": [{"introduced": True, "fixed": None}]},
        {"ranges": [None]}, {"severity": -1}, {"severity": 101}, {"severity": True},
        {"likelihood": -1}, {"likelihood": 1001}, {"likelihood": 1.0},
    ):
        c.invalid("POST", "/advisories", caller="feed", body={**body, **patch})

    allowed = item("valid-0", "1.0.0")
    for packages in ([allowed, allowed], [{**allowed, "extra": 0}], [{"package": "valid-0"}], {}):
        c.invalid("POST", f"/deployments/{WEST}/scans", caller="scanner", body={"day": 99, "packages": packages})
    for patch in ({}, {"windows": [0, 0]}, {"windows": []}, {"windows": [7]},
                  {"criticality": 0}, {"criticality": 6}, {"criticality": 4.0},
                  {"criticality": 4, "extra": 0}):
        c.invalid("POST", f"/deployments/{WEST}/changes", caller="ops", body={"day": 99, **patch})
    for slots in (-1, 1001, True, 1.0, "1", None):
        c.invalid("POST", "/plans", caller="ops", body={"day": 99, "slots": slots})
    for query in ({"limit": 0}, {"limit": 501}, {"limit": "1.5"}, {"after": "onlyone"},
                  {"after": "a/b/c"}, {"after": "a/bad id"}, {"after": "/b"}, {"after": "x" * 65 + "/b"}):
        c.invalid("GET", "/exposures", caller="ops", query=query)

    c.expect("POST", f"/deployments/{WEST}/scans", caller="scanner",
             body={"day": 99, "packages": [allowed]}, status=409, code="unknown_release")
    c.summary(0)
    c.release("valid-0", "1.0.0", 1)
    c.release("a" * 64, "999999999.0.0", 1, key="k" * 200)
    c.expect("POST", "/releases", caller="feed", status=409, code="already_released",
             body={"day": 99, **allowed})
    c.summary(1)
    c.expect("POST", "/releases", caller="feed", status=409, code="stale_time", body={"day": 0, **allowed})
    c.expect("POST", f"/deployments/{WEST}/scans", caller="scanner", status=409, code="stale_time",
             body={"day": 0, "packages": [item("absent", "1.0.0")]})
    c.expect("POST", "/deployments/unknown/scans", caller="scanner", status=404, code="not_found", raw=b'{')
    c.expect("POST", "/advisories/unknown/exploited", caller="feed", status=404, code="not_found", raw=b'{')
    c.invalid("POST", "/releases", caller="feed", body={**release, "day": 0, "version": "bad"})
    c.publish(advisory("A" * 64, "not-yet-released", 0, 10**25, likelihood=1000))
    c.summary(10**25)


def exposure_lifecycle(c):
    c.reset()
    package = "range-probe"
    versions = ["1.8.0", "1.9.0", "1.10.0", "1.11.0", "2.0.0", "3.0.0"]
    for version in versions:
        c.release(package, version)
    c.release("a-first", "0.0.0")
    low = advisory("z.low", package, 39, 0, [{"introduced": None, "fixed": None}], likelihood=0)
    c.publish(low)
    c.scan(WEST, 1, [item(package, "1.9.0"), item("a-first", "0.0.0")],
           expected={"deployment": {
               **deployment(WEST, windows=(0, 3)), "last_scan_day": 1,
               "packages": [item("a-first", "0.0.0"), item(package, "1.9.0")],
           }})
    c.scan(EAST, 1, [item(package, "1.8.0")])
    high = advisory("A:high", package, 90, 2, [
        {"introduced": "1.9.0", "fixed": "1.10.0"},
        {"introduced": "1.11.0", "fixed": "2.0.0"},
        {"introduced": "3.0.0", "fixed": None},
    ])
    c.publish(high)
    med = advisory("B-medium", package, 70, 2)
    mid = advisory("M.mid", package, 40, 2)
    for body in (med, mid):
        c.publish(body)

    def exposure(dep, ad, version, opened, fix, exploited=False, overdue=False):
        return dict(deployment_id=dep, advisory_id=ad["advisory_id"], package=package, version=version,
                    opened_day=opened, fix_by=fix, exploited=exploited, overdue=overdue)

    western = [
        exposure(WEST, high, "1.9.0", 2, 9),
        exposure(WEST, med, "1.9.0", 2, 32),
        exposure(WEST, mid, "1.9.0", 2, 92),
        exposure(WEST, low, "1.9.0", 1, 181),
    ]
    eastern = [
        exposure(EAST, med, "1.8.0", 2, 32),
        exposure(EAST, mid, "1.8.0", 2, 92),
        exposure(EAST, low, "1.8.0", 1, 181),
    ]
    all_exposures = western + eastern
    equal(c.exposures(), {"exposures": all_exposures, "has_more": False}, "case-sensitive exposure order")
    equal(c.exposures(caller="red"), {"exposures": western, "has_more": False}, "team filtering")
    equal(c.exposures(caller="blue"), {"exposures": eastern, "has_more": False}, "other team filtering")
    equal(c.exposures(deployment_id=WEST), {"exposures": western, "has_more": False}, "deployment filtering")
    equal(c.exposures(limit=3), {"exposures": all_exposures[:3], "has_more": True}, "first page")
    equal(c.exposures(after=f"{WEST}/M.mid", limit=4),
          {"exposures": all_exposures[3:], "has_more": False}, "exact final page")
    equal(c.exposures(after=f"{WEST}/C.not-present", limit=1),
          {"exposures": western[2:3], "has_more": True}, "cursor between records")
    equal(c.exposures(caller="red", after=f"{WEST}/z.low", limit=1),
          {"exposures": [], "has_more": False}, "has_more is computed after team filtering")
    equal(c.exposures(limit=500), {"exposures": all_exposures, "has_more": False}, "max page size")

    c.summary(2, 7, risk=2 * (90 + 70 + 40 + 39) + 5 * (70 + 40 + 39))
    c.expect("POST", "/advisories", caller="feed", status=409, code="already_exists", body={**high, "day": 7})
    c.invalid("POST", "/advisories/A:high/exploited", caller="feed", body={"day": 6, "extra": True})
    c.expect("POST", "/advisories/A:high/exploited", caller="feed", body={"day": 9},
             expected={"advisory": advisory_record(high, 9)})
    c.expect("POST", "/advisories/A:high/exploited", caller="feed", body={"day": 10},
             status=409, code="already_exploited")
    c.expect("GET", "/advisories/A:high", caller="ops", expected={"advisory": advisory_record(high, 9)})
    c.summary(9, 7, exploited=1, risk=2 * (900 + 70 + 40 + 39) + 5 * (70 + 40 + 39))
    c.expect("POST", f"/deployments/{WEST}/changes", caller="ops", body={"day": 10, "criticality": 4, "windows": [1, 4]})
    changed = c.expect("GET", f"/deployments/{WEST}", caller="red").body["deployment"]
    equal(changed, {**deployment(WEST, criticality=4, windows=(1, 4)), "last_scan_day": 1,
                    "packages": [item("a-first", "0.0.0"), item(package, "1.9.0")]}, "change preserves scan")
    c.summary(10, 7, overdue=1, exploited=1, risk=4 * (4500 + 70 + 40 + 39) + 5 * (70 + 40 + 39))
    equal(c.exposures(deployment_id=WEST)["exposures"][0],
          exposure(WEST, high, "1.9.0", 2, 9, True, True), "criticality change preserves fix-by")
    c.scan(WEST, 11, [item(package, "1.10.0")])
    equal(c.exposures(deployment_id=WEST)["exposures"], [
        exposure(WEST, med, "1.10.0", 2, 32), exposure(WEST, mid, "1.10.0", 2, 92),
        exposure(WEST, low, "1.10.0", 1, 181),
    ], "fixed is exclusive and retained exposures preserve their age")
    c.scan(WEST, 12, [item(package, "1.11.0")])
    equal(c.exposures(deployment_id=WEST)["exposures"][0],
          exposure(WEST, high, "1.11.0", 12, 19, True), "reopened exposure has a new fix-by")
    c.scan(WEST, 13, [item(package, "3.0.0")])
    equal(c.exposures(deployment_id=WEST)["exposures"][0],
          exposure(WEST, high, "3.0.0", 12, 19, True), "going directly between vulnerable ranges preserves exposure")
    c.scan(WEST, 13, [], expected={"deployment": {
        **deployment(WEST, criticality=4, windows=(1, 4)), "last_scan_day": 13, "packages": [],
    }})
    equal(c.exposures(deployment_id=WEST), {"exposures": [], "has_more": False}, "empty scan closes every exposure")
    c.summary(13, 3, risk=5 * (70 + 40 + 39))


def risk_boundaries(c):
    c.reset()
    package = "threshold-check"
    c.release(package, "1.0.0")
    c.scan(WEST, 0, [item(package, "1.0.0")])
    thresholds = {0: 180, 39: 180, 40: 90, 69: 90, 70: 30, 89: 30, 90: 7, 100: 7}
    ids = {severity: f"Threshold-{severity:03}" for severity in thresholds}
    for severity, advisory_id in ids.items():
        ranges = [{"introduced": f"{n}.0.0", "fixed": f"{n + 1}.0.0"} for n in range(10)]
        c.publish(advisory(advisory_id, package, severity, 0, ranges, likelihood=1000))
    c.expect("POST", "/advisories/Threshold-000/exploited", caller="feed", body={"day": 0})
    for day in (7, 8, 30, 31, 90, 91, 180, 181):
        c.release("move-clock", f"0.0.{day}", day)
        overdue_count = sum(day > fix for fix in thresholds.values())
        risk = sum(2 * severity * (5 if day > fix else 1) for severity, fix in thresholds.items())
        c.summary(day, len(thresholds), overdue_count, exploited=1, risk=risk)
        records = {row["advisory_id"]: row for row in c.exposures()["exposures"]}
        for severity, fix in thresholds.items():
            row = records[ids[severity]]
            equal([row["opened_day"], row["fix_by"], row["exploited"], row["overdue"]],
                  [0, fix, severity == 0, day > fix], "severity boundary and strict overdue comparison")


def token_and_replay(c):
    c.reset()
    feed = "acceptance-feed-replacement"
    scanner = "acceptance-scanner-replacement"
    team = "acceptance-team-replacement"
    path = f"/deployments/{WEST}/scans"
    pending = {"day": 2, "packages": [item("event-stream", "2.0.0")]}
    original_error = c.expect("POST", path, caller="scanner", body=pending, key="denied",
                              status=409, code="unknown_release")
    c.release("event-stream", "1.0.0", 2, key="cross-caller")
    scan = c.scan(WEST, 2, [item("event-stream", "1.0.0")], key="cross-caller")
    draft = {"day": 2, **item("event-stream", "1.0.0")}
    rotations = (
        {"role": "feed", "token": feed, "day": 4},
        {"role": "scanner", "token": scanner, "day": 4},
        {"team_id": "red", "token": team, "day": 4},
    )
    for patch in (
        {"token": "unique"}, {"role": "ops", "token": "unique"},
        {"role": "team", "token": "unique"}, {"role": "feed", "team_id": "red", "token": "unique"},
        {"role": "feed", "token": ""}, {"role": "feed", "token": 55},
        {"role": "feed", "token": "unique", "extra": 1},
    ):
        c.invalid("POST", "/tokens", caller="ops", body={"day": 99, **patch})
    c.expect("POST", "/tokens", caller="ops", body={"day": 99, "team_id": "absent", "token": team},
             status=404, code="not_found")
    c.summary(2)
    for body in rotations:
        response = c.expect("POST", "/tokens", caller="ops", body=body)
        require(body["token"] not in str(response.body), "token rotation response divulged the token")
        if "team_id" in body:
            equal(response.body, {"token": {"team_id": "red", "day": 4}}, "team rotation response")
    c.expect("POST", "/tokens", caller="ops", body={"day": 99, "role": "feed", "token": scanner},
             status=409, code="token_taken")
    c.expect("POST", "/tokens", caller="ops", body={"day": 99, "role": "feed", "token": "acceptance-feed-initial"},
             status=409, code="token_taken")
    c.expect("POST", "/releases", caller="feed", body=draft, key="cross-caller", status=401, code="unauthenticated")
    c.expect("POST", path, caller="scanner", body=pending, key="denied", status=401, code="unauthenticated")
    c.expect("GET", f"/deployments/{WEST}", caller="red", status=401, code="unauthenticated")
    c.expect("GET", f"/deployments/{WEST}", token=team)
    c.expect("GET", f"/deployments/{EAST}", token=team, status=404, code="not_found")

    c.expect("POST", "/releases", token=feed, body=draft, key="cross-caller",
             status=201, expected={"release": draft})
    c.expect("POST", "/releases", token=feed, body={**pending["packages"][0], "day": 5}, status=201)
    replay = c.expect("POST", path, token=scanner, body=pending, key="denied",
                      status=409, code="unknown_release")
    equal(replay.result, original_error.result, "refusal replays after the missing release exists and day advances")
    replay = c.expect("POST", path, token=scanner,
                      body={"day": 2, "packages": [item("event-stream", "1.0.0")]}, key="cross-caller")
    equal(replay.result, scan.result, "scanner replay survives rotation")
    c.expect("POST", f"/deployments/{EAST}/scans", token=scanner, body=pending, key="denied",
             status=409, code="idempotency_key_reuse")
    c.expect("POST", path, token=scanner, body={**pending, "day": 1}, key="denied",
             status=409, code="idempotency_key_reuse")
    c.expect("POST", "/deployments/unknown/scans", token=scanner, body=pending, key="denied",
             status=404, code="not_found")
    c.invalid("POST", path, token=scanner, body={**pending, "extra": True}, key="denied")
    c.expect("POST", path, token=scanner, body=pending, status=409, code="stale_time")
    c.expect("POST", path, token=scanner, body={**pending, "day": 5})
    c.summary(5)
    plan = {"day": 5, "slots": 0}
    first = c.expect("POST", "/plans", caller="ops", body=plan, status=201,
                     expected={"plan": {**plan, "upgrades": []}}, key="make-plan")
    c.expect("POST", "/plans", caller="ops", body=plan, status=409, code="already_planned")
    c.expect("POST", f"/deployments/{WEST}/changes", caller="ops", body={"day": 6, "criticality": 1})
    equal(c.expect("POST", "/plans", caller="ops", body=plan, key="make-plan", status=201).result,
          first.result, "plan repeat returns past response without moving the clock")
    c.summary(6)
    c.reset()
    c.expect("GET", f"/deployments/{WEST}", caller="red")
    c.expect("GET", f"/deployments/{WEST}", token=team, status=401, code="unauthenticated")
    c.release("different-after-reset", "0.0.0", key="cross-caller")
    c.expect("POST", "/plans", caller="ops", body=plan, status=201)


def plan_invariants(c):
    fleet = [
        deployment("awaiting", windows=(5,)),
        deployment("open-a", windows=(4,)),
        deployment("open-b", windows=(4,)),
    ]
    c.reset(fleet)
    for package, versions in (
        ("patchable", ["1.0.0", "1.9.0", "1.10.0", "2.0.0", "2.1.0"]),
        ("trapped", ["0.0.0", "1.0.0"]),
        ("quiet", ["1.0.0", "1.1.0"]),
    ):
        for version in versions:
            c.release(package, version)
    for name, package, ranges in (
        ("A", "patchable", [{"introduced": None, "fixed": "1.10.0"}]),
        ("B", "patchable", [{"introduced": "1.0.0", "fixed": "2.0.0"}]),
        ("C", "trapped", [{"introduced": None, "fixed": None}]),
    ):
        c.publish(advisory(name, package, 20, 0, ranges))
    installed = [item("patchable", "1.9.0"), item("quiet", "1.0.0"), item("trapped", "0.0.0")]
    for dep in fleet:
        c.scan(dep["deployment_id"], 0, installed)
    before = {dep["deployment_id"]: c.expect("GET", "/deployments/" + dep["deployment_id"], caller="ops").body
              for dep in fleet}
    exposure_before = c.exposures()
    c.expect("POST", "/plans", caller="ops", status=201, body={"day": 3, "slots": 1000},
             expected={"plan": {"day": 3, "slots": 1000, "upgrades": []}})

    def verify_plan(day, slots, eligible):
        response = c.expect("POST", "/plans", caller="ops", body={"day": day, "slots": slots}, status=201)
        plan = response.body["plan"]
        equal(sorted(plan), ["day", "slots", "upgrades"], "plan fields")
        equal([plan["day"], plan["slots"]], [day, slots], "plan echoes inputs")
        upgrades = plan["upgrades"]
        require(isinstance(upgrades, list) and len(upgrades) <= slots, "plan age or capacity violation")
        released_newer = {"patchable": {"1.10.0", "2.0.0", "2.1.0"}, "trapped": {"1.0.0"}, "quiet": {"1.1.0"}}
        selected = set()
        for upgrade in upgrades:
            equal(sorted(upgrade), ["deployment_id", "package", "version"], "upgrade fields")
            dep, pkg = upgrade["deployment_id"], upgrade["package"]
            require(dep in eligible, "upgrade scheduled outside deployment window")
            require(upgrade["version"] in released_newer.get(pkg, set()),
                    "upgrade uses unreleased, non-increasing, or uninstalled package/version")
            require((dep, pkg) not in selected, "more than one upgrade for a deployment and package")
            selected.add((dep, pkg))
        if len(upgrades) < slots:
            require({(dep, "patchable") for dep in eligible} <= selected,
                    "underfilled plan omitted an upgrade pair that can close an exposure")
        return upgrades

    upgrades = verify_plan(4, 1000, {"open-a", "open-b"})
    verify_plan(5, 1, {"awaiting"})
    for dep, initial in before.items():
        equal(c.expect("GET", "/deployments/" + dep, caller="ops").body, initial,
              "planning may not mutate installed software or scans")
    equal(c.exposures(), exposure_before, "planning may not close exposures")
    dep = next(change["deployment_id"] for change in upgrades if change["package"] == "patchable")
    action = [change for change in upgrades if change["deployment_id"] == dep]
    updated = {entry["package"]: entry["version"] for entry in installed}
    updated.update({change["package"]: change["version"] for change in action})
    c.scan(dep, 5, [item(package, version) for package, version in updated.items()])
    expected_ids = ["C"] if updated["patchable"] in ("2.0.0", "2.1.0") else ["B", "C"]
    equal([row["advisory_id"] for row in c.exposures(deployment_id=dep)["exposures"]],
          expected_ids, "scan, rather than plan, applies upgrades")
    c.expect("POST", "/deployments/awaiting/changes", caller="ops", body={"day": 6, "windows": [6]})
    verify_plan(6, 1000, {"awaiting"})
