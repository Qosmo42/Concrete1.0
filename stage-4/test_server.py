import concurrent.futures
import http.client
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from email.message import Message
from pathlib import Path
from unittest import mock

from server import Application


RESET = {
    "teams": [{"team_id": "red", "token": "red-token"}, {"team_id": "blue", "token": "blue-token"}],
    "deployments": [{"deployment_id": "app", "team_id": "red", "criticality": 3, "windows": [2]}],
    "feed_token": "feed-token",
    "scanner_token": "scanner-token",
    "ops_token": "ops-token",
}


def call(app, method, path, body=None, token=None, key=None, raw=None):
    headers = Message()
    if token is not None:
        headers["Authorization"] = "Bearer " + token
    if key is not None:
        headers["Idempotency-Key"] = key
    if raw is None:
        raw = json.dumps(body).encode()
    status, response = app.handle(method, path, headers, raw)
    return status, json.loads(response) if response else None


class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.database = Path(self.directory.name) / "service.sqlite3"
        self.app = Application(self.database)
        self.addCleanup(lambda: self.app.close())
        self.assertEqual((204, None), call(self.app, "POST", "/_test/reset", RESET))

    def reopen(self):
        self.app.close()
        self.app = Application(self.database)

    def assert_error(self, result, status, code):
        self.assertEqual(status, result[0])
        self.assertEqual(code, result[1]["error"]["code"])

    def release(self, version, day, key, token="feed-token"):
        return call(self.app, "POST", "/releases", {"package": "core", "version": version, "day": day}, token, key)

    def scan(self, version, day, key):
        return call(
            self.app, "POST", "/deployments/app/scans",
            {"day": day, "packages": [{"package": "core", "version": version}]}, "scanner-token", key,
        )

    def test_request_checks_follow_order(self):
        path = "/deployments/missing/scans"
        self.assert_error(call(self.app, "POST", path, raw=b"{"), 401, "unauthenticated")
        self.assert_error(call(self.app, "POST", path, token="feed-token", raw=b"{"), 403, "forbidden")
        self.assert_error(call(self.app, "POST", path, token="scanner-token", raw=b"{"), 404, "not_found")
        self.assert_error(call(self.app, "GET", "/deployments/app", token="blue-token"), 404, "not_found")
        self.assertEqual(201, self.release("1.0.0", 5, "release")[0])
        self.assert_error(self.release("00.0.0", 0, "release"), 422, "validation_failed")
        self.assert_error(self.release("1.0.1", 0, "release"), 409, "idempotency_key_reuse")
        self.assert_error(self.release("1.0.0", 0, "stale"), 409, "stale_time")
        self.assert_error(self.release("1.0.1", 7, "k" * 201), 422, "validation_failed")
        self.assertEqual(201, self.release("1.0.1", 7, "k" * 200)[0])
        bad_reset = {**RESET, "deployments": [{**RESET["deployments"][0], "windows": [False]}]}
        self.assert_error(call(self.app, "POST", "/_test/reset", bad_reset), 422, "validation_failed")
        self.assertEqual(7, call(self.app, "GET", "/summary", token="ops-token")[1]["day"])

    def test_stage_four_advisory_and_acceptance_check_order(self):
        amendment = "/advisories/A/amendments"
        self.assert_error(call(self.app, "POST", amendment, raw=b"{"), 401, "unauthenticated")
        self.assert_error(call(self.app, "POST", amendment, token="ops-token", raw=b"{"), 403, "forbidden")
        self.assert_error(call(self.app, "POST", amendment, token="feed-token", raw=b"{"), 404, "not_found")
        advisory = {"advisory_id": "A", "ecosystem": "heron", "package": "core", "day": 1,
                    "ranges": [{"introduced": None, "fixed": "2"}], "severity": 90, "likelihood": 200}
        self.assertEqual(201, call(self.app, "POST", "/advisories", advisory, "feed-token", "adv")[0])
        ranges = [{"introduced": None, "fixed": "2.0"}]
        changed = call(self.app, "POST", amendment, {"day": 2, "severity": 75, "ranges": ranges},
                       "feed-token", "amend")
        self.assertEqual((200, 2, ranges),
                         (changed[0], changed[1]["advisory"]["amended_day"], changed[1]["advisory"]["ranges"]))
        invalid = {"day": 1, "ranges": [{"introduced": None, "fixed": "1.0.0-rc.1"}]}
        self.assert_error(call(self.app, "POST", amendment, invalid, "feed-token", "amend"), 422, "validation_failed")
        acceptance = {"deployment_id": "app", "advisory_id": "A", "day": 2, "until": 10}
        self.assert_error(call(self.app, "POST", "/acceptances", acceptance, "blue-token", "same"), 404, "not_found")
        self.assert_error(call(self.app, "POST", "/acceptances", acceptance, "red-token", "same"), 409, "not_exposed")
        self.assert_error(call(self.app, "POST", "/acceptances", acceptance, "feed-token", "same"), 403, "forbidden")
        withdrawal = "/advisories/A/withdrawal"
        result = call(self.app, "POST", withdrawal, {"day": 3}, "feed-token", "withdraw")
        self.assertEqual((200, 3), (result[0], result[1]["advisory"]["withdrawn_day"]))
        refusal = call(self.app, "POST", amendment, {"day": 4, "severity": 60}, "feed-token", "refusal")
        self.assert_error(refusal, 409, "withdrawn")
        self.reopen()
        self.assertEqual(refusal, call(self.app, "POST", amendment, {"day": 4, "severity": 60}, "feed-token", "refusal"))
        self.assertEqual(result, call(self.app, "POST", withdrawal, {"day": 3}, "feed-token", "withdraw"))

    def test_late_scan_preserves_clock_and_known_cutoff_on_reimport(self):
        self.assertEqual(201, self.release("1.0.0", 0, "first")[0])
        self.assertEqual(201, self.release("2.0.0", 0, "second")[0])
        advisory = {"advisory_id": "A", "package": "core", "day": 1,
                    "ranges": [{"introduced": None, "fixed": "2.0.0"}], "severity": 95, "likelihood": 200}
        self.assertEqual(201, call(self.app, "POST", "/advisories", advisory, "feed-token", "adv")[0])
        self.assertEqual(200, self.scan("1.0.0", 10, "on-time")[0])
        accepted = {"deployment_id": "app", "advisory_id": "A", "day": 10, "until": 18}
        self.assertEqual(201, call(self.app, "POST", "/acceptances", accepted, "red-token", "accept")[0])
        self.assertEqual(201, call(self.app, "POST", "/plans", {"day": 20, "slots": 0}, "ops-token", "plan")[0])
        refusal = self.scan("2.0.0", 5, "too-late")
        self.assert_error(refusal, 409, "stale_time")
        with mock.patch.object(self.app.journal, "append", side_effect=OSError("simulated commit failure")):
            with self.assertRaises(OSError):
                self.scan("1.0.0", 6, "late")
        after_rollback = call(self.app, "GET", "/exposures?as_of=10", token="ops-token")[1]["exposures"][0]
        self.assertEqual(10, after_rollback["opened_day"])
        late = self.scan("1.0.0", 6, "late")
        self.assertEqual(200, late[0])
        self.assertEqual(10, late[1]["deployment"]["last_scan_day"])

        def assert_views():
            actual = call(self.app, "GET", "/exposures?as_of=10", token="ops-token")[1]["exposures"][0]
            known = call(self.app, "GET", "/exposures?as_of=10&known=19", token="ops-token")[1]["exposures"][0]
            self.assertEqual((6, 18, False), (actual["opened_day"], actual["accepted_until"], actual["overdue"]))
            self.assertEqual(10, known["opened_day"])
            current = call(self.app, "GET", "/summary", token="ops-token")[1]
            self.assertEqual((20, 1, 1425), (current["day"], current["overdue"], current["risk"]))
            self.assertEqual(late, self.scan("1.0.0", 6, "late"))
            self.assertEqual(refusal, self.scan("2.0.0", 5, "too-late"))

        self.reopen()
        assert_views()
        document = call(self.app, "GET", "/_test/export")[1]
        self.assertEqual((204, None), call(self.app, "POST", "/_test/import", document))
        assert_views()

    def test_refusals_and_scopes_survive_rotation_and_restart(self):
        first = self.release("1.0.0", 1, "shared")
        self.assertEqual(201, first[0])
        refusal = self.scan("2.0.0", 1, "shared")
        self.assert_error(refusal, 409, "unknown_release")
        self.assertEqual(201, self.release("2.0.0", 2, "new-release")[0])
        rotation = {"role": "feed", "token": "new-feed", "day": 3}
        expected_rotation = (200, {"token": {"role": "feed", "day": 3}})
        self.assertEqual(expected_rotation, call(self.app, "POST", "/tokens", rotation, "ops-token", "rotate"))
        self.reopen()
        self.assert_error(self.release("1.0.0", 1, "shared"), 401, "unauthenticated")
        self.assertEqual(first, self.release("1.0.0", 1, "shared", "new-feed"))
        self.assertEqual(refusal, self.scan("2.0.0", 1, "shared"))
        self.assertEqual(expected_rotation, call(self.app, "POST", "/tokens", rotation, "ops-token", "rotate"))
        self.assert_error(
            call(self.app, "POST", "/tokens", {"role": "scanner", "token": "feed-token", "day": 4}, "ops-token", "used"),
            409, "token_taken",
        )
        self.assertEqual(3, call(self.app, "GET", "/summary", token="ops-token")[1]["day"])

    def test_invalid_reset_duplicates_leave_existing_state_intact(self):
        self.assertEqual(201, self.release("1.0.0", 5, "before-reset")[0])
        invalid = [
            {**RESET, "teams": RESET["teams"] + [{"team_id": "red", "token": "different"}]},
            {**RESET, "deployments": RESET["deployments"] * 2},
            {**RESET, "deployments": [{**RESET["deployments"][0], "deployment_id": "red"}]},
            {**RESET, "feed_token": "red-token"},
        ]
        for reset in invalid:
            self.assert_error(call(self.app, "POST", "/_test/reset", reset), 422, "validation_failed")
        self.assertEqual(5, call(self.app, "GET", "/summary", token="ops-token")[1]["day"])

    def test_plan_integration_and_portable_state(self):
        self.assertEqual(201, self.release("1.0.0", 0, "first")[0])
        self.assertEqual(201, self.release("1.10.0", 0, "fix")[0])
        advisory = {
            "advisory_id": "A", "package": "core", "ranges": [{"introduced": None, "fixed": "1.10.0"}],
            "severity": 90, "likelihood": 200, "day": 0,
        }
        self.assertEqual(201, call(self.app, "POST", "/advisories", advisory, "feed-token", "adv")[0])
        self.assertEqual(200, self.scan("1.0.0", 1, "scan")[0])
        request = {"day": 2, "slots": 1}
        plan = call(self.app, "POST", "/plans", request, "ops-token", "plan")
        self.assertEqual(201, plan[0])
        self.assertEqual(
            [{"deployment_id": "app", "ecosystem": "plain", "package": "core", "version": "1.10.0"}],
            plan[1]["plan"]["upgrades"],
        )
        self.assertEqual(
            "1.0.0", call(self.app, "GET", "/deployments/app", token="red-token")[1]["deployment"]["packages"][0]["version"],
        )
        self.assert_error(call(self.app, "POST", "/plans", request, "ops-token", "new-plan"), 409, "already_planned")
        self.assertEqual(200, self.scan("1.10.0", 3, "installed")[0])
        document = call(self.app, "GET", "/_test/export")[1]
        other = Application(Path(self.directory.name) / "other.sqlite3")
        self.addCleanup(other.close)
        with mock.patch("server.planner.choose", side_effect=AssertionError("import must preserve the recorded plan")):
            self.assertEqual((204, None), call(other, "POST", "/_test/import", document))
        self.assertEqual(plan, call(other, "POST", "/plans", request, "ops-token", "plan"))
        self.assertEqual(
            call(self.app, "GET", "/summary", token="ops-token"), call(other, "GET", "/summary", token="ops-token"),
        )
        changed = {**document, "events": document["events"][:-1]}
        self.assert_error(call(other, "POST", "/_test/import", changed), 422, "validation_failed")
        self.assertEqual(document, call(other, "GET", "/_test/export")[1])
        self.assertEqual((204, None), call(other, "POST", "/_test/reset", RESET))
        self.assertEqual((201, {"plan": {"day": 2, "slots": 1, "upgrades": []}}),
                         call(other, "POST", "/plans", request, "ops-token", "plan"))

    def test_concurrent_replays_and_independent_writes(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
            same = list(pool.map(lambda _: self.release("1.0.0", 1, "one-key"), range(20)))
            versions = list(range(1, 21))
            distinct = list(pool.map(lambda index: self.release(f"2.0.{index}", 1, f"release-{index}"), versions))
        self.assertTrue(all(response == same[0] for response in same))
        self.assertEqual(201, same[0][0])
        self.assertTrue(all(response[0] == 201 for response in distinct))
        self.assertEqual(21, len(call(self.app, "GET", "/_test/export")[1]["events"]))

    def test_freeze_scopes_and_refusals_survive_rotation_and_import(self):
        freeze = {"deployment_id": "app", "from": 2, "until": 3, "day": 1}

        def submit(credential):
            return call(self.app, "POST", "/freezes", freeze, credential, "shared")

        self.assert_error(submit("feed-token"), 403, "forbidden")
        refused = submit("blue-token")
        self.assert_error(refused, 404, "not_found")
        expected = (201, {"freeze": freeze})
        self.assertEqual(expected, submit("red-token"))
        self.assertEqual(expected, submit("ops-token"))
        rotation = {"team_id": "red", "token": "next-red", "day": 3}
        self.assertEqual(200, call(self.app, "POST", "/tokens", rotation, "ops-token", "rotate")[0])
        document = call(self.app, "GET", "/_test/export")[1]
        self.assertEqual((204, None), call(self.app, "POST", "/_test/import", document))
        self.reopen()
        self.assertEqual(expected, submit("next-red"))
        self.assertEqual(refused, submit("blue-token"))
        self.assert_error(submit("red-token"), 401, "unauthenticated")
        self.assert_error(call(self.app, "POST", "/freezes", {**freeze, "until": 4}, "next-red", "shared"),
                          409, "idempotency_key_reuse")
        self.assertEqual([(2, 3), (2, 3)], self.app.fleet.state["freezes"]["app"])

    def test_shared_plan_slot_survives_restart_with_multiple_upgrades(self):
        app = RESET["deployments"][0]
        reset = {**RESET, "deployments": [app, {**app, "deployment_id": "other"}]}
        self.assertEqual((204, None), call(self.app, "POST", "/_test/reset", reset))
        identity = {"ecosystem": "heron", "package": "core"}
        for version in ("1.0", "2.0"):
            release = {**identity, "version": version, "day": 0}
            self.assertEqual(201, call(self.app, "POST", "/releases", release, "feed-token", version)[0])
        advisory = {**identity, "advisory_id": "A", "ranges": [{"introduced": None, "fixed": "2"}],
                    "severity": 90, "likelihood": 200, "day": 0}
        self.assertEqual(201, call(self.app, "POST", "/advisories", advisory, "feed-token", "adv")[0])
        for deployment_id in ("app", "other"):
            scan = {"day": 1, "packages": [{**identity, "version": "1.0.0"}]}
            self.assertEqual(200, call(self.app, "POST", f"/deployments/{deployment_id}/scans",
                                       scan, "scanner-token", deployment_id)[0])
        request = {"day": 2, "slots": 1}
        before = call(self.app, "POST", "/plans", request, "ops-token", "plan")
        self.assertEqual(201, before[0])
        self.assertCountEqual([{**identity, "deployment_id": deployment_id, "version": "2.0"}
                               for deployment_id in ("app", "other")], before[1]["plan"]["upgrades"])
        self.reopen()
        self.assertEqual(before, call(self.app, "POST", "/plans", request, "ops-token", "plan"))
        document = call(self.app, "GET", "/_test/export")[1]
        with mock.patch("server.planner.choose", side_effect=AssertionError("import must preserve the plan")):
            self.assertEqual((204, None), call(self.app, "POST", "/_test/import", document))
        self.assertEqual(before, call(self.app, "POST", "/plans", request, "ops-token", "plan"))

    def test_failed_commit_recovers_fleet_before_serving_another_request(self):
        self.assertEqual(201, self.release("1.0.0", 1, "first")[0])
        with mock.patch.object(self.app.journal, "append", side_effect=OSError("simulated commit failure")):
            with self.assertRaises(OSError):
                self.release("2.0.0", 9, "retry")
        self.assertEqual(1, call(self.app, "GET", "/summary", token="ops-token")[1]["day"])
        self.assertEqual(201, self.release("2.0.0", 2, "retry")[0])

    def test_historical_http_reads_after_same_day_writes_and_rollback(self):
        for version in ("1.0.0", "2.0.0"):
            self.assertEqual(201, self.release(version, 0, version)[0])
        advisory = {"advisory_id": "A", "package": "core", "ranges": [{"introduced": None, "fixed": "2.0.0"}],
                    "severity": 90, "likelihood": 200, "day": 1}
        self.assertEqual(201, call(self.app, "POST", "/advisories", advisory, "feed-token", "adv")[0])
        self.assertEqual(200, self.scan("1.0.0", 2, "install")[0])
        change = {"day": 2, "criticality": 5, "windows": [3]}
        self.assertEqual(200, call(self.app, "POST", "/deployments/app/changes", change, "ops-token", "change")[0])
        self.assertEqual(200, self.scan("2.0.0", 4, "fix")[0])
        with mock.patch.object(self.app.journal, "append", side_effect=OSError("simulated commit failure")):
            with self.assertRaises(OSError):
                self.scan("1.0.0", 9, "rollback")
        self.assert_error(call(self.app, "GET", "/summary?as_of=9", token="ops-token"), 422, "validation_failed")
        self.assert_error(call(self.app, "GET", "/deployments/app?as_of=x", token="blue-token"), 404, "not_found")
        self.assert_error(call(self.app, "GET", "/summary?as_of=x", token="red-token"), 403, "forbidden")
        for day in (2, 3):
            deploy = call(self.app, "GET", f"/deployments/app?as_of={day}", token="red-token")[1]["deployment"]
            self.assertEqual((5, [3], 2, "1.0.0"),
                             (deploy["criticality"], deploy["windows"], deploy["last_scan_day"],
                              deploy["packages"][0]["version"]))
            summary = call(self.app, "GET", f"/summary?as_of={day}", token="ops-token")[1]
            self.assertEqual({"day": day, "risk": 450, "open_exposures": 1, "overdue": 0, "exploited_open": 0}, summary)
        historical = call(self.app, "GET", "/exposures?as_of=3&ecosystem=plain&limit=1", token="red-token")[1]
        self.assertEqual(["core"], historical["exposures"][0]["via"])
        self.assertEqual([], call(self.app, "GET", "/exposures", token="red-token")[1]["exposures"])

    def test_plan_computation_leaves_readers_on_last_committed_day(self):
        entered = threading.Event()
        finish = threading.Event()

        def choose(state, day, slots):
            entered.set()
            self.assertTrue(finish.wait(3))
            self.assertEqual(0, state["day"])
            return []

        with mock.patch("server.planner.choose", side_effect=choose):
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                pending = pool.submit(call, self.app, "POST", "/plans", {"day": 2, "slots": 1}, "ops-token", "plan")
                try:
                    self.assertTrue(entered.wait(3))
                    read = pool.submit(call, self.app, "GET", "/summary", token="ops-token")
                    self.assertEqual(0, read.result(timeout=2)[1]["day"])
                finally:
                    finish.set()
                self.assertEqual(201, pending.result()[0])
        self.assertEqual(2, call(self.app, "GET", "/summary", token="ops-token")[1]["day"])

    def test_simultaneous_plan_round_trip_with_aliased_requirements(self):
        def write(path, body, credential, key, status):
            result = call(self.app, "POST", path, body, credential, key)
            self.assertEqual(status, result[0], result)
            return result

        releases = [
            ("core", "1.0", []), ("core", "2.0", []),
            ("worker", "1.0", [{"package": "core", "range": {"introduced": None, "fixed": "2"}}]),
            ("worker", "2.0", [{"package": "core", "range": {"introduced": "2.0.0", "fixed": None}}]),
        ]
        for package, version, requires in releases:
            body = {"day": 0, "ecosystem": "heron", "package": package, "version": version, "requires": requires}
            write("/releases", body, "feed-token", f"{package}/{version}", 201)
        advisory = {"day": 0, "ecosystem": "heron", "package": "core", "advisory_id": "A", "severity": 90,
                    "likelihood": 100, "ranges": [{"introduced": None, "fixed": "2"}]}
        write("/advisories", advisory, "feed-token", "adv", 201)
        scan = {"day": 1, "packages": [{"ecosystem": "heron", "package": p, "version": "1"}
                                       for p in ("core", "worker")]}
        write("/deployments/app/scans", scan, "scanner-token", "scan", 200)
        plan_request = {"day": 2, "slots": 2}
        plan = write("/plans", plan_request, "ops-token", "plan", 201)
        self.assertCountEqual([("core", "2.0"), ("worker", "2.0")],
                              [(item["package"], item["version"]) for item in plan[1]["plan"]["upgrades"]])
        document = call(self.app, "GET", "/_test/export")[1]
        with mock.patch("server.planner.choose", side_effect=AssertionError("import must preserve the recorded plan")):
            write("/_test/import", document, None, None, 204)
            self.reopen()
            self.assertEqual(plan, write("/plans", plan_request, "ops-token", "plan", 201))


class HttpRestartTest(unittest.TestCase):
    def _http(self, port, method, path, body=None, headers=None, chunked=False):
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        try:
            connection.request(method, path, body=body, headers=headers or {}, encode_chunked=chunked)
            response = connection.getresponse()
            return response.status, response.read()
        finally:
            connection.close()

    def _start(self, directory, *, stage=None, database="http.sqlite3"):
        with socket.socket() as candidate:
            candidate.bind(("127.0.0.1", 0))
            port = candidate.getsockname()[1]
        env = {**os.environ, "PORT": str(port), "EXPOSURE_DB": str(Path(directory) / database)}
        here = Path(__file__).resolve().parent
        server = (here if stage is None else here.parent / f"stage-{stage}") / "server.py"
        if not server.is_file():
            self.skipTest(f"Stage {stage} source is needed for this compatibility test")
        child = subprocess.Popen(
            [sys.executable, "-B", str(server)],
            env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        self.addCleanup(self._stop, child)
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline and child.poll() is None:
            try:
                if self._http(port, "GET", "/health")[0] == 200:
                    return child, port
            except OSError:
                time.sleep(0.05)
        self.fail(f"server did not become healthy (exit status {child.poll()})")

    @staticmethod
    def _stop(child):
        if child.poll() is None:
            child.kill()
        child.wait(timeout=10)

    def test_http_response_survives_abrupt_restart(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        child, port = self._start(directory.name)
        dashboard_status, dashboard = self._http(port, "GET", "/dashboard")
        self.assertEqual(200, dashboard_status)
        self.assertIn(b'data-testid="dashboard-token"', dashboard)
        self.assertEqual((204, b""), self._http(port, "POST", "/_test/reset", json.dumps(RESET)))
        headers = {"Authorization": "Bearer feed-token", "Idempotency-Key": "retained"}
        body = b'{"package":"core","version":"1.2.3","day":9}'
        before = self._http(port, "POST", "/releases", iter([body[:20], body[20:]]), headers, chunked=True)
        self.assertEqual(201, before[0])
        self._stop(child)
        _, port = self._start(directory.name)
        self.assertEqual(before, self._http(port, "POST", "/releases", body, headers))
        summary = self._http(port, "GET", "/summary", headers={"Authorization": "Bearer ops-token"})
        self.assertEqual(9, json.loads(summary[1])["day"])

    def test_real_stage_one_replies_survive_import_reexport_and_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            legacy, legacy_port = self._start(directory, stage=1, database="legacy.sqlite3")
            self.assertEqual((204, b""), self._http(legacy_port, "POST", "/_test/reset", json.dumps(RESET)))
            advisory = {"advisory_id": "A", "package": "core", "ranges": [{"introduced": None, "fixed": "2.0.0"}],
                        "severity": 90, "likelihood": 200, "day": 0}
            scan = {"day": 0, "packages": [{"package": "core", "version": "1.0.0"}]}
            requests = [
                ("/deployments/app/scans", scan, "scanner-token", "refused", 409),
                ("/releases", {"package": "core", "version": "1.0.0", "day": 0}, "feed-token", "release", 201),
                ("/releases", {"package": "core", "version": "2.0.0", "day": 0}, "feed-token", "fix", 201),
                ("/advisories", advisory, "feed-token", "adv", 201),
                ("/deployments/app/scans", scan, "scanner-token", "scan", 200),
                ("/plans", {"day": 2, "slots": 1}, "ops-token", "plan", 201),
                ("/tokens", {"role": "feed", "token": "rotated", "day": 3}, "ops-token", "rotate", 200),
            ]
            history = []
            for path, body, credential, key, expected in requests:
                headers = {"Authorization": "Bearer " + credential, "Idempotency-Key": key}
                response = self._http(legacy_port, "POST", path, json.dumps(body), headers)
                self.assertEqual(expected, response[0])
                if credential == "feed-token":
                    headers["Authorization"] = "Bearer rotated"
                history.append((path, body, headers, response))
            legacy_export = self._http(legacy_port, "GET", "/_test/export")[1]
            self._stop(legacy)

            current, port = self._start(directory)
            self.assertEqual((204, b""), self._http(port, "POST", "/_test/import", legacy_export))
            newer = {"package": "core", "version": "3.0.0", "day": 4}
            feed = {"Authorization": "Bearer rotated", "Idempotency-Key": "new-release"}
            response = self._http(port, "POST", "/releases", json.dumps(newer), feed)
            self.assertEqual((201, {"release": {**newer, "ecosystem": "plain", "requires": []}}),
                             (response[0], json.loads(response[1])))
            history.append(("/releases", newer, feed, response))
            self._stop(current)
            restarted, port = self._start(directory)
            try:
                for path, body, headers, original in history:
                    self.assertEqual(original, self._http(port, "POST", path, json.dumps(body), headers))
                result = self._http(port, "GET", "/exposures?ecosystem=plain",
                                    headers={"Authorization": "Bearer ops-token"})
                self.assertEqual("plain", json.loads(result[1])["exposures"][0]["ecosystem"])
                past = self._http(port, "GET", "/exposures?as_of=0",
                                  headers={"Authorization": "Bearer ops-token"})
                self.assertEqual(["core"], json.loads(past[1])["exposures"][0]["via"])
                reexport = self._http(port, "GET", "/_test/export")[1]
            finally:
                self._stop(restarted)
            target, port = self._start(directory, database="fresh.sqlite3")
            try:
                self.assertEqual((204, b""), self._http(port, "POST", "/_test/import", reexport))
                for path, body, headers, original in history:
                    self.assertEqual(original, self._http(port, "POST", path, json.dumps(body), headers))
            finally:
                self._stop(target)

    def test_real_stage_two_history_boundary_survives_restart_reexport_and_reset(self):
        with tempfile.TemporaryDirectory() as directory:
            first, first_port = self._start(directory, stage=1, database="stage-one.sqlite3")
            self.assertEqual((204, b""), self._http(first_port, "POST", "/_test/reset", json.dumps(RESET)))
            first_release = '{"package":"worker","version":"1.0.0","day":0}'
            first_headers = {"Authorization": "Bearer feed-token", "Idempotency-Key": "stage-one-release"}
            first_response = self._http(first_port, "POST", "/releases", first_release, first_headers)
            self.assertEqual(201, first_response[0])
            first_export = self._http(first_port, "GET", "/_test/export")[1]
            self._stop(first)
            legacy, legacy_port = self._start(directory, stage=2, database="stage-two.sqlite3")
            ops = {"Authorization": "Bearer ops-token"}
            self.assertEqual((204, b""), self._http(legacy_port, "POST", "/_test/import", first_export))
            package = {"ecosystem": "heron", "package": "core"}
            scan = {"day": 1, "packages": [{**package, "version": "1.0.0"}]}
            advisory = {**package, "day": 0, "advisory_id": "A", "ranges": [{"introduced": None, "fixed": "2"}],
                        "severity": 90, "likelihood": 200}
            writes = [
                ("/deployments/app/scans", {**scan, "day": 0}, "scanner-token", 409),
                ("/releases", {**package, "version": "1.0", "day": 0}, "feed-token", 201),
                ("/releases", {**package, "version": "2.0", "day": 0}, "feed-token", 201),
                ("/advisories", advisory, "feed-token", 201),
                ("/deployments/app/scans", scan, "scanner-token", 200),
                ("/plans", {"day": 2, "slots": 1}, "ops-token", 201),
                ("/deployments/app/changes", {"day": 4, "windows": [1, 2]}, "ops-token", 200),
            ]
            original = [("/releases", first_release, first_headers, first_response)]
            for index, (path, body, credential, status) in enumerate(writes):
                raw = json.dumps(body)
                headers = {"Authorization": "Bearer " + credential, "Idempotency-Key": f"old-{index}"}
                response = self._http(legacy_port, "POST", path, raw, headers)
                self.assertEqual(status, response[0])
                original.append((path, raw, headers, response))
            legacy_export = self._http(legacy_port, "GET", "/_test/export")[1]
            self._stop(legacy)

            current, port = self._start(directory)
            self.assertEqual((204, b""), self._http(port, "POST", "/_test/import", legacy_export))
            new_change = {"day": 4, "criticality": 5}
            self.assertEqual(200, self._http(port, "POST", "/deployments/app/changes", json.dumps(new_change),
                                             {**ops, "Idempotency-Key": "same-day"})[0])
            fixed = {"day": 6, "packages": [{**package, "version": "2"}]}
            scanner = {"Authorization": "Bearer scanner-token", "Idempotency-Key": "fixed"}
            self.assertEqual(200, self._http(port, "POST", "/deployments/app/scans", json.dumps(fixed), scanner)[0])
            revised = {**scan, "day": 0}
            revised_headers = {**scanner, "Idempotency-Key": "late-before-history-floor"}
            self.assertEqual(200, self._http(port, "POST", "/deployments/app/scans",
                                             json.dumps(revised), revised_headers)[0])
            current_export = self._http(port, "GET", "/_test/export")[1]
            self._stop(current)

            def assert_migrated(port):
                self.assertEqual(422, self._http(port, "GET", "/summary?as_of=3", headers=ops)[0])
                summary = json.loads(self._http(port, "GET", "/summary?as_of=5", headers=ops)[1])
                self.assertEqual((5, 1, 450), (summary["day"], summary["open_exposures"], summary["risk"]))
                exposure = json.loads(self._http(port, "GET", "/exposures?as_of=4", headers=ops)[1])["exposures"][0]
                self.assertEqual((0, "heron", "1.0.0", ["core"]),
                                 (exposure["opened_day"], exposure["ecosystem"], exposure["version"], exposure["via"]))
                past = json.loads(self._http(port, "GET", "/exposures?as_of=4&known=4", headers=ops)[1])
                self.assertEqual(1, past["exposures"][0]["opened_day"])
                for path, raw, headers, response in original:
                    self.assertEqual(response, self._http(port, "POST", path, raw, headers))

            restarted, port = self._start(directory)
            assert_migrated(port)
            self.assertEqual(current_export, self._http(port, "GET", "/_test/export")[1])
            self._stop(restarted)
            target, port = self._start(directory, database="migrated.sqlite3")
            try:
                self.assertEqual((204, b""), self._http(port, "POST", "/_test/import", current_export))
                assert_migrated(port)
                self.assertEqual((204, b""), self._http(port, "POST", "/_test/reset", json.dumps(RESET)))
                self.assertEqual(200, self._http(port, "GET", "/summary?as_of=0", headers=ops)[0])
            finally:
                self._stop(target)

    def test_real_stage_three_preserves_both_migration_floors_and_old_refusals(self):
        with tempfile.TemporaryDirectory() as directory:
            old, old_port = self._start(directory, stage=2, database="s2.sqlite3")
            self.assertEqual((204, b""), self._http(old_port, "POST", "/_test/reset", json.dumps(RESET)))

            def post(port, path, body, caller, key):
                headers = {"Authorization": f"Bearer {caller}-token", "Idempotency-Key": key}
                return self._http(port, "POST", path, json.dumps(body), headers)

            def read(port, path):
                return self._http(port, "GET", path, headers={"Authorization": "Bearer ops-token"})

            package = {"ecosystem": "heron", "package": "core"}
            advisory = {**package, "advisory_id": "A", "day": 4, "severity": 95, "likelihood": 200,
                        "ranges": [{"introduced": None, "fixed": "2"}]}
            for version in ("1.0", "2.0"):
                self.assertEqual(201, post(old_port, "/releases", {**package, "version": version, "day": 4},
                                           "feed", version)[0])
            self.assertEqual(201, post(old_port, "/advisories", advisory, "feed", "adv")[0])
            old_export = self._http(old_port, "GET", "/_test/export")[1]
            self._stop(old)

            legacy, legacy_port = self._start(directory, stage=3, database="s3.sqlite3")
            self.assertEqual((204, b""), self._http(legacy_port, "POST", "/_test/import", old_export))
            scan_path = "/deployments/app/scans"
            scan = {"day": 5, "packages": [{**package, "version": "1"}]}
            old_scan = post(legacy_port, scan_path, scan, "scanner", "scan")
            self.assertEqual(200, old_scan[0])
            self.assertEqual(200, post(legacy_port, "/deployments/app/changes", {"day": 8, "criticality": 5},
                                       "ops", "change")[0])
            old_stale_scan = {**scan, "day": 7}
            stale = post(legacy_port, scan_path, old_stale_scan, "scanner", "historical-refusal")
            self.assertEqual(409, stale[0])
            exploited = {"day": 8}
            exploit_path = "/advisories/A/exploited"
            old_exploit = post(legacy_port, exploit_path, exploited, "feed", "old-exploit")
            self.assertEqual(200, old_exploit[0])
            legacy_export = self._http(legacy_port, "GET", "/_test/export")[1]
            self._stop(legacy)

            current, port = self._start(directory)
            self.assertEqual((204, b""), self._http(port, "POST", "/_test/import", legacy_export))
            self.assertEqual(201, post(port, "/plans", {"day": 15, "slots": 0}, "ops", "clock")[0])
            fixed = {"day": 8, "packages": [{**package, "version": "2"}]}
            late = post(port, scan_path, fixed, "scanner", "at-cutoff")
            self.assertEqual(200, late[0])
            self._stop(current)

            def assert_migrated(port):
                self.assertEqual(422, read(port, "/summary?as_of=3")[0])
                self.assertEqual(422, read(port, "/summary?as_of=7&known=7")[0])
                self.assertEqual(1, json.loads(read(port, "/summary?as_of=7")[1])["open_exposures"])
                self.assertEqual(1, json.loads(read(port, "/summary?as_of=8&known=8")[1])["open_exposures"])
                self.assertEqual(0, json.loads(read(port, "/summary?as_of=8")[1])["open_exposures"])
                self.assertEqual("stale_time", json.loads(post(port, scan_path, old_stale_scan,
                                                             "scanner", "below-cutoff")[1])["error"]["code"])
                self.assertEqual(stale, post(port, scan_path, old_stale_scan, "scanner", "historical-refusal"))
                self.assertEqual(old_scan, post(port, scan_path, scan, "scanner", "scan"))
                self.assertEqual(old_exploit, post(port, exploit_path, exploited, "feed", "old-exploit"))
                self.assertEqual(late, post(port, scan_path, fixed, "scanner", "at-cutoff"))
                advisory = json.loads(read(port, "/advisories/A")[1])["advisory"]
                self.assertEqual((None, None), (advisory["amended_day"], advisory["withdrawn_day"]))

            restarted, port = self._start(directory)
            assert_migrated(port)
            reexport = self._http(port, "GET", "/_test/export")[1]
            self._stop(restarted)
            target, port = self._start(directory, database="fresh.sqlite3")
            try:
                self.assertEqual((204, b""), self._http(port, "POST", "/_test/import", reexport))
                assert_migrated(port)
                self.assertEqual((204, b""), self._http(port, "POST", "/_test/reset", json.dumps(RESET)))
                self.assertEqual(200, read(port, "/summary?as_of=0&known=0")[0])
            finally:
                self._stop(target)


if __name__ == "__main__":
    unittest.main()
