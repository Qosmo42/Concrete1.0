import concurrent.futures
import http.client
import json
import os
import socket
import subprocess
import sys
import tempfile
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
            self.assertEqual((201, {"release": {**newer, "ecosystem": "plain"}}),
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


if __name__ == "__main__":
    unittest.main()
