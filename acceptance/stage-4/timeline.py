from stage4_client import deployment, equal, exposure_ids, finding, parallel_calls, pkg, require

EARLY = "Scan.A"
OTHER = "scan.B"
ADVISORY = "Scan.History"
ROOT = pkg("wren", "gateway", "1.0.0")
OLD = pkg("wren", "parcel", "1.0.0+initial")
MID = pkg("wren", "parcel", "1.0.0+middle")
NEW = pkg("wren", "parcel", "1.0.0+later")
SAFE = pkg("wren", "parcel", "2.0.0")


def seed(c):
    c.reset([deployment(EARLY), deployment(OTHER, "blue", 5)])
    c.release("wren", "parcel", "1.0.0+feed")
    c.release("wren", "parcel", "2.0.0")
    c.release("wren", "gateway", "1.0.0",
              requires=[{"package": "parcel", "range": {"introduced": None, "fixed": None}}])
    c.publish(finding("wren", ADVISORY, "parcel", 0, "2.0.0", severity=70))
    c.scan(EARLY, 2, [OLD])
    c.scan(OTHER, 2, [OLD])
    c.scan(EARLY, 23, [ROOT, NEW])
    c.release("plain", "clock", "1.0.0", day=25)


def scans_and_knowledge(c):
    seed(c)
    c.at(12, 2, risk=490, known=22)
    c.at(25, 2, risk=490)
    unavailable = pkg("wren", "unavailable", "1.0.0")
    c.scan(EARLY, 10, [unavailable], status=409, code="stale_time")
    c.scan(EARLY, 11, [unavailable], status=409, code="unknown_release")
    reject = c.scan(EARLY, 10, [SAFE], key="late-15", status=409, code="stale_time")
    first = c.scan(EARLY, 11, [SAFE], key="late-14")
    c.summary(25, 2, risk=490)
    equal(c.installed(EARLY)["last_scan_day"], 23, "late scan cannot lower last_scan_day")
    equal(c.installed(EARLY)["packages"], [ROOT, NEW], "late scan cannot replace later scan")
    equal(c.deployment_at(EARLY, 12)["packages"], [SAFE], "late scan changes earlier installed state")
    equal(c.deployment_at(EARLY, 12)["last_scan_day"], 11, "historical latest scan day")
    c.at(10, 2, risk=490)
    c.at(12, 1, risk=350)
    c.at(12, 1, risk=350, known=25)
    c.at(12, 2, risk=490, known=24)
    c.at(12, 2, risk=490, known=22)
    c.at(12, 2, risk=490, known=12)
    now = c.exposures(deployment_id=EARLY)["exposures"][0]
    equal([now["opened_day"], now["fix_by"], now["version"], now["via"]],
          [23, 53, NEW["version"], ["gateway"]], "late fixed interval reopens at next vulnerable scan")
    early = c.exposures(as_of=12, known=22, limit=1)
    equal([exposure_ids(early), early["has_more"]], [[(EARLY, ADVISORY)], True],
          "known view orders before pagination")
    equal([early["exposures"][0]["version"], early["exposures"][0]["via"]],
          [OLD["version"], ["parcel"]], "known view preserves old version and roots")
    tail = c.exposures(as_of=12, known=24, ecosystem="wren", after=f"{EARLY}/{ADVISORY}", limit=1)
    equal([exposure_ids(tail), tail["has_more"]], [[(OTHER, ADVISORY)], False], "known cursor and ecosystem")
    equal(c.exposures(caller="red", as_of=12, known=25), {"exposures": [], "has_more": False},
          "team filtering after knowledge reconstruction")
    c.expect("GET", "/exposures", caller="red",
             query={"deployment_id": OTHER, "as_of": 12, "known": 25}, status=404, code="not_found")
    for path in ("/summary", "/exposures"):
        for q in ({"known": 25}, {"as_of": 12, "known": 11}, {"as_of": 12, "known": 26},
                  {"as_of": 12, "known": ""}, {"as_of": 12, "known": True},
                  {"as_of": 12, "known": "12.0"}, {"as_of": 26, "known": 25}):
            c.invalid("GET", path, caller="ops", query=q)
    c.expect("GET", "/summary", caller="red", query={"as_of": -1, "known": -2},
             status=403, code="forbidden")
    c.expect("GET", "/deployments/no.such.id", caller="red", query={"as_of": -1},
             status=404, code="not_found")
    c.expect("POST", f"/deployments/{EARLY}/changes", caller="ops", body={"day": 11, "criticality": 4},
             status=409, code="stale_time")
    c.scan(EARLY, 11, [ROOT, MID])
    c.at(12, 2, risk=490)
    now = c.exposures(deployment_id=EARLY)["exposures"][0]
    equal([now["opened_day"], now["fix_by"], now["version"], now["via"]],
          [11, 41, NEW["version"], ["gateway"]], "later accepted scan wins and preserves same-day reopen")
    reconstructed = c.exposures(as_of=12, known=25, deployment_id=EARLY)["exposures"][0]
    equal([reconstructed["opened_day"], reconstructed["version"], reconstructed["via"]],
          [11, MID["version"], ["gateway"]], "last same-day scan is effective in latest knowledge")
    c.at(12, 2, risk=490, known=24)
    c.release("plain", "clock", "2.0.0", day=26)
    c.scan(EARLY, 11, [SAFE], key="late-14", expected=first.body)
    c.scan(EARLY, 10, [SAFE], key="late-15", status=409, expected=reject.body)
    c.at(12, 2, risk=490, known=25)


def late_scan_race(c):
    seed(c)
    before = c.exposures(as_of=12, known=25, deployment_id=EARLY)
    past = c.exposures(as_of=12, known=24)
    absent = {"exposures": [], "has_more": False}

    def observe(index):
        if index < 10:
            return c.scan(EARLY, 11, [SAFE], key="shared-late-scan").result
        if index % 2:
            observed = c.exposures(as_of=12, known=25, deployment_id=EARLY)
            require(observed in (before, absent), "latest knowledge must see complete before or after state")
        else:
            equal(c.exposures(as_of=12, known=24), past, "first higher-day cutoff remains fixed")

    replies = parallel_calls(50, observe)[:10]
    equal(replies, [replies[0]] * 10, "concurrent late retries yield one original status/body")
    equal(c.exposures(as_of=12, known=25, deployment_id=EARLY), absent, "late write committed")
    equal(c.exposures(as_of=12, known=24), past, "old knowledge survives late write")
    c.summary(25, 2, risk=490)
