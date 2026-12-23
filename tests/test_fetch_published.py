"""Tests for the published-model entry (fetch_published.py) against a SIMULATED service.

No network, no Azure CLI, no tenant: they run in CI. They prove the safety property that matters (read-only) and the permission
cascade (full / no-formulas / blocked) without ever touching a real workspace.
"""
import base64
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

import fetch_published as fp  # noqa: E402
from pbv import tmdl  # noqa: E402

W = "00000000-0000-4000-8000-0000000000a1"   # fabricated ids (the 00000000 prefix is the project's synthetic marker)
M = "00000000-0000-4000-8000-0000000000a2"
OP = "00000000-0000-4000-8000-0000000000a3"
BASE = "https://api.fabric.microsoft.com"


def b64(text):
    return base64.b64encode(text.encode("utf-8")).decode("ascii")


class FakeService:
    """Records every request; answers like the Fabric API for a configurable scenario."""

    def __init__(self, scenario="full", workspaces=None, models=None):
        self.scenario = scenario
        self.calls = []
        self.workspaces = workspaces if workspaces is not None else [{"id": W, "displayName": "Sim Workspace"}]
        self.models = models if models is not None else [{"id": M, "displayName": "Sim Model"}]
        self.polls = 0

    def call(self, method, url):
        fp.assert_read_only(method, url)   # the REAL guard runs on every simulated call
        self.calls.append((method, url))
        path = url.split(BASE)[1].split("?")[0]
        if method == "GET" and path == "/v1/workspaces":
            return 200, {}, {"value": self.workspaces}
        if method == "GET" and path == f"/v1/workspaces/{W}/semanticModels":
            return 200, {}, {"value": self.models}
        if method == "POST" and path.endswith("/getDefinition"):
            if self.scenario == "denied":
                return 404, {}, {"errorCode": "EntityNotFound"}
            if self.scenario == "forbidden":
                return 403, {}, {"errorCode": "InsufficientPrivileges"}
            if self.scenario == "sync":
                return 200, {}, {"definition": {"parts": self.parts()}}
            return 202, {"Location": f"{BASE}/v1/operations/{OP}", "Retry-After": "0"}, {}
        if method == "GET" and path == f"/v1/operations/{OP}":
            self.polls += 1
            return 200, {"Retry-After": "0"}, {"status": "Running" if self.polls < 2 else "Succeeded"}
        if method == "GET" and path == f"/v1/operations/{OP}/result":
            return 200, {}, {"definition": {"parts": self.parts()}}
        return 500, {}, {"errorCode": "unexpected"}

    @staticmethod
    def parts():
        return [
            {"path": "definition/model.tmdl", "payload": b64("model Model\n\tculture: en-US\n\nref table Medidas\n"), "payloadType": "InlineBase64"},
            {"path": "definition/tables/Medidas.tmdl", "payload": b64("table Medidas\n\n\tmeasure Total = SUM( T[x] )\n\t\tlineageTag: 00000000-0000-4000-8000-000000000001\n"), "payloadType": "InlineBase64"},
            {"path": "definition.pbism", "payload": b64('{"version":"4.2"}'), "payloadType": "InlineBase64"},
            {"path": ".platform", "payload": b64("{}"), "payloadType": "InlineBase64"},
        ]


class TestReadOnlyGuard(unittest.TestCase):
    def test_allows_only_the_known_reads(self):
        fp.assert_read_only("GET", f"{BASE}/v1/workspaces")
        fp.assert_read_only("GET", f"{BASE}/v1/workspaces/{W}/semanticModels")
        fp.assert_read_only("GET", f"{BASE}/v1/operations/{OP}")
        fp.assert_read_only("GET", f"{BASE}/v1/operations/{OP}/result")
        fp.assert_read_only("POST", f"{BASE}/v1/workspaces/{W}/semanticModels/{M}/getDefinition")
        fp.assert_read_only("POST", f"{BASE}/v1/workspaces/{W}/semanticModels/{M}/getDefinition?format=TMDL")

    def test_refuses_every_write_and_delete(self):
        bad = [
            ("DELETE", f"{BASE}/v1/workspaces/{W}"),
            ("DELETE", f"{BASE}/v1/workspaces/{W}/semanticModels/{M}"),
            ("PUT", f"{BASE}/v1/workspaces/{W}/semanticModels/{M}"),
            ("PATCH", f"{BASE}/v1/workspaces/{W}/semanticModels/{M}"),
            ("POST", f"{BASE}/v1/workspaces"),
            ("POST", f"{BASE}/v1/workspaces/{W}/semanticModels"),
            ("POST", f"{BASE}/v1/workspaces/{W}/semanticModels/{M}/updateDefinition"),
            ("POST", f"{BASE}/v1/workspaces/{W}/semanticModels/{M}/refresh"),
            ("POST", f"{BASE}/v1/workspaces/{W}/semanticModels/{M}/bindConnection"),
            ("POST", f"{BASE}/v1/workspaces/{W}/git/commitToGit"),
            ("POST", f"{BASE}/v1/workspaces/{W}/roleAssignments"),
            ("GET", f"{BASE}/v1/workspaces/{W}/roleAssignments"),       # not needed -> not allowed
            ("GET", f"{BASE}/v1/workspaces/{W}/items"),
        ]
        for method, url in bad:
            with self.assertRaises(PermissionError, msg=f"{method} {url}"):
                fp.assert_read_only(method, url)

    def test_refuses_other_hosts_and_schemes(self):
        for url in ("https://api.powerbi.com/v1/workspaces", "http://api.fabric.microsoft.com/v1/workspaces",
                    "https://evil.example.com/v1/workspaces", "https://api.fabric.microsoft.com.evil.example/v1/workspaces"):
            with self.assertRaises(PermissionError, msg=url):
                fp.assert_read_only("GET", url)

    def test_cluster_host_is_allowed_only_for_operation_polling(self):
        # real behaviour observed: the service returns a cluster host in 'Location' for the long-running operation
        host = "https://wabi-test-region-redirect.analysis.windows.net"   # fabricated region; the real shape is wabi-<region>-redirect
        fp.assert_read_only("GET", f"{host}/v1/operations/{OP}")
        fp.assert_read_only("GET", f"{host}/v1/operations/{OP}/result")
        bad = [
            ("POST", f"{host}/v1/operations/{OP}"),                                   # no POST on the cluster host
            ("DELETE", f"{host}/v1/operations/{OP}"),
            ("GET", f"{host}/v1/workspaces"),                                          # only operation paths
            ("GET", f"{host}/v1/workspaces/{W}/semanticModels"),
            ("GET", "https://wabi-test-region-redirect.analysis.windows.net.evil.example/v1/operations/" + OP),
            ("GET", "https://evil-wabi-x.analysis.windows.net.attacker.io/v1/operations/" + OP),
            ("GET", "https://notwabi.analysis.windows.net/v1/operations/" + OP),       # must start with 'wabi-'
            ("GET", "http://wabi-test-region-redirect.analysis.windows.net/v1/operations/" + OP),
        ]
        for method, url in bad:
            with self.assertRaises(PermissionError, msg=f"{method} {url}"):
                fp.assert_read_only(method, url)

    def test_getdefinition_only_accepts_the_format_parameter(self):
        base = f"{BASE}/v1/workspaces/{W}/semanticModels/{M}/getDefinition"
        for q in ("?format=PBIR", "?foo=bar", "?format=TMDL&x=1"):
            with self.assertRaises(PermissionError, msg=q):
                fp.assert_read_only("POST", base + q)

    def test_guard_runs_inside_the_real_client(self):
        # the production Client must refuse a forbidden call BEFORE any network access
        c = fp.Client("token-not-used", fp.make_ssl_context(None))
        with self.assertRaises(PermissionError):
            c.call("DELETE", f"{BASE}/v1/workspaces/{W}")


class TestCascade(unittest.TestCase):
    def test_resolve_by_name_and_by_guid(self):
        s = FakeService()
        r = fp.resolve(s, "Sim Workspace", "Sim Model")
        self.assertEqual((r["status"], r["workspaceId"], r["modelId"]), ("ok", W, M))
        r = fp.resolve(FakeService(), W, M)
        self.assertEqual(r["status"], "ok")

    def test_resolve_is_blocked_when_not_found_or_ambiguous(self):
        self.assertEqual(fp.resolve(FakeService(), "Other", "Sim Model")["status"], "blocked")
        self.assertEqual(fp.resolve(FakeService(), "Sim Workspace", "Other")["status"], "blocked")
        dup = FakeService(models=[{"id": M, "displayName": "Sim Model"}, {"id": OP, "displayName": "Sim Model"}])
        r = fp.resolve(dup, "Sim Workspace", "Sim Model")
        self.assertEqual(r["status"], "blocked")
        self.assertIn("share that name", r["reason"])

    def test_full_mode_long_running_operation(self):
        s = FakeService("lro")
        state, parts = fp.get_definition(s, W, M, max_wait=30)
        self.assertEqual(state, "full")
        self.assertEqual(len(parts), 4)
        self.assertGreaterEqual(s.polls, 2)

    def test_full_mode_synchronous_answer(self):
        state, parts = fp.get_definition(FakeService("sync"), W, M)
        self.assertEqual(state, "full")

    def test_denied_modes(self):
        for scenario in ("denied", "forbidden"):
            state, detail = fp.get_definition(FakeService(scenario), W, M)
            self.assertEqual(state, "denied", scenario)
            self.assertIn("errorCode", detail)

    def test_only_reads_were_issued_in_every_scenario(self):
        for scenario in ("lro", "sync", "denied", "forbidden"):
            s = FakeService(scenario)
            r = fp.resolve(s, "Sim Workspace", "Sim Model")
            fp.get_definition(s, r["workspaceId"], r["modelId"], max_wait=30)
            for method, url in s.calls:
                self.assertIn(method, ("GET", "POST"))
                if method == "POST":
                    self.assertTrue(url.split("?")[0].endswith("/getDefinition"), url)


class TestWriteParts(unittest.TestCase):
    def test_writes_tmdl_and_skips_service_metadata(self):
        with tempfile.TemporaryDirectory() as d:
            n = fp.write_parts(FakeService.parts(), os.path.join(d, "M.SemanticModel"))
            self.assertEqual(n, 3)  # .platform skipped
            m = tmdl.load_model(os.path.join(d, "M.SemanticModel", "definition"))
            self.assertEqual([t["name"] for t in m["tables"]], ["Medidas"])
            self.assertEqual(m["tables"][0]["measures"][0]["name"], "Total")
            self.assertFalse(os.path.exists(os.path.join(d, "M.SemanticModel", ".platform")))

    def test_refuses_path_traversal(self):
        evil = [{"path": "definition/../../escape.txt", "payload": b64("x"), "payloadType": "InlineBase64"}]
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(SystemExit):
                fp.write_parts(evil, os.path.join(d, "M.SemanticModel"))
            self.assertFalse(os.path.exists(os.path.join(d, "escape.txt")))

    def test_refuses_non_inline_payloads(self):
        parts = [{"path": "definition/model.tmdl", "payload": "x", "payloadType": "Reference"}]
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(SystemExit):
                fp.write_parts(parts, os.path.join(d, "M.SemanticModel"))


class TestSecrets(unittest.TestCase):
    def test_token_is_never_written_or_printed_by_the_module(self):
        with open(os.path.join(ROOT, "scripts", "fetch_published.py"), encoding="utf-8") as fh:
            src = fh.read()
        # the token only travels in memory: no file write of it, no print/log of it
        self.assertNotIn("open(token", src)
        self.assertNotRegex(src, r"print\([^)]*(token|_token)")
        self.assertIn("never written to disk", src)

    def test_tls_verification_is_not_disabled(self):
        with open(os.path.join(ROOT, "scripts", "fetch_published.py"), encoding="utf-8") as fh:
            src = fh.read()
        self.assertNotIn("CERT_NONE", src)
        self.assertNotIn("check_hostname = False", src)
        self.assertNotIn("_create_unverified_context", src)


if __name__ == "__main__":
    unittest.main()
