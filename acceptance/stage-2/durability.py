import json
import re

from common import (
    ECOSYSTEMS, StageOneClient, TOKENS, await_healthy, deployment, equal, finding,
    launch, parallel_calls, pkg, require,
)
from operations import DEP as LEGACY_DEP
from operations import NEW_FEED as LEGACY_FEED
from operations import PKG as LEGACY_PACKAGE
from operations import seed_state as seed_legacy


def import_document(c, document):
    c.expect("POST", "/_test/import", raw=json.dumps(document).encode(), status=204)


def migration(c, stage1_url):
    legacy = StageOneClient(stage1_url)
    await_healthy(legacy)
    old_responses = seed_legacy(legacy)
    document = legacy.expect("GET", "/_test/export").body
    require(document is not None, "Stage 1 produces an export document")
    c.reset([deployment("Replace.Me")])
    c.release("wren", "migration-discarded", "1.0.0", 90)
    c.invalid("POST", "/_test/import", body={"fabricated-document": True})
    c.summary(90)
    import_document(c, document)

    def verify():
        c.summary(8, 1, exploited=1, risk=3640)
        c.expect("GET", "/deployments/Replace.Me", caller="ops", status=404, code="not_found")
        expected = {
            **deployment(LEGACY_DEP, criticality=4, windows=(1, 3)), "last_scan_day": 0,
            "packages": [pkg("plain", LEGACY_PACKAGE, "1.0.0")],
        }
        equal(c.installed(LEGACY_DEP, caller="red"), expected, "import enriches new deployment reads")
        row = c.exposures(ecosystem="plain")["exposures"][0]
        equal([row["ecosystem"], row["version"], row["opened_day"], row["fix_by"], row["overdue"]],
              ["plain", "1.0.0", 1, 8, False], "import preserves grade and age of existing exposure")
        equal(c.exposures(ecosystem="heron"), {"exposures": [], "has_more": False}, "legacy packages are plain")
        advisory = c.expect("GET", "/advisories/Keep.Me", caller="ops").body["advisory"]
        equal([advisory["ecosystem"], advisory["exploited_day"]], ["plain", 2], "legacy advisory in new reads")
        for path, body, caller, key, expected_reply in old_responses:
            identity = {"token": LEGACY_FEED} if caller == "feed" else {"caller": caller}
            reply = c.request("POST", path, body=body, key=key, **identity)
            equal(reply.result, expected_reply, f"legacy reply is byte-shape compatible for {path} ({key})")
        c.expect("POST", "/releases", caller="feed", body={"day": 9, "package": LEGACY_PACKAGE, "version": "3.0.0"},
                 status=401, code="unauthenticated")
        c.expect("POST", "/tokens", caller="ops", body={"day": 9, "role": "feed", "token": TOKENS["feed"]},
                 status=409, code="token_taken")
        c.summary(8, 1, exploited=1, risk=3640)

    verify()
    current = c.expect("GET", "/_test/export").body
    c.reset()
    import_document(c, current)
    verify()
    c.scan(LEGACY_DEP, 9, [pkg("plain", LEGACY_PACKAGE, "2.0.0")])
    c.summary(9)


DEP = "Persist.Node"
NAME = "restart-worker"
REPLACEMENT = "stage2-feed-replacement"


def crash_recovery(c, command, stage1_url=None):
    c.reset([deployment(DEP)])
    responses = []

    def save(path, body, caller, key, status=200, code=None):
        result = c.expect("POST", path, caller=caller, body=body, key=key, status=status, code=code).result
        responses.append((path, body, caller, key, result))

    def replay(use_new_token=False):
        for path, body, caller, key, expected in responses:
            auth = {"token": REPLACEMENT} if use_new_token and caller == "feed" else {"caller": caller}
            reply = c.request("POST", path, body=body, key=key, **auth)
            equal(reply.result, expected, f"durable replay {path} ({key})")

    def restart(label):
        started = launch(command, 60)
        ready = await_healthy(c, started=started)
        print(f"  {label}: healthy in {ready:.3f}s including restart command", flush=True)

    # First crash: the most recent response was a refusal. Its continued replay is observable
    # after the missing release is added below.
    pending_yank = {**pkg("heron", NAME, "0!2.0"), "day": 0}
    save("/yanks", pending_yank, "feed", "refused-yank", 409, "unknown_release")
    restart("after refused yank")
    replay()
    c.summary(0)

    save("/releases", {**pkg("heron", NAME, "1"), "day": 0}, "feed", "release-low", 201)
    save("/releases", {**pkg("heron", NAME, "2"), "day": 0}, "feed", "release-high", 201)
    save(f"/deployments/{DEP}/scans", {"day": 1, "packages": [pkg("heron", NAME, "1.0")]}, "scanner", "scan")
    save("/advisories", finding("heron", "Persist-Finding", NAME, 1, "2.0"), "feed", "advisory", 201)
    save("/advisories/Persist-Finding/exploited", {"day": 2}, "feed", "flag")
    save("/yanks", {**pending_yank, "day": 2}, "feed", "succeeded-yank")
    save("/freezes", {"deployment_id": DEP, "from": 3, "until": 5, "day": 2}, "red", "freeze", 201)
    save(f"/deployments/{DEP}/changes", {"day": 2, "criticality": 3}, "ops", "change")
    save("/tokens", {"day": 3, "role": "feed", "token": REPLACEMENT}, "ops", "rotate")

    # Second crash: a plan was successfully acknowledged at the new clock value.
    save("/plans", {"day": 3, "slots": 1}, "ops", "plan", 201)
    restart("after acknowledged plan")
    replay(use_new_token=True)
    c.summary(3, 1, exploited=1, risk=2250)
    equal(c.installed(DEP)["packages"], [pkg("heron", NAME, "1.0")], "durable scan spelling")
    c.expect("POST", "/releases", token=REPLACEMENT, status=201, body={**pkg("heron", NAME, "3"), "day": 4})
    equal(c.plan(4, 10), [], "durable freeze blocks a newer unyanked version")
    # Yank the newly added version too, so the two durable exclusions can be checked after the freeze.
    c.expect("POST", "/yanks", token=REPLACEMENT, body={**pkg("heron", NAME, "3"), "day": 5})
    equal(c.plan(6, 10), [], "durable yanks exclude both newer versions after the freeze")
    # Capture an export, then overwrite current state before import.
    snapshot = c.expect("GET", "/_test/export").body
    c.invalid("POST", "/_test/import", raw=b'{"truncated":')
    c.summary(6, 1, exploited=1, risk=2250)
    c.reset()
    import_document(c, snapshot)
    restart("after acknowledged Stage 2 import")
    replay(use_new_token=True)
    c.summary(6, 1, exploited=1, risk=2250)
    c.scan(DEP, 7, [pkg("heron", NAME, "2.0.0")])
    c.summary(7)

    if stage1_url is not None:
        legacy = StageOneClient(stage1_url)
        await_healthy(legacy)
        originals = seed_legacy(legacy)
        import_document(c, legacy.expect("GET", "/_test/export").body)
        restart("after acknowledged Stage 1 import")
        for path, body, caller, key, expected in originals:
            auth = {"token": LEGACY_FEED} if caller == "feed" else {"caller": caller}
            equal(c.request("POST", path, body=body, key=key, **auth).result, expected,
                  f"legacy reply survives restart for {path} ({key})")
        c.summary(8, 1, exploited=1, risk=3640)


def load_key(ecosystem, text):
    """Recognize aliases of the simple N.0.0 releases generated below."""
    require(isinstance(text, str) and len(text) <= 64, "load plan version is valid text")
    patterns = {
        "plain": r"([1-9][0-9]?)\.0\.0",
        "wren": r"([1-9][0-9]?)\.0\.0(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?",
        "heron": r"(?:0!)?([1-9][0-9]?)(?:\.0){0,4}",
        "crane": r"(?:0:)?([0-9]{1,9})\.0{1,9}\.0{1,9}(?:-0{1,9})?",
    }
    match = re.fullmatch(patterns[ecosystem], text)
    require(match is not None and 1 <= int(match[1]) <= 29, "load plan names a released newer version")
    return int(match[1])


def load(c):
    teams = [f"Fleet{index:02}" for index in range(20)]
    deps = [deployment(f"Unit{index:03}", teams[index % 20], criticality=1, windows=(4,)) for index in range(300)]
    packages = [(ECOSYSTEMS[i % 4], f"fleet-pkg-{i:02}") for i in range(100)]
    c.expect("POST", "/_test/reset", status=204, body={
        "teams": [{"team_id": name, "token": f"token-{name}"} for name in teams], "deployments": deps,
        **{f"{role}_token": TOKENS[role] for role in ("feed", "scanner", "ops")},
    })
    for e, name in packages:
        for version in range(30):
            c.release(e, name, f"{version}.0.0")
    for index, (e, name) in enumerate(packages):
        for j in range(6):
            c.publish(finding(e, f"Fleet-{index:02}-{j}", name, 0, "29.0.0", severity=50))
    days = [179 * index // 299 for index in range(300)]
    for index, dep in enumerate(deps):
        entries = [pkg(*packages[(index + offset) % 100], "0.0.0") for offset in range(30)]
        c.scan(dep["deployment_id"], days[index], entries)
    count = 300 * 30 * 6
    overdue = sum(day < 89 for day in days) * 30 * 6
    risk = (count - overdue) * 50 + overdue * 250
    c.summary(179, count, overdue=overdue, risk=risk)
    equal(len(c.exposures()["exposures"]), 100, "default page under load")
    page = c.exposures(ecosystem="heron", limit=500)
    equal(len(page["exposures"]), 500, "max filtered page under load")
    require(page["has_more"] and all(row["ecosystem"] == "heron" for row in page["exposures"]),
            "filter applied across large page")
    last = page["exposures"][-1]
    suffix = f'{last["deployment_id"]}/{last["advisory_id"]}'
    continuation = c.exposures(ecosystem="heron", limit=1, after=suffix)["exposures"][0]
    require((continuation["deployment_id"], continuation["advisory_id"]) >
            (last["deployment_id"], last["advisory_id"]), "cursor advances under load")

    def mixed_read(index):
        name = deps[index]["deployment_id"]
        if index % 10 == 0:
            c.summary(179, count, overdue=overdue, risk=risk)
        elif index % 2 == 0:
            equal(len(c.exposures(deployment_id=name, limit=500)["exposures"]), 180, "size of deployment exposure page")
        else:
            equal(len(c.installed(name)["packages"]), 30, "size of deployment package list")

    parallel_calls(50, mixed_read)
    plan = c.plan(179, 1000)
    seen = set()
    groups = set()
    for upgrade in plan:
        dep, e, name = (upgrade[key] for key in ("deployment_id", "ecosystem", "package"))
        require(re.fullmatch(r"Unit[0-9]{3}", dep) is not None, "load plan uses a known deployment")
        index = int(dep[4:])
        require(index < 300 and (e, name) in {packages[(index + j) % 100] for j in range(30)},
                "load plan uses an installed package identity")
        version = load_key(e, upgrade["version"])
        require((dep, e, name) not in seen, "load plan uses at most one upgrade per installed package")
        seen.add((dep, e, name))
        groups.add((e, name, dep if e == "plain" else version))
    equal(len(groups), 1000, "full load budget is used because more than 1000 plain pairs can close")
    c.summary(179, count, overdue=overdue, risk=risk)
