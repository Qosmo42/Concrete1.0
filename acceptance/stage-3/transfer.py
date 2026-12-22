import json

from stage3_client import (
    StageTwoClient, await_healthy, deployment, equal, finding, launch, pkg, requirement,
)
from client import Client as StageOneClient
from operations import DEP as LEGACY_DEP, NEW_FEED as LEGACY_FEED, PKG as LEGACY_PKG, seed_state
from planning import identity


def restore(c, document):
    c.expect("POST", "/_test/import", raw=json.dumps(document).encode(), status=204)


def export(c):
    return c.expect("GET", "/_test/export").body


def replay(c, records):
    for path, body, identity, key, expected in records:
        actual = c.request("POST", path, body=body, key=key, **identity).result
        equal(actual, expected, f"replayed status and body for {path} ({key})")


def recorder(c, records):
    def save(path, body, caller, key, status=200, code=None):
        original = c.expect("POST", path, caller=caller, body=body, key=key, status=status, code=code)
        records.append((path, body, {"caller": caller}, key, original.result))
        return original.body
    return save


def restart(c, command, label):
    started = launch(command, 60)
    ready = await_healthy(c, started=started)
    print(f"  {label}: ready in {ready:.3f}s including restart command", flush=True)


def migration(c, stage1_url, stage2_url, restart_command=None):
    old = StageOneClient(stage1_url)
    await_healthy(old)
    stage_one_records = [
        (path, body, {"token": LEGACY_FEED} if caller == "feed" else {"caller": caller}, key, expected)
        for path, body, caller, key, expected in seed_state(old)
    ]
    c.reset([deployment("Discard.This")])
    c.release("crane", "discarded", "1", day=78)
    c.invalid("POST", "/_test/import", body={"unrecognized": True})
    c.summary(78)
    restore(c, export(old))
    c.at(8, 1, exploited=1, risk=3640)
    row = c.exposures(as_of=8)["exposures"][0]
    equal([row["ecosystem"], row["package"], row["via"], row["opened_day"], row["fix_by"]],
          ["plain", LEGACY_PKG, [LEGACY_PKG], 1, 8], "Stage 1 import adds plain ecosystem and root")
    equal(c.deployment_at(LEGACY_DEP, 8, caller="red")["packages"],
          [pkg("plain", LEGACY_PKG, "1.0.0")], "Stage 1 installed data migrates")
    replay(c, stage_one_records)
    c.scan(LEGACY_DEP, 9, [pkg("plain", LEGACY_PKG, "2.0.0")])
    c.at(9)

    previous = StageTwoClient(stage2_url)
    await_healthy(previous)
    dep = "Prior.Stage"
    name = "library"
    previous.reset([deployment(dep)])
    previous_records = []
    save = recorder(previous, previous_records)
    save("/releases", {**pkg("heron", name, "1"), "day": 0}, "feed", "old-release", 201)
    save("/yanks", {**pkg("heron", name, "2"), "day": 0}, "feed", "old-refusal", 409, "unknown_release")
    save("/releases", {**pkg("heron", name, "2"), "day": 0}, "feed", "old-fix", 201)
    save("/releases", {**pkg("wren", name, "1.0.0+source"), "day": 0}, "feed", "old-wren", 201)
    save(f"/deployments/{dep}/scans", {"day": 1, "packages": [
        pkg("heron", name, "0!1.0"), pkg("wren", name, "1.0.0+scan"),
    ]}, "scanner", "old-scan")
    save("/advisories", finding("heron", "Prior.Finding", name, 2, "2"), "feed", "old-finding", 201)
    save("/freezes", {"deployment_id": dep, "from": 7, "until": 7, "day": 7}, "red", "old-freeze", 201)
    save("/plans", {"day": 7, "slots": 1}, "ops", "old-plan", 201)
    save(f"/deployments/{dep}/changes", {"day": 9, "criticality": 3}, "ops", "old-change")
    restore(c, export(previous))

    def floor():
        for path in ("/summary", "/exposures", f"/deployments/{dep}"):
            c.invalid("GET", path, caller="ops", query={"as_of": 8})
        c.at(9, 1, risk=225)
        row = c.exposures(as_of=9)["exposures"][0]
        equal([row["ecosystem"], row["version"], row["via"], row["opened_day"]],
              ["heron", "0!1.0", [name], 2], "Stage 2 floor preserves ecosystems and adds root")
        equal(c.deployment_at(dep, 9)["packages"],
              [pkg("heron", name, "0!1.0"), pkg("wren", name, "1.0.0+scan")], "legacy aliases at floor")
        replay(c, previous_records)

    floor()
    if restart_command:
        restart(c, restart_command, "after Stage 2 import")
        floor()
    plan = c.plan(10, 1)
    equal(len(plan), 1, "historic release needed no dependency data to upgrade")
    equal([plan[0][field] for field in ("deployment_id", "ecosystem", "package")],
          [dep, "heron", name], "plan selects the legacy exposed package")
    equal(identity("heron", plan[0]["version"]), 2, "plan selects the released fix")
    c.scan(dep, 10, [pkg("heron", name, "2.0.0")])
    c.at(10)
    snapshot = export(c)
    c.reset()
    c.at(0)
    restore(c, snapshot)
    floor()
    c.at(10)
    if restart_command:
        restart(c, restart_command, "after re-import of a Stage 3 export with a legacy floor")
        floor()
        c.at(10)


def crash_recovery(c, restart_command):
    dep = "Native.History"
    c.reset([deployment(dep)])
    records = []
    save = recorder(c, records)
    save("/releases", {**pkg("heron", "component", "1"), "day": 0}, "feed", "native-old", 201)
    save("/releases", {**pkg("heron", "root", "1"), "day": 0,
                       "requires": [requirement("component", "0!1.0")]}, "feed", "native-root", 201)
    scan = f"/deployments/{dep}/scans"
    save(scan, {"day": 1, "packages": [pkg("heron", "component", "2")]},
         "scanner", "native-refusal", 409, "unknown_release")
    restart(c, restart_command, "after native refusal")
    replay(c, records)
    c.at(0)
    save("/releases", {**pkg("heron", "component", "2"), "day": 1}, "feed", "native-new", 201)
    save("/advisories", finding("heron", "Native.Finding", "component", 1, "2"), "feed", "native-advisory", 201)
    save(scan, {"day": 1, "packages": [pkg("heron", "root", "1.0"), pkg("heron", "component", "1.0.0")]},
         "scanner", "native-scan")
    before = c.exposures(as_of=1)
    equal(before["exposures"][0]["via"], ["root"], "native graph is available before crash")
    save("/freezes", {"deployment_id": dep, "from": 2, "until": 2, "day": 2}, "ops", "native-freeze", 201)
    save("/plans", {"day": 2, "slots": 1}, "ops", "native-plan", 201)
    save(scan, {"day": 3, "packages": [pkg("heron", "component", "2")]}, "scanner", "native-close")
    save(f"/deployments/{dep}/changes", {"day": 3, "criticality": 5}, "ops", "native-change")
    save("/advisories/Native.Finding/exploited", {"day": 3}, "feed", "native-flag")
    save("/yanks", {**pkg("heron", "component", "0!2.0"), "day": 3}, "feed", "native-yank")
    new_feed = "native-rotated-feed"
    save("/tokens", {"day": 3, "role": "feed", "token": new_feed}, "ops", "native-rotate")
    records = [(path, body, {"token": new_feed} if auth == {"caller": "feed"} else auth, key, expected)
               for path, body, auth, key, expected in records]
    restart(c, restart_command, "after acknowledged native scan")
    replay(c, records)
    c.expect("POST", "/releases", caller="feed", body={**pkg("heron", "component", "1"), "day": 0},
             key="native-old", status=401, code="unauthenticated")
    c.at(0)
    c.at(3)
    equal(c.deployment_at(dep, 3)["criticality"], 5, "same-day change survives crash")
    c.expect("POST", "/yanks", token=new_feed, body={**pkg("heron", "component", "2"), "day": 3},
             status=409, code="already_yanked")
    equal(c.exposures(as_of=1), before, "native historical graph survives restart")
    snapshot = export(c)
    c.invalid("POST", "/_test/import", raw=b'{"truncated":')
    c.at(3)
    c.reset()
    restore(c, snapshot)
    restart(c, restart_command, "after re-import of native Stage 3 history")
    replay(c, records)
    c.at(0)
    c.at(2, 1, risk=150)
    c.at(3)
    equal(c.exposures(as_of=1), before, "native historical graph survives export, import and restart")
