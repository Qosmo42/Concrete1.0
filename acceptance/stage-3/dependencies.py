from stage3_client import deployment, equal, finding, pkg, requirement


def requirements(c):
    c.reset()
    base = {**pkg("heron", "service", "2.0rc1"), "day": 0}
    valid = requirement("future", "1!0.0.dev0", "1!0.0")
    for invalid in (
        None, False, {}, "future", [None], [{}],
        [{"package": "future"}],
        [{"range": valid["range"]}],
        [{**valid, "ecosystem": "plain"}],
        [requirement("future", 0, None)],
        [requirement("future", "1.0.0.0.0.0", None)],
        [requirement("future", "2", "1.0")],
        [requirement("future", "2", "0!2.0.0")],
        [{"package": "future", "range": {"introduced": None}}],
        [{"package": "future", "range": {**valid["range"], "note": 1}}],
        [requirement("service")], [requirement("Future")], [requirement("a" * 65)],
        [valid, requirement("future", None, "4")],
        [requirement(f"dep-{index}") for index in range(11)],
    ):
        c.invalid("POST", "/releases", caller="feed", body={**base, "requires": invalid}, key="requires-key")
    deps = [valid, *(requirement(f"dep-{index}") for index in range(9))]
    original = c.release("heron", "service", "2.0rc1", requires=deps, key="requires-key")
    plain = c.release("plain", "default-app", "1.0.0", explicit=False,
                      requires=[requirement("missing-dep", "1.0.0")]).body
    equal(plain["release"]["ecosystem"], "plain", "omitted ecosystem applies to requirements")
    c.release("crane", "tool", "0:2", requires=[])
    c.release("wren", "independent", "1.0.0", day=3)
    reply = c.release("heron", "service", "2.0rc1", requires=deps, key="requires-key")
    equal(reply.result, original.result, "stale-looking release replay preserves requirements")
    c.expect("POST", "/releases", caller="feed", body={**base, "requires": list(reversed(deps))},
             status=409, code="idempotency_key_reuse", key="requires-key")
    c.expect("POST", "/releases", caller="feed", body={**base, "version": "0!2.0.0rc1", "day": 3},
             status=409, code="already_released")
    c.invalid("POST", "/releases", caller="feed", body={**base, "requires": [{"package": "q"}]},
              key="requires-key")
    c.expect("POST", "/releases", caller="ops", body={**base, "requires": None}, status=403, code="forbidden")
    c.summary(3)


def reachability(c):
    dep = "Graph.West"
    c.reset([deployment(dep), deployment("Graph.Hidden", "blue")])
    graph = {
        "app-a": [requirement("middle"), requirement("vulnerable", "9")],
        "app-z": [requirement("middle"), requirement("cycle-a")],
        "middle": [requirement("vulnerable"), requirement("cycle-a")],
        "vulnerable": [],
        "cycle-a": [requirement("cycle-b")],
        "cycle-b": [requirement("cycle-a")],
        "closed-a": [requirement("closed-b")],
        "closed-b": [requirement("closed-a")],
        "island": [requirement("absent")],
    }
    for name, requires in graph.items():
        c.release("heron", name, "1", requires=requires)
    c.release("heron", "vulnerable", "2")
    c.release("crane", "vulnerable", "1")
    for e, name, key in (
        ("heron", "vulnerable", "Victim"), ("heron", "cycle-b", "ReachedCycle"),
        ("heron", "closed-b", "ClosedCycle"), ("heron", "island", "Island"),
        ("crane", "vulnerable", "OtherEco"),
    ):
        c.publish(finding(e, key, name, 0, "2"))

    def scan(day, names, victim="0!1.0.0"):
        entries = [pkg("heron", name, victim if name == "vulnerable" else "1.0") for name in names]
        c.scan(dep, day, entries + [pkg("crane", "vulnerable", "01-00")])

    def paths(day=None):
        query = {} if day is None else {"as_of": day}
        rows = c.exposures(caller="red", **query)["exposures"]
        return {item["advisory_id"]: item for item in rows}

    scan(1, graph)
    initial = paths()
    equal({name: row["via"] for name, row in initial.items()}, {
        "ClosedCycle": [], "Island": ["island"], "OtherEco": ["vulnerable"],
        "ReachedCycle": ["app-a", "app-z"], "Victim": ["app-a", "app-z"],
    }, "roots, reconvergent paths, disconnected cycles and ecosystem isolation")
    equal(initial["Victim"]["version"], "0!1.0.0", "scan spelling is preserved through release alias")
    scan(2, ("app-a", "vulnerable"))
    equal(paths()["Victim"]["via"], ["app-a"], "an incompatible edge still contributes to reachability")
    scan(3, ("vulnerable",), "1.0")
    equal(paths()["Victim"]["via"], ["vulnerable"], "removing the requiring package makes the victim top-level")
    equal(paths()["Victim"]["opened_day"], 1, "reachability changes do not reopen the exposure")
    scan(4, ("vulnerable",), "2.0")
    equal(sorted(paths()), ["OtherEco"], "an upgrade reported by the scanner closes matching exposures only")
    equal(paths(1), initial, "historical read preserves the complete old path and spelling")
