from stage4_client import deployment, equal, finding, pkg

DEP = "Revision.Fleet"
ADVISORY = "Revision.Window"
PATH = f"/advisories/{ADVISORY}"


def revisions(c):
    c.reset([deployment(DEP, criticality=3)])
    c.release("heron", "bridge", "1.2")
    c.scan(DEP, 1, [pkg("heron", "bridge", "0!1.2.0")])
    published = c.publish(finding("heron", ADVISORY, "bridge", 2, "2.0", severity=45)).body["advisory"]

    def row(day, opened, due, *, exploited=False, overdue=False, known=None):
        query = {"as_of": day}
        if known is not None:
            query["known"] = known
        equal(c.exposures(**query), {"exposures": [{
            "deployment_id": DEP, "advisory_id": ADVISORY, "ecosystem": "heron",
            "package": "bridge", "version": "0!1.2.0", "via": ["bridge"], "opened_day": opened,
            "fix_by": due, "exploited": exploited, "overdue": overdue, "accepted_until": None,
        }], "has_more": False}, f"exposure at {day}, known={known}")

    row(2, 2, 92)
    amendments = PATH + "/amendments"
    withdrawal = PATH + "/withdrawal"
    flag = PATH + "/exploited"
    c.expect("POST", amendments, raw=b"{", status=401, code="unauthenticated")
    c.expect("POST", "/advisories/missing/amendments", caller="ops", raw=b"{",
             status=403, code="forbidden")
    c.expect("POST", "/advisories/missing/amendments", caller="feed", raw=b"{",
             status=404, code="not_found")
    for invalid in ({"day": 4}, {"day": 4, "severity": True}, {"day": 4, "severity": 101},
                    {"day": 4, "severity": -1}, {"day": 4, "severity": 93, "likelihood": 2},
                    {"day": 4, "ranges": []}, {"day": 4, "ranges": [{"introduced": "1.2", "fixed": "0!1.2.0"}]},
                    {"day": 4, "ranges": [{"introduced": "1.2", "fixed": "2rc01"}]}):
        c.invalid("POST", amendments, caller="feed", body=invalid)
    severity_change = {"day": 4, "severity": 93}
    c.invalid("POST", amendments, caller="feed", body=severity_change, key=None)
    first = {**published, "severity": 93, "amended_day": 4}
    c.expect("POST", amendments, caller="feed", body=severity_change, key="raise-severity",
             expected={"advisory": first})
    row(4, 2, 9)
    c.at(3, 1, risk=135)
    c.at(4, 1, risk=279)

    fixed = [{"introduced": None, "fixed": "1.2.0"}]
    broader = [{"introduced": "0!1.2", "fixed": "2.0.post1"}]
    c.expect("POST", amendments, caller="feed", body={"day": 6, "ranges": fixed},
             expected={"advisory": {**first, "ranges": fixed, "amended_day": 6}})
    c.summary(6)
    latest = {**first, "ranges": broader, "amended_day": 6}
    c.expect("POST", amendments, caller="feed", body={"day": 6, "ranges": broader},
             expected={"advisory": latest})
    row(6, 6, 13)
    row(5, 2, 9)

    for since in (-1, 16, "3", True, None):
        c.invalid("POST", flag, caller="feed", body={"day": 15, "since": since})
    early = {"day": 15, "since": 1}
    refusal = c.expect("POST", flag, caller="feed", body=early, key="early-exploit",
                       status=409, code="before_publication")
    c.summary(6, 1, risk=279)
    latest["exploited_day"] = 3
    c.expect("POST", flag, caller="feed", body={"day": 15, "since": 3}, expected={"advisory": latest})
    row(2, 2, 92)
    row(3, 2, 92, exploited=True)
    row(3, 2, 92, known=14)
    row(3, 2, 92, exploited=True, known=15)
    c.at(3, 1, exploited=1, risk=1350)
    c.at(3, 1, risk=135, known=14)
    c.at(13, 1, exploited=1, risk=2790)
    c.at(14, 1, overdue=1, exploited=1, risk=13950)
    c.summary(15, 1, overdue=1, exploited=1, risk=13950)

    latest = {**latest, "severity": 39, "amended_day": 16}
    c.expect("POST", amendments, caller="feed", body={"day": 16, "severity": 39, "ranges": broader},
             expected={"advisory": latest})
    row(16, 6, 186, exploited=True)
    c.summary(16, 1, exploited=1, risk=1170)
    c.at(15, 1, overdue=1, exploited=1, risk=13950)

    closed = {"advisory": {**latest, "withdrawn_day": 17}}
    c.invalid("POST", withdrawal, caller="feed", body={"day": 17, "reason": "changed"})
    c.invalid("POST", withdrawal, caller="feed", body={"day": 17}, key=None)
    c.expect("POST", withdrawal, caller="feed", body={"day": 17}, key="withdraw", expected=closed)
    c.expect("GET", PATH, caller="ops", expected=closed)
    c.summary(17)
    c.at(16, 1, exploited=1, risk=1170)
    row(16, 6, 186, exploited=True)
    equal(c.exposures(as_of=17), {"exposures": [], "has_more": False}, "withdrawal day is closed")
    for path, body in ((amendments, {"day": 18, "severity": 70}),
                       (flag, {"day": 18, "since": 15}), (withdrawal, {"day": 18})):
        c.expect("POST", path, caller="feed", body=body, status=409, code="withdrawn")
    c.expect("POST", withdrawal, caller="feed", body={"day": 17}, key="withdraw", expected=closed)
    c.expect("POST", amendments, caller="feed", body=severity_change, key="raise-severity",
             expected={"advisory": first})
    c.expect("POST", flag, caller="feed", body=early, key="early-exploit",
             status=409, expected=refusal.body)
    c.expect("POST", withdrawal, caller="feed", body={"day": 4}, key="raise-severity",
             status=409, code="idempotency_key_reuse")
    c.expect("POST", amendments, caller="feed", body={"day": 4, "severity": 90},
             status=409, code="stale_time")
    c.summary(17)
