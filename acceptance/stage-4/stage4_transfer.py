import json
import time
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

from stage4_client import (
    StageThreeClient, StageTwoClient, await_healthy, deployment, equal, finding, pkg, require, requirement,
)
from common import TOKENS
from transfer import export, migration as earlier_migrations, recorder, replay, restart, restore


DEP = "Transfer.S3"
AID = "Transfer.Advisory"
SCAN = f"/deployments/{DEP}/scans"
ADVISORY = f"/advisories/{AID}"
OLD = pkg("heron", "meter", "0!1.0")
FIX = pkg("heron", "meter", "2.0.0")
ROOT = pkg("heron", "service-root", "1.0")


def wire_reply(service, path, body, caller, key):
    headers = {
        "Authorization": f"Bearer {TOKENS[caller]}",
        "Idempotency-Key": key,
        "Content-Type": "application/json",
    }
    request = Request(service.url + path, data=json.dumps(body).encode(), headers=headers, method="POST")
    started = time.monotonic()
    with service.metrics_lock:
        service.requests += 1
    try:
        reply = build_opener(ProxyHandler({})).open(request, timeout=1 if service.timed else 10)
    except HTTPError as error:
        reply = error
    with reply:
        result = reply.code, reply.read()
    if service.timed:
        elapsed = time.monotonic() - started
        with service.metrics_lock:
            service.max_standard = max(service.max_standard, elapsed)
        require(elapsed <= 1, f"POST {path} exact replay took {elapsed:.3f}s (limit 1s)")
    return result


def migration(c, stage1_url, stage2_url, stage3_url, restart_command=None):
    earlier_migrations(c, stage1_url, stage2_url, restart_command)
    prior = StageThreeClient(stage3_url, timed=c.timed)
    await_healthy(prior)
    prior.reset([deployment(DEP, criticality=3)])
    records = []
    save = recorder(prior, records)
    save("/releases", {**pkg("heron", "meter", "1"), "day": 0}, "feed", "meter-1", 201)
    save("/yanks", {**FIX, "day": 0}, "feed", "unreleased-2", 409, "unknown_release")
    save("/releases", {**pkg("heron", "meter", "2"), "day": 0}, "feed", "meter-2", 201)
    save("/releases", {**pkg("heron", "service-root", "1"), "day": 0,
                       "requires": [requirement("meter", introduced="1.0.0")]}, "feed", "old-root", 201)
    original = finding("heron", AID, "meter", 2, "2", severity=90)
    save("/advisories", original, "feed", "old-advisory", 201)
    save(SCAN, {"day": 3, "packages": [ROOT, OLD]}, "scanner", "old-scan")
    save("/plans", {"day": 20, "slots": 0}, "ops", "old-plan", 201)
    wire_records = [
        (path, body, identity["caller"], key, wire_reply(prior, path, body, identity["caller"], key))
        for path, body, identity, key, _ in records
    ]
    restore(c, export(prior))

    def verify_floor():
        c.invalid("GET", "/summary", caller="ops", query={"as_of": 3, "known": 19})
        c.invalid("GET", "/exposures", caller="ops", query={"as_of": 3, "known": 19})
        c.scan(DEP, 19, [ROOT, FIX], status=409, code="stale_time")
        c.at(3, 1, risk=270)
        c.at(3, 1, risk=270, known=20)
        c.at(20, 1, overdue=1, risk=1350, known=20)
        equal(c.deployment_at(DEP, 3)["packages"], [OLD, ROOT], "native Stage 3 scan spelling and packages")
        row = c.exposures(as_of=3, known=20)["exposures"][0]
        equal([row["opened_day"], row["fix_by"], row["via"], row["accepted_until"]],
              [3, 10, ["service-root"], None], "native Stage 3 graph and interval")
        replay(c, records)
        for path, body, caller, key, expected in wire_records:
            actual = wire_reply(c, path, body, caller, key)
            equal([actual[0], actual[1].decode()], [expected[0], expected[1].decode()],
                  f"exact migrated bytes for {path} ({key})")

    current = c.expect("GET", ADVISORY, caller="ops").body["advisory"]
    equal([current["amended_day"], current["withdrawn_day"]], [None, None], "old advisory revision fields")
    verify_floor()
    c.release("plain", "clock", "1.0.0", day=24)
    c.scan(DEP, 20, [ROOT, FIX], key="scan-at-floor")
    c.at(20)
    c.at(24)
    verify_floor()
    if restart_command:
        restart(c, restart_command, "after late scan at imported floor")
        verify_floor()
        c.at(20)
    document = export(c)
    c.reset()
    restore(c, document)
    if restart_command:
        restart(c, restart_command, "after re-import of Stage 4 export")
    verify_floor()
    c.at(20)
    c.at(24)

    stage_two = StageTwoClient(stage2_url, timed=c.timed)
    stage_two.reset([deployment(DEP)])
    stage_two.release("heron", "meter", "1")
    stage_two.scan(DEP, 4, [OLD])
    stage_two.publish(finding("heron", AID, "meter", 8, "2"))
    restore(prior, export(stage_two))
    prior.release("heron", "meter", "2", day=12, key="release-after-stage2-import")
    restore(c, export(prior))
    c.invalid("GET", "/summary", caller="ops", query={"as_of": 7})
    c.invalid("GET", f"/deployments/{DEP}", caller="ops", query={"as_of": 7})
    c.invalid("GET", "/summary", caller="ops", query={"as_of": 8, "known": 11})
    c.at(8, 1, risk=150)
    c.at(8, 1, risk=150, known=12)
    c.scan(DEP, 11, [FIX], status=409, code="stale_time")


def crash_recovery(c, restart_command):
    c.reset([deployment(DEP, criticality=3)])
    records = []
    save = recorder(c, records)
    save("/releases", {**pkg("heron", "meter", "1"), "day": 0}, "feed", "native-1", 201)
    save("/releases", {**pkg("heron", "meter", "2"), "day": 0}, "feed", "native-2", 201)
    acceptance = {"deployment_id": DEP, "advisory_id": AID, "day": 2, "until": 12}
    save("/acceptances", acceptance, "red", "native-refusal", 409, "not_exposed")
    restart(c, restart_command, "after acceptance refusal")
    replay(c, records)
    c.summary(0)
    save("/advisories", finding("heron", AID, "meter", 1, "2", severity=75),
         "feed", "native-advisory", 201)
    save(SCAN, {"day": 2, "packages": [OLD]}, "scanner", "native-scan")
    save("/acceptances", acceptance, "red", "native-accept", 201)
    save(ADVISORY + "/amendments", {"day": 5, "severity": 92}, "feed", "native-amend")
    save(ADVISORY + "/exploited", {"day": 8, "since": 2}, "feed", "native-exploit")
    save(SCAN, {"day": 3, "packages": [FIX]}, "scanner", "native-late-close")
    save(SCAN, {"day": 3, "packages": [OLD]}, "scanner", "native-late-reopen")
    restart(c, restart_command, "after late same-day close and reopen")

    def verify():
        replay(c, records)
        row = c.exposures(as_of=7)["exposures"][0]
        equal([row["opened_day"], row["fix_by"], row["accepted_until"], row["exploited"], row["overdue"]],
              [3, 10, 12, True, False], "revised interval, severity, acceptance and exploit are durable")
        known = c.exposures(as_of=7, known=7)["exposures"][0]
        equal([known["opened_day"], known["fix_by"], known["accepted_until"], known["exploited"]],
              [2, 9, 12, False], "acceptance-order knowledge cutoff is durable")
        c.at(7, 1, exploited=1)
        c.at(7, 1, known=7)

    verify()
    save(ADVISORY + "/withdrawal", {"day": 14}, "feed", "native-withdrawal")
    restart(c, restart_command, "after acknowledged withdrawal")
    verify()
    c.summary(14)
    c.at(13, 1, overdue=1, exploited=1, risk=13800)
    snapshot = export(c)
    c.invalid("POST", "/_test/import", raw=b'{"truncated":')
    c.summary(14)
    c.reset()
    restore(c, snapshot)
    restart(c, restart_command, "after native Stage 4 round trip")
    verify()
    c.summary(14)
