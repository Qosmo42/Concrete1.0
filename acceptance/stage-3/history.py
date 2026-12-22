from collections import Counter

from stage3_client import deployment, equal, exposure_ids, finding, parallel_calls, pkg, requirement, require


RED = "West.Node"
BLUE = "East.Node"
FINDING = "Historic.Exposure"
VULNERABLE = ("heron", "library")


def histories(c):
    c.reset([deployment(RED), deployment(BLUE, "blue", 3)])
    c.release(*VULNERABLE, "1")
    c.release(*VULNERABLE, "2")
    c.release("heron", "program", "1", requires=[requirement("library")])
    first_packages = [pkg(*VULNERABLE, "0!1.0"), pkg("heron", "program", "1.0")]
    c.scan(RED, 1, first_packages)
    c.at(0)
    c.at(1)
    equal(c.deployment_at(RED, 0, caller="red"),
          {**deployment(RED), "packages": [], "last_scan_day": None}, "before the first scan")
    equal(c.deployment_at(RED, 1)["packages"], first_packages, "scan before publication")
    c.publish(finding("heron", FINDING, "library", 2, "2", severity=90))
    c.scan(BLUE, 2, [pkg(*VULNERABLE, "1")])
    c.scan(RED, 2, [])
    c.scan(RED, 2, first_packages)
    c.at(2, 2, risk=450)
    day_two = c.exposures(as_of=2)["exposures"]
    equal(exposure_ids({"exposures": day_two}), [(BLUE, FINDING), (RED, FINDING)], "historic exposure order")
    equal([day_two[1][key] for key in ("version", "via", "opened_day", "fix_by", "exploited", "overdue")],
          ["0!1.0", ["program"], 2, 9, False, False], "end of a day with multiple transitions")
    c.expect("POST", f"/deployments/{RED}/changes", caller="ops", body={"day": 5, "criticality": 4})
    c.expect("POST", f"/deployments/{RED}/changes", caller="ops",
             body={"day": 5, "criticality": 5, "windows": [2, 6]})
    new_packages = [pkg(*VULNERABLE, "1.0.0")]
    c.scan(RED, 5, new_packages)
    c.at(3, 2, risk=450)
    c.at(5, 2, risk=720)
    equal(c.deployment_at(RED, 4),
          {**deployment(RED), "last_scan_day": 2, "packages": first_packages}, "read inside a quiet gap")
    new_deployment = {**deployment(RED, criticality=5, windows=(2, 6)),
                      "last_scan_day": 5, "packages": new_packages}
    equal(c.deployment_at(RED, 5), new_deployment, "last successful scan and change on the same day")
    c.expect("POST", f"/advisories/{FINDING}/exploited", caller="feed", body={"day": 6})
    c.expect("POST", f"/advisories/{FINDING}/exploited", caller="feed", body={"day": 99},
             status=409, code="already_exploited")
    c.at(6, 2, exploited=2, risk=7200)
    c.invalid("GET", "/summary", caller="ops", query={"as_of": 7})
    c.scan(RED, 12, [pkg(*VULNERABLE, "2.0")], key="close-history")
    c.at(9, 2, exploited=2, risk=7200)
    c.at(10, 2, overdue=2, exploited=2, risk=36000)
    c.at(12, 1, overdue=1, exploited=1, risk=13500)
    c.summary(12, 1, overdue=1, exploited=1, risk=13500)
    old = c.exposures(caller="red", as_of=5)
    equal(old["exposures"], [{**day_two[1], "version": "1.0.0", "via": ["library"]}],
          "spelling and via change without moving the due date")
    later = c.exposures(caller="red", as_of=10)["exposures"]
    equal(later, [{**old["exposures"][0], "exploited": True, "overdue": True}],
          "historic flags use the requested day")
    equal(c.exposures(caller="red", as_of=12), {"exposures": [], "has_more": False},
          "closed exposures disappear only at and after closure")
    equal(c.exposures(as_of=2, ecosystem="heron", limit=1),
          {"exposures": day_two[:1], "has_more": True}, "historical filter and first page")
    equal(c.exposures(as_of=2, ecosystem="heron", limit=1, after=f"{BLUE}/{FINDING}"),
          {"exposures": day_two[1:], "has_more": False}, "historical filtered continuation")
    equal(c.exposures(as_of=2, deployment_id=RED), {"exposures": day_two[1:], "has_more": False},
          "historical deployment filter")
    equal(c.exposures(as_of=2, ecosystem="plain"), {"exposures": [], "has_more": False},
          "historical ecosystem filter excludes other ecosystems")
    equal(c.exposures(as_of=2, caller="red", limit=1), {"exposures": day_two[1:], "has_more": False},
          "team visibility applies before historical paging")


def history_errors(c):
    c.reset([deployment(RED), deployment(BLUE, "blue")])
    c.release("plain", "clock", "1.0.0", 9)
    paths = ("/exposures", "/summary", f"/deployments/{RED}")
    for path in paths:
        for day in ("", "-1", "1.5", "false", "1e0", "10"):
            c.invalid("GET", path, caller="ops", query={"as_of": day})
        c.expect("GET", path, query={"as_of": "invalid"}, status=401, code="unauthenticated")
        c.expect("GET", path, caller="feed", query={"as_of": "invalid"}, status=403, code="forbidden")
    c.expect("GET", "/summary", caller="red", query={"as_of": 0}, status=403, code="forbidden")
    c.expect("GET", f"/deployments/{BLUE}", caller="red", query={"as_of": "invalid"},
             status=404, code="not_found")
    c.expect("GET", "/deployments/unknown", caller="ops", query={"as_of": "invalid"},
             status=404, code="not_found")
    c.expect("GET", "/exposures", caller="red", query={"as_of": 0, "deployment_id": BLUE},
             status=404, code="not_found")
    for invalid in ({"limit": "0"}, {"after": "not-a-cursor"}):
        c.invalid("GET", "/exposures", caller="ops", query={**invalid, "as_of": 10})
    c.at(0)
    c.at(9)


def historical_race(c):
    c.reset([deployment(RED)])
    release = {**pkg(*VULNERABLE, "1"), "day": 0, "requires": []}
    replies = parallel_calls(50, lambda _: c.request("POST", "/releases", caller="feed",
                                                     body=release, key="race-release"))
    equal([reply.result for reply in replies], [(201, {"release": release})] * 50,
          "concurrent identical releases return the original dependency record")
    c.release(*VULNERABLE, "2")
    c.publish(finding("heron", FINDING, "library", 0, "2"))
    c.scan(RED, 1, [pkg(*VULNERABLE, "1")])
    c.release("plain", "clock", "1.0.0", 2)
    before = c.exposures(as_of=2)
    after = {"exposures": [], "has_more": False}
    body = {"day": 2, "packages": [pkg(*VULNERABLE, "2")]}

    def concurrent(index):
        if index < 10:
            return c.request("POST", f"/deployments/{RED}/scans", caller="scanner", body=body, key="race-scan")
        if index < 20:
            return c.request("POST", "/plans", caller="ops", body={"day": 2, "slots": 0})
        return c.exposures(as_of=2)

    replies = parallel_calls(50, concurrent)
    equal([reply.status for reply in replies[:10]], [200] * 10, "same-key concurrent scan")
    equal([reply.body for reply in replies[:10]], [replies[0].body] * 10, "same-key scan returns original body")
    equal(Counter(reply.status for reply in replies[10:20]), {201: 1, 409: 9}, "serialized plan creation")
    require(all(reply in (before, after) for reply in replies[20:]), "concurrent history readers see complete states")
    equal(c.exposures(as_of=1), before, "same-day writes preserve preceding history")
    equal(c.exposures(as_of=2), after, "the final end-of-day state contains the acknowledged write")
