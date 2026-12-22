import json
import subprocess
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from client import advisory, await_healthy, deployment, equal, item, require


DEP = "Persistence.Node"
PKG = "durable-worker"
SCAN = f"/deployments/{DEP}/scans"
CHANGE = f"/deployments/{DEP}/changes"
NEW_FEED = "feed-durable-after-rotation"


def seed_state(c):
    c.reset([deployment(DEP)])
    responses = []

    def capture(path, body, caller, key, status=200, code=None):
        response = c.expect("POST", path, body=body, caller=caller, key=key, status=status, code=code)
        responses.append((path, body, caller, key, response.result))

    capture("/releases", {"day": 0, **item(PKG, "1.0.0")}, "feed", "durable-release", 201)
    capture(SCAN, {"day": 0, "packages": [item(PKG, "2.0.0")]}, "scanner", "durable-refusal", 409, "unknown_release")
    capture("/releases", {"day": 0, **item(PKG, "2.0.0")}, "feed", "durable-fix", 201)
    capture(SCAN, {"day": 0, "packages": [item(PKG, "1.0.0")]}, "scanner", "durable-scan")
    capture("/advisories", advisory("Keep.Me", PKG, 91, 1), "feed", "durable-advisory", 201)
    capture("/advisories/Keep.Me/exploited", {"day": 2}, "feed", "durable-flag")
    capture(CHANGE, {"day": 2, "criticality": 4, "windows": [0, 3]}, "ops", "durable-change")
    capture("/plans", {"day": 3, "slots": 1}, "ops", "durable-plan", 201)
    capture("/tokens", {"day": 4, "role": "feed", "token": NEW_FEED}, "ops", "durable-token")
    capture(CHANGE, {"day": 8, "windows": [1, 3]}, "ops", "durable-advance")
    return responses


def check_state(c, responses):
    c.summary(8, 1, exploited=1, risk=4 * 91 * 10)
    equal(c.exposures(caller="red"), {"has_more": False, "exposures": [{
        "deployment_id": DEP, "advisory_id": "Keep.Me", "package": PKG, "version": "1.0.0",
        "opened_day": 1, "fix_by": 8, "exploited": True, "overdue": False,
    }]}, "restored exposure")
    c.expect("GET", f"/deployments/{DEP}", caller="red", expected={"deployment": {
        **deployment(DEP, criticality=4, windows=(1, 3)), "packages": [item(PKG, "1.0.0")], "last_scan_day": 0,
    }})
    c.expect("GET", f"/deployments/{DEP}", caller="blue", status=404, code="not_found")
    c.expect("POST", "/releases", caller="feed", body={"day": 9, **item(PKG, "3.0.0")},
             status=401, code="unauthenticated")
    c.expect("POST", "/tokens", caller="ops", body={"day": 9, "role": "feed", "token": "acceptance-feed-initial"},
             status=409, code="token_taken")
    for path, body, caller, key, expected in responses:
        identity = {"token": NEW_FEED} if caller == "feed" else {"caller": caller}
        result = c.request("POST", path, body=body, key=key, **identity).result
        equal(result, expected, f"completed response remains replayable for {path} ({key})")
    c.expect("POST", "/releases", token=NEW_FEED, body={"day": 8, **item(PKG, "1.0.0")},
             status=409, code="already_released")
    c.expect("POST", "/plans", caller="ops", body={"day": 7, "slots": 0}, status=409, code="stale_time")
    c.summary(8, 1, exploited=1, risk=4 * 91 * 10)


def transfer(c):
    responses = seed_state(c)
    document = c.expect("GET", "/_test/export").body
    require(document is not None, "export must return a JSON document")
    c.invalid("POST", "/_test/import", body={"probe-generated-document": "unrecognized"})
    c.invalid("POST", "/_test/import", raw=b'{"incomplete":')
    check_state(c, responses)
    c.reset([deployment("Different.Node")])
    c.summary(0)
    c.expect("GET", f"/deployments/{DEP}", caller="ops", status=404, code="not_found")
    c.release("discard-on-import", "0.0.0", 99)
    c.expect("POST", "/_test/import", raw=json.dumps(document).encode(), status=204)
    c.expect("GET", "/deployments/Different.Node", caller="ops", status=404, code="not_found")
    check_state(c, responses)
    c.expect("POST", SCAN, caller="scanner", status=409, code="unknown_release",
             body={"day": 9, "packages": [item("discard-on-import", "0.0.0")]})
    c.scan(DEP, 9, [item(PKG, "2.0.0")])
    c.summary(9)


def launch(command, deadline):
    started = time.monotonic()
    try:
        subprocess.run(command, shell=True, check=True, timeout=deadline)
    except subprocess.TimeoutExpired as error:
        raise AssertionError(f"service control command exceeded {deadline}s") from error
    except subprocess.CalledProcessError as error:
        raise AssertionError(f"service control command exited with status {error.returncode}") from error
    return started


def crash_recovery(c, crash_restart_command):
    responses = seed_state(c)
    # The supplied command must force-stop and restart this same service with its disk retained.
    started = launch(crash_restart_command, 60)
    ready = await_healthy(c, started=started)
    check_state(c, responses)
    c.scan(DEP, 9, [item(PKG, "2.0.0")])
    c.summary(9)
    print(f"  healthy {ready:.3f}s after restart command began", flush=True)


def parallel_calls(count, callback):
    ready = Barrier(count)
    with ThreadPoolExecutor(max_workers=count) as pool:
        def invoke(index):
            ready.wait(timeout=10)
            return callback(index)

        return list(pool.map(invoke, range(count)))


def concurrency(c):
    c.reset([deployment(DEP)])
    body = {"day": 1, **item(PKG, "1.0.0")}
    replies = parallel_calls(50, lambda _: c.request("POST", "/releases", caller="feed", body=body, key="same"))
    for reply in replies:
        equal(reply.result, (201, {"release": body}), "concurrent identical replay")
    c.summary(1)

    other = {"day": 2, **item(PKG, "2.0.0")}
    replies = parallel_calls(20, lambda _: c.request("POST", "/releases", caller="feed", body=other))
    equal(Counter(reply.status for reply in replies), {201: 1, 409: 19}, "one creation with disjoint keys")
    for reply in replies:
        if reply.status == 409:
            equal(reply.body["error"]["code"], "already_released", "concurrent release conflict")
        else:
            equal(reply.body, {"release": other}, "winning release response")

    def competing_body(index):
        proposed = {"day": 3, **item(PKG, f"3.{index % 2}.0")}
        return proposed, c.request("POST", "/releases", caller="feed", body=proposed, key="competing")

    replies = parallel_calls(20, competing_body)
    equal(Counter(reply.status for _, reply in replies), {201: 10, 409: 10}, "each body wins or loses consistently")
    winners = {proposed["version"] for proposed, reply in replies if reply.status == 201}
    equal(len(winners), 1, "one body owns the key")
    losing_body = None
    for proposed, reply in replies:
        if proposed["version"] in winners:
            equal(reply.result, (201, {"release": proposed}), "winning body replays across concurrent requests")
        else:
            equal([reply.status, reply.body["error"]["code"]], [409, "idempotency_key_reuse"], "conflicting body")
            losing_body = proposed
    c.expect("POST", SCAN, caller="scanner", status=409, code="unknown_release",
             body={"day": 3, "packages": [item(PKG, losing_body["version"])]})

    c.scan(DEP, 3, [item(PKG, next(iter(winners)))])

    def parallel_plan(_):
        return c.request("POST", "/plans", caller="ops", body={"day": 4, "slots": 0})

    replies = parallel_calls(20, parallel_plan)
    equal(Counter(reply.status for reply in replies), {201: 1, 409: 19}, "one plan per day under concurrency")
    for reply in replies:
        if reply.status == 409:
            equal(reply.body["error"]["code"], "already_planned", "concurrent plan conflict")
    c.summary(4)

    picks = list(range(5, 55))

    def competing_day(index):
        day = picks[index]
        body = {"day": day, **item("moving-clock", f"0.{day}.0")}
        return body, c.request("POST", "/releases", caller="feed", body=body, key=f"moving-{day}")

    replies = parallel_calls(len(picks), competing_day)
    for body, reply in replies:
        if body["day"] == max(picks) or reply.status == 201:
            equal(reply.result, (201, {"release": body}), "accepted racing release")
        else:
            equal([reply.status, reply.body["error"]["code"]], [409, "stale_time"], "racing stale release")
        equal(c.request("POST", "/releases", caller="feed", body=body, key=f'moving-{body["day"]}').result,
              reply.result, "racing response remains replayable")
    c.summary(max(picks))


def load(c):
    teams = [f"Team{index:02}" for index in range(20)]
    deps = [deployment(f"Node{index:03}", teams[index % 20], criticality=1, windows=(4,)) for index in range(300)]
    packages = [f"workload-{index:02}" for index in range(100)]
    c.expect("POST", "/_test/reset", status=204, body={
        "teams": [{"team_id": name, "token": f"token-{name}"} for name in teams],
        "deployments": deps,
        "feed_token": "acceptance-feed-initial", "scanner_token": "acceptance-scanner-initial",
        "ops_token": "acceptance-ops-initial",
    })
    for package in packages:
        for v in range(30):
            c.release(package, f"{v}.0.0")
    for index, package in enumerate(packages):
        for number in range(6):
            c.publish(advisory(f"Load-{index:02}-{number}", package, 50, 0,
                               [{"introduced": None, "fixed": "29.0.0"}]))
    for index, dep in enumerate(deps):
        entries = [item(packages[(index + offset) % 100], "0.0.0") for offset in range(30)]
        c.scan(dep["deployment_id"], index * 179 // (len(deps) - 1), entries)
    count = len(deps) * 30 * 6
    early = sum(index * 179 // (len(deps) - 1) < 179 - 90 for index in range(len(deps)))
    overdue = early * 30 * 6
    risk = (count - overdue) * 50 + overdue * 250
    c.summary(179, count, overdue=overdue, risk=risk)
    first = c.exposures()
    equal(len(first["exposures"]), 100, "default page length")
    equal(first["has_more"], True, "default page has more rows")
    page = c.exposures(limit=500)
    equal(len(page["exposures"]), 500, "large page length")
    equal(page["has_more"], True, "large page has more rows")
    tail = page["exposures"][-1]
    next_page = c.exposures(limit=500, after=f'{tail["deployment_id"]}/{tail["advisory_id"]}')
    first_next = next_page["exposures"][0]
    require((first_next["deployment_id"], first_next["advisory_id"]) > (tail["deployment_id"], tail["advisory_id"]),
            "large pages must advance past the cursor")

    def mixed_read(index):
        if index % 10 == 0:
            c.summary(179, count, overdue=overdue, risk=risk)
        elif index % 2 == 0:
            name = deps[index]["deployment_id"]
            equal(len(c.exposures(deployment_id=name, limit=500)["exposures"]), 180, "load per deployment count")
        else:
            equal(len(c.expect("GET", f"/deployments/{deps[index]['deployment_id']}", caller="ops")
                      .body["deployment"]["packages"]), 30, "load deployment package count")

    parallel_calls(50, mixed_read)
    plan = c.expect("POST", "/plans", caller="ops", body={"day": 179, "slots": 1000}, status=201).body["plan"]
    equal(len(plan["upgrades"]), 1000, "load plan fills all slots when more pairs can close exposures")
    selected = set()
    for upgrade in plan["upgrades"]:
        idx = int(upgrade["deployment_id"].removeprefix("Node"))
        require(0 <= idx < 300 and deps[idx]["deployment_id"] == upgrade["deployment_id"],
                "load plan names an existing deployment")
        valid_packages = {packages[(idx + offset) % 100] for offset in range(30)}
        require(upgrade["package"] in valid_packages, "load plan names an installed package")
        require(upgrade["version"] in {f"{i}.0.0" for i in range(1, 30)}, "load plan names a released newer version")
        selected.add((upgrade["deployment_id"], upgrade["package"]))
    equal(len(selected), 1000, "load plan upgrade pairs are unique")
    c.summary(179, count, overdue=overdue, risk=risk)
