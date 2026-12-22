from common import advisory_record, deployment, equal, exposure_ids, finding, pkg


DEP = "Version.Node"
PACKAGE = "common-name"


def aliases_and_yanks(c):
    c.reset([deployment(DEP), deployment("Blue.Node", "blue")])
    originals = {"plain": "1.2.0", "heron": "2.0", "crane": "1.02-00", "wren": "1.2.0+build.00"}
    aliases = {"plain": "1.2.0", "heron": "0!2.0.0", "crane": "1.2", "wren": "1.2.0+other"}
    for ecosystem, version in originals.items():
        c.release(ecosystem, PACKAGE, version, explicit=(ecosystem != "plain"))
        if ecosystem != "plain":
            c.expect("POST", "/releases", caller="feed", body={**pkg(ecosystem, PACKAGE, aliases[ecosystem]), "day": 4},
                     status=409, code="already_released")
    c.summary(0)
    for e, fixed in (("plain", "1.3.0"), ("heron", "2.1"), ("crane", "1.3"), ("wren", "1.3.0")):
        c.release(e, PACKAGE, fixed)
        body = finding(e, "A-" + e, PACKAGE, 0, fixed)
        if e == "plain":
            omitted = {k: v for k, v in body.items() if k != "ecosystem"}
            c.expect("POST", "/advisories", caller="feed", body=omitted, status=201,
                     expected={"advisory": advisory_record(body)})
        else:
            c.publish(body)
    scans = [pkg(e, PACKAGE, aliases[e]) for e in ("wren", "plain", "heron", "crane")]
    scans[1] = {k: v for k, v in scans[1].items() if k != "ecosystem"}
    c.scan(DEP, 1, scans)
    equal(c.installed(DEP, caller="red")["packages"],
          [pkg(e, PACKAGE, aliases[e]) for e in ("crane", "heron", "plain", "wren")],
          "ecosystem isolation, default plain and scan spelling")
    c.scan("Blue.Node", 1, [pkg("heron", PACKAGE, aliases["heron"])])
    c.summary(1, 5, risk=2 * 75 * 5)
    equal(exposure_ids(c.exposures(caller="red")), [(DEP, f"A-{e}") for e in ("crane", "heron", "plain", "wren")],
          "team exposure scope and order")
    selected = c.exposures(ecosystem="heron", limit=1)
    equal([selected["has_more"], exposure_ids(selected)], [True, [("Blue.Node", "A-heron")]], "filtered first page")
    equal(exposure_ids(c.exposures(ecosystem="heron", limit=1, after="Blue.Node/A-heron")),
          [(DEP, "A-heron")], "filtered continuation")
    equal(c.exposures(ecosystem="crane", after=f"{DEP}/A-crane"), {"exposures": [], "has_more": False},
          "pagination computes has_more after ecosystem filtering")
    for e, version in aliases.items():
        row = c.exposures(deployment_id=DEP, ecosystem=e)["exposures"][0]
        equal([row["ecosystem"], row["package"], row["version"], row["opened_day"], row["fix_by"]],
              [e, PACKAGE, version, 1, 31], "exposure preserves scanner spelling and age")
    c.expect("GET", f"/deployments/{DEP}", caller="blue", status=404, code="not_found")
    c.expect("GET", "/exposures", caller="blue", query={"deployment_id": DEP, "ecosystem": "heron"},
             status=404, code="not_found")
    c.invalid("GET", "/exposures", caller="ops", query={"ecosystem": "Heron"})
    c.invalid("GET", "/exposures", caller="ops", query={"ecosystem": ""})

    yanked = {**pkg("heron", PACKAGE, "0!2.1.0"), "day": 2}
    expected = {"yank": {**pkg("heron", PACKAGE, "2.1"), "day": 2}}
    c.expect("POST", "/yanks", caller="feed", body=yanked, expected=expected, key="same-yank")
    c.expect("POST", "/yanks", caller="feed", body={**pkg("heron", PACKAGE, "2.1"), "day": 3},
             status=409, code="already_yanked")
    c.expect("POST", "/yanks", caller="feed", body={**pkg("heron", PACKAGE, "2.2"), "day": 9},
             status=409, code="unknown_release")
    c.expect("POST", "/yanks", caller="feed", body={**yanked, "version": "2.1"}, key="same-yank",
             status=409, code="idempotency_key_reuse")
    c.expect("POST", "/yanks", caller="feed", body={**pkg("plain", PACKAGE, "1.3.0"), "day": 2},
             key=None, status=422, code="validation_failed")
    c.expect("POST", "/yanks", caller="feed", body={"package": PACKAGE, "version": "1.3.0", "day": 2},
             expected={"yank": {**pkg("plain", PACKAGE, "1.3.0"), "day": 2}})
    c.summary(2, 5, risk=750)
    c.scan(DEP, 3, [pkg("heron", PACKAGE, "0!2.1.0"), *scans[:2], scans[-1]])
    equal(c.exposures(deployment_id=DEP, ecosystem="heron"), {"exposures": [], "has_more": False},
          "scanner may report a yanked release and close an exposure")
    c.expect("POST", "/yanks", caller="feed", body=yanked, expected=expected, key="same-yank")
    c.expect("POST", "/advisories/A-wren/exploited", caller="feed", body={"day": 31})
    c.summary(31, 4, exploited=1, risk=2 * 75 * (3 + 10))
    c.expect("POST", f"/deployments/{DEP}/changes", caller="ops", body={"day": 32, "criticality": 5})
    c.summary(32, 4, overdue=4, exploited=1, risk=75 * 5 * (2 + 5 * (2 + 10)))
    c.scan(DEP, 32, [])
    c.summary(32, 1, overdue=1, risk=2 * 75 * 5)


def version_order(c):
    c.reset([deployment(DEP)])
    ordered = {
        "plain": [("1.9.9", "1.10.0"), ("1.0.9", "1.1.0")],
        "wren": [
            ("2.1.0-rc.2", "2.1.0-rc.10"), ("2.1.0-A", "2.1.0-a"),
            ("2.1.0-z", "2.1.0-1"), ("2.1.0-rc", "2.1.0-rc.0"),
            ("2.1.0-rc.9+new.00", "2.1.0+old.01"),
            ("2.1.9+abc", "2.10.0-zzz"),
        ],
        "heron": [
            ("1.4.dev9", "1.4a0"), ("1.4a2", "1.4b0"), ("1.4b0", "1.4rc0"),
            ("1.4.0rc2", "1.4rc10"), ("1.4rc10", "1.4"), ("1.4", "1.4.post0"),
            ("1.4.post2", "1.4.post10"), ("999999999.1.post9", "1!0"),
            ("2.9.0.0.9", "2.10.dev0"),
        ],
        "crane": [
            ("1.2~rc9", "1.2"), ("1.2~", "1.2a"), ("1.2", "1.2A"),
            ("1.2A", "1.2a"), ("1.2z", "1.2."), ("1.2.", "1.2+"),
            ("1.09-1", "1.10-1"), ("1.2-0009", "1.2-10"),
            ("1.2-0~", "1.2"), ("999999999.9", "2:0.1"),
        ],
    }
    for e, cases in ordered.items():
        for i, (lower, upper) in enumerate(cases):
            name = f"ordering-{e}-{i}"
            c.release(e, name, lower)
            c.release(e, name, upper)
            advisory_id = f"Limit-{e}-{i}"
            c.invalid("POST", "/advisories", caller="feed",
                      body=finding(e, advisory_id, name, 0, lower, introduced=upper))
            body = finding(e, advisory_id, name, 0, upper, introduced=lower)
            c.publish(body)
            c.expect("GET", f"/advisories/{advisory_id}", caller="ops", expected={"advisory": advisory_record(body)})
            c.scan(DEP, 0, [pkg(e, name, lower)])
            equal(exposure_ids(c.exposures()), [(DEP, advisory_id)], f"{e} introduced bound is inclusive")
            c.scan(DEP, 0, [pkg(e, name, upper)])
            equal(c.exposures(), {"exposures": [], "has_more": False}, f"{e} fixed bound is exclusive")
    for e, lower, upper in (("wren", "2.0.0+a", "2.0.0+b"), ("heron", "0!2.0", "2"),
                            ("crane", "0:1.02-00", "1.2")):
        c.invalid("POST", "/advisories", caller="feed", body=finding(e, "Identical-" + e, PACKAGE, 0, upper,
                                                                    introduced=lower))


def invalid_versions(c):
    c.reset([deployment(DEP)])
    rejects = {
        "plain": ("1.2", "1.2.3.4", "01.2.3", "1.2.3+a", "1000000000.0.0", "1.2.٣"),
        "wren": ("1.2", "01.2.3", "1.2.3-", "1.2.3+", "1.2.3-a..b", "1.2.3-a_b", "1.2.3-01",
                 "1.2.3-1000000000", "1.2.3+-+", "1.2.3+" + "a" * 59),
        "heron": ("01!1", "1.2.3.4.5.6", "1.02", "2.0RC1", "2.0rc01", "2.0rc1.post1",
                  "2.0a", "!1", "1.0.post", "2.0.dev1000000000", "1.2+metadata"),
        "crane": ("01:2.0", "v1.2", "1.2-1-1", "1.2-", "1.2_0", "1.0000000000-1",
                  "1.2-1000000000", "1.2-ä", ":1.0", "1.2-" + "a" * 61),
    }
    path = f"/deployments/{DEP}/scans"
    for e, failures in rejects.items():
        for version in (*failures, " ", "1.2.3\n", None, 1.2):
            entry = pkg(e, PACKAGE, version)
            c.invalid("POST", "/releases", caller="feed", body={**entry, "day": 99})
            c.invalid("POST", path, caller="scanner", body={"day": 99, "packages": [entry]})
            if version is not None:
                c.invalid("POST", "/advisories", caller="feed", body=finding(e, "Bad-Bound", PACKAGE, 99, version))
    for ecosystem in ("unknown", "", None, 1, "Plain"):
        entry = pkg(ecosystem, PACKAGE, "1.0.0")
        c.invalid("POST", "/releases", caller="feed", body={**entry, "day": 99})
        c.invalid("POST", "/yanks", caller="feed", body={**entry, "day": 99})
        c.invalid("POST", path, caller="scanner", body={"day": 99, "packages": [entry]})
        c.invalid("POST", "/advisories", caller="feed",
                  body=finding(ecosystem, "Bad-Ecosystem", PACKAGE, 99, "2.0.0"))
    c.release("wren", PACKAGE, "1.2.3+" + "a" * 58)
    c.release("crane", PACKAGE, "1.2-" + "a" * 60)
    c.release("heron", PACKAGE, "99999999!999999999.999999999.999999999.999999999.999999999.post1")
    c.release("plain", PACKAGE, "999999999.0.0")
    c.invalid("POST", path, caller="scanner", body={"day": 99, "packages": [
        pkg("wren", PACKAGE, "1.2.3+b"), pkg("wren", PACKAGE, "1.2.3+c"),
    ]})
    c.invalid("POST", path, caller="scanner", body={"day": 99, "packages": [
        {"package": PACKAGE, "version": "999999999.0.0"}, pkg("plain", PACKAGE, "999999999.0.0"),
    ]})
    c.expect("POST", path, caller="scanner", status=409, code="unknown_release",
             body={"day": 99, "packages": [pkg("heron", "unknown", "1")]})
    c.summary(0)
