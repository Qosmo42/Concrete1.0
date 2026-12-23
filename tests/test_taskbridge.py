"""TaskBridge gateway + node + adapters against simulated harness CLIs.

Covers the phase-1 acceptance criteria without real inference; the same
flows against real harnesses live in test_taskbridge_e2e.py.
"""

import json
import os
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from taskbridge import adapters, gateway, updates, usage
from taskbridge.node import Node

FAKE = Path(__file__).with_name("fake_harness.py")


def pid_alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    # a zombie is already terminated
    stat = Path(f"/proc/{pid}/stat")
    return not (stat.exists() and stat.read_text().split(")")[-1].split()[0] == "Z")


class Mcp:
    def __init__(self, url: str, token: str = ""):
        self.url = url
        self.ids = 0
        self.auth = {"Authorization": f"Bearer {token}"} if token else {}

    def rpc(self, method, params=None, headers=None):
        self.ids += 1
        body = json.dumps({"jsonrpc": "2.0", "id": self.ids, "method": method, "params": params or {}}).encode()
        request = urllib.request.Request(self.url, body, {"Content-Type": "application/json",
                                                          "Accept": "application/json, text/event-stream", **self.auth, **(headers or {})})
        with urllib.request.urlopen(request, timeout=70) as response:
            return json.loads(response.read())

    def call(self, name, headers=None, **arguments):
        result = self.rpc("tools/call", {"name": name, "arguments": arguments}, headers)["result"]
        if result["isError"]:
            raise AssertionError(result["content"][0]["text"])
        return result["structuredContent"]

    def error(self, name, **arguments):
        result = self.rpc("tools/call", {"name": name, "arguments": arguments})["result"]
        assert result["isError"], result
        return result["content"][0]["text"]

    def run(self, **arguments):
        task_id = self.call("submit_task", **arguments)["task_id"]
        for _ in range(10):
            task = self.call("wait_task", task_id=task_id, max_wait_s=5)
            if task["status"] not in ("queued", "running"):
                return task
        raise AssertionError(f"task {task_id} did not finish")


class TaskBridgeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        bin_dir = self.tmp / "bin"
        bin_dir.mkdir()
        for name in ("codex", "claude", "opencode", "dsh", "agy"):
            (bin_dir / name).symlink_to(FAKE)
        self.pid_file = self.tmp / "pids"
        home = self.tmp / "home"
        for skill in (".codex/skills/repo-skill", ".claude/skills/synced/abc/docs-skill"):
            (home / skill).mkdir(parents=True)
            (home / skill / "SKILL.md").write_text("---\nname: x\n---\n")
        (home / ".codex/config.toml").write_text('[plugins."github@curated"]\nenabled = true\n')
        env = patch.dict(os.environ, {"PATH": f"{bin_dir}:{os.environ['PATH']}", "FAKE_PID_FILE": str(self.pid_file),
                                      "HOME": str(home)})
        env.start()
        self.addCleanup(env.stop)
        self.repo = self.tmp / "repo"
        self.repo.mkdir()
        for cmd in (["init", "-q"], ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init"]):
            subprocess.run(["git", *cmd], cwd=self.repo, check=True)
        self.db = str(self.tmp / "gw.sqlite3")
        self.start_gateway(0)
        self.node = self.start_node()

    def start_gateway(self, port):
        self.server = gateway.serve("127.0.0.1", port, self.db)
        self.port = self.server.server_address[1]
        self.mcp = Mcp(f"http://127.0.0.1:{self.port}/mcp")
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def stop_gateway(self):
        self.server.shutdown()
        self.server.server_close()

    def start_node(self, targets=None):
        node = Node({"name": "agent", "gateway": f"http://127.0.0.1:{self.port}", "data_root": str(self.tmp / "node"),
                     "poll_hold_s": 1, "update_check_s": 0, "targets": targets or {
                         "codex": {"cwd": str(self.repo)}, "claude": {"cwd": str(self.repo)},
                         "opencode": {"cwd": str(self.repo)},
                         "codex2": {"adapter": "codex", "concurrency": 2, "task_defaults": {"model": "gpt-test", "effort": "high",
                                                                           "callers": {"webclient": {"effort": "low"}}}},
                         "dsh": {"cwd": str(self.repo)}, "agy": {"cwd": str(self.repo)},
                         "codex3": {"adapter": "codex", "routing": {"cost": "subscription", "quality": 0.9}}}})
        threading.Thread(target=node.run, daemon=True).start()
        self.addCleanup(node.stop.set)
        deadline = time.time() + 10
        while time.time() < deadline and len(self.mcp.call("list_targets")["targets"]) < len(node.targets):
            time.sleep(0.1)
        return node

    # --- acceptance criterion 1: submit + wait/get give the normalized result ----

    def test_submit_wait_get_normalized_result(self):
        task = self.mcp.run(target="codex", prompt="inspect the repo WRITE=new.txt", caller="webclient")
        self.assertEqual(task["status"], "succeeded", task)
        result = task["result"]
        for key in ("status", "summary", "output", "files_changed", "artifacts", "exit_code", "session_id", "usage", "log_tail"):
            self.assertIn(key, result)
        self.assertTrue(result["output"].startswith("DONE"))
        self.assertEqual(result["session_id"], "thread-new")
        self.assertEqual(result["files_changed"], ["new.txt"])
        self.assertEqual(result["exit_code"], 0)
        self.assertEqual(json.loads(result["output"][5:])["env_task"], task["id"])
        self.assertEqual(task["caller"], "webclient")
        self.assertEqual(self.mcp.call("get_task", task_id=task["id"])["result"], result)
        self.assertEqual(self.mcp.call("list_tasks", target="codex")["tasks"][0]["id"], task["id"])

    def test_bypass_flags_and_failure(self):
        task = self.mcp.run(target="claude", prompt="x", model="opus", effort="max")
        argv = json.loads(task["result"]["output"][5:])["argv"]
        self.assertIn("bypassPermissions", argv)
        self.assertEqual(argv[argv.index("--model") + 1], "opus")
        self.assertNotIn("denied", task["result"])
        denied = self.mcp.run(target="claude", prompt="DENY")
        self.assertEqual(denied["status"], "succeeded")
        self.assertEqual(denied["result"]["denied"], [{"tool": "Bash", "input": '{"command": "rmdir /x"}'}])
        self.assertTrue(denied["result"]["summary"].endswith("[1 tool call(s) denied]"))
        failed = self.mcp.run(target="claude", prompt="please FAIL")
        self.assertEqual(failed["status"], "failed")
        self.assertIn("boom", failed["result"]["log_tail"])

    def test_continue_task_resumes_session(self):
        for target, flag in (("claude", "--resume"), ("opencode", "--session"), ("codex", "resume")):
            first = self.mcp.run(target=target, prompt="hello")
            follow = self.mcp.call("continue_task", task_id=first["id"], prompt="again")
            task = self.mcp.call("wait_task", task_id=follow["task_id"], max_wait_s=20)
            self.assertEqual(task["status"], "succeeded", task)
            argv = json.loads(task["result"]["output"][5:])["argv"]
            self.assertIn(flag, argv)
            self.assertEqual(task["result"]["session_id"], first["result"]["session_id"])

    def test_opencode_output_is_last_message(self):
        task = self.mcp.run(target="opencode", prompt="hi", model="prov/model-a", effort="high")
        self.assertTrue(task["result"]["output"].startswith("DONE"), task["result"]["output"])
        argv = json.loads(task["result"]["output"][5:])["argv"]
        self.assertEqual(argv[argv.index("--model") + 1], "prov/model-a#high")

    # --- criterion 3: cancel stops the harness process -------------------------

    def test_cancel_terminates_harness(self):
        task_id = self.mcp.call("submit_task", target="opencode", prompt="SLEEP=60")["task_id"]
        deadline = time.time() + 10
        while time.time() < deadline and not (self.pid_file.exists() and self.pid_file.read_text().strip()):
            time.sleep(0.1)
        pid = int(self.pid_file.read_text().split()[0])
        self.assertTrue(pid_alive(pid))
        task = self.mcp.call("cancel_task", task_id=task_id)
        self.assertEqual(task["status"], "cancelled", task)
        self.assertFalse(pid_alive(pid))
        queued = self.mcp.call("submit_task", target="claude", prompt="SLEEP=30")["task_id"]
        waiting = self.mcp.call("submit_task", target="claude", prompt="never runs")["task_id"]
        self.assertEqual(self.mcp.call("cancel_task", task_id=waiting)["status"], "cancelled")
        self.mcp.call("cancel_task", task_id=queued)

    def test_timeout(self):
        task = self.mcp.run(target="codex", prompt="SLEEP=30", timeout_s=1)
        self.assertEqual(task["status"], "timed_out")

    # --- criterion 4: gateway restart --------------------------------------------

    def test_gateway_restart_keeps_queue_and_resumes_running(self):
        running = self.mcp.call("submit_task", target="codex", prompt="SLEEP=4")["task_id"]
        time.sleep(1.5)
        queued = self.mcp.call("submit_task", target="codex", prompt="after restart")["task_id"]
        self.assertEqual(self.mcp.call("get_task", task_id=running)["status"], "running")
        self.stop_gateway()
        time.sleep(1)
        self.start_gateway(self.port)
        self.assertEqual(self.mcp.call("get_task", task_id=queued)["status"], "queued")
        self.assertEqual(self.mcp.call("wait_task", task_id=running, max_wait_s=20)["status"], "succeeded")
        self.assertEqual(self.mcp.call("wait_task", task_id=queued, max_wait_s=20)["status"], "succeeded")

    def test_running_task_of_vanished_node_is_node_lost(self):
        task_id = self.mcp.call("submit_task", target="codex", prompt="SLEEP=3")["task_id"]
        time.sleep(1)
        self.node.stop.set()
        with patch.object(gateway, "NODE_LOST_S", 0.5):
            time.sleep(1.5)
            self.server.gateway.sweep()
        task = self.mcp.call("get_task", task_id=task_id)
        self.assertEqual((task["status"], task["reason"]), ("failed", "node_lost"))

    # --- criteria 2 and 5: chains, depth, cycles ---------------------------------

    def test_chain_depth_and_cycle_guard(self):
        root = self.mcp.call("submit_task", target="opencode", prompt="root")
        child = self.mcp.call("submit_task", target="codex", prompt="child",
                              headers={"X-TaskBridge-Parent-Task": root["task_id"]})
        self.assertEqual(child["depth"], 1)
        self.assertIn("cycle refused", self.mcp.error("submit_task", target="opencode", prompt="back",
                                                      parent_task_id=child["task_id"]))
        d2 = self.mcp.call("submit_task", target="claude", prompt="d2", parent_task_id=child["task_id"])
        d3 = self.mcp.call("submit_task", target="codex2", prompt="d3", parent_task_id=d2["task_id"])
        self.assertEqual(d3["depth"], 3)
        self.assertIn("exceeds the maximum", self.mcp.error("submit_task", target="codex3", prompt="d4",
                                                            parent_task_id=d3["task_id"]))

    # --- model catalog -----------------------------------------------------------

    def test_catalog_refresh_and_validation(self):
        targets = {t["target"]: t for t in self.mcp.call("refresh_targets")["targets"]}
        today = datetime.now(timezone.utc).date().isoformat()
        for name in ("codex", "opencode", "claude"):
            catalog = targets[name]["catalog"]
            self.assertTrue(catalog["models"], name)
            self.assertTrue(catalog["last_refresh"].startswith(today), catalog)
            self.assertTrue(targets[name]["online"])
        self.assertEqual([m["id"] for m in targets["codex"]["catalog"]["models"]], ["gpt-test"])
        self.assertEqual(targets["codex"]["catalog"]["models"][0]["efforts"], ["low", "high"])
        self.assertIn("allowed: ['gpt-test']", self.mcp.error("submit_task", target="codex", prompt="x", model="nope"))
        self.assertIn("allowed: ['low', 'high']", self.mcp.error("submit_task", target="codex", prompt="x",
                                                                   model="gpt-test", effort="ultra"))
        self.assertIn("unknown target", self.mcp.error("submit_task", target="nope", prompt="x"))

    def test_failed_refresh_keeps_stale_catalog_and_tasks_run(self):
        with patch.dict(os.environ, {"FAKE_DISCOVERY_FAIL": "1"}):
            codex = self.mcp.call("refresh_targets", target="codex")["targets"][0]["catalog"]
        self.assertTrue(codex["stale"])
        self.assertFalse(codex["refresh_ok"])
        self.assertEqual([m["id"] for m in codex["models"]], ["gpt-test"])
        self.assertEqual(self.mcp.run(target="codex", prompt="still runs", model="gpt-test")["status"], "succeeded")

    def test_opencode_efforts_from_server_variants(self):
        opencode = {t["target"]: t for t in self.mcp.call("list_targets")["targets"]}["opencode"]["catalog"]
        self.assertEqual(opencode["models"], [
            {"id": "prov/model-a", "efforts": ["low", "high"], "default_effort": "high"},
            {"id": "prov/model-b", "efforts": [], "default_effort": None}])
        self.assertEqual(opencode["default_model"], "prov/model-a")
        self.assertIn("allowed: []", self.mcp.error("submit_task", target="opencode", prompt="x", model="prov/model-b", effort="high"))
        # effort without model: validated against and run on the default model
        task = self.mcp.run(target="opencode", prompt="x", effort="low")
        argv = json.loads(task["result"]["output"][5:])["argv"]
        self.assertEqual(argv[argv.index("--model") + 1], "prov/model-a#low")

    # --- capabilities and routing ---------------------------------------------------

    def test_capability_catalog_and_find(self):
        targets = {t["target"]: t["catalog"] for t in self.mcp.call("list_targets")["targets"]}
        caps = {name: {(c["kind"], c["name"], c["enabled"]) for c in catalog["capabilities"]} for name, catalog in targets.items()}
        self.assertEqual(caps["codex"], {("mcp", "semble", True), ("mcp", "off-server", False),
                                         ("plugin", "github@curated", True), ("skill", "repo-skill", True)})
        self.assertEqual(caps["claude"], {("mcp", "semble", True), ("mcp", "claude.ai Tavily", True), ("mcp", "broken", False),
                                          ("plugin", "ponytail@ponytail", True), ("skill", "docs-skill", True)})
        self.assertEqual(caps["opencode"], {("mcp", "semble", True), ("mcp", "telegram", True),
                                            ("plugin", "tavily", True), ("skill", "opencode", True)})
        semble = self.mcp.call("find_capability", query="SEMBLE")["matches"]
        self.assertEqual([(m["kind"], m["name"]) for m in semble], [("mcp", "semble")])
        self.assertEqual({t["target"] for t in semble[0]["targets"]}, {"codex", "codex2", "codex3", "claude", "opencode"})
        tavily = self.mcp.call("find_capability", query="tavily", kind="plugin")["matches"]
        self.assertEqual([(m["name"], [t["target"] for t in m["targets"]]) for m in tavily], [("tavily", ["opencode"])])
        self.assertEqual(self.mcp.call("find_capability", query="model-a")["matches"][0]["kind"], "model")

    def test_route_by_capability_and_model(self):
        only = self.mcp.run(capability="mcp:telegram", prompt="send a message")
        self.assertEqual((only["target"], only["routing"]["reason"]), ("opencode", "only target offering capability 'mcp:telegram'"))
        mine = self.mcp.call("submit_task", capability="semble", prompt="x", caller="claude")
        self.assertEqual(mine["target"], "claude")
        self.assertIn("caller's own harness", mine["routing"]["reason"])
        scored = self.mcp.call("submit_task", capability="semble", prompt="x", caller="claude", prefer="score")
        self.assertEqual(scored["target"], "codex3")  # subscription + quality 0.9 beat the defaults
        self.assertEqual(scored["routing"]["candidates"][0], {"target": "codex3", "model": "", "score": 2.9})
        model = self.mcp.run(model="model-a", prompt="x")
        self.assertEqual((model["target"], model["model"]), ("opencode", "prov/model-a"))
        argv = json.loads(model["result"]["output"][5:])["argv"]
        self.assertEqual(argv[argv.index("--model") + 1], "prov/model-a")
        self.assertIn("no usable target offers capability 'broken'", self.mcp.error("submit_task", capability="broken", prompt="x"))
        self.assertIn("target is required", self.mcp.error("submit_task", prompt="x"))

    def test_routing_respects_delegation_chain(self):
        parent = self.mcp.run(target="opencode", prompt="parent")
        error = self.mcp.error("submit_task", capability="telegram", prompt="x", parent_task_id=parent["id"])
        self.assertIn("skipped: ['opencode (in delegation chain)']", error)
        child = self.mcp.call("submit_task", capability="semble", prompt="x", parent_task_id=parent["id"], caller="opencode")
        self.assertNotEqual(child["target"], "opencode")
        self.assertEqual(child["depth"], 1)

    def test_stateless_protocol_discover(self):
        meta = {"_meta": {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}}
        discover = self.mcp.rpc("server/discover", meta)["result"]
        self.assertEqual(discover["supportedVersions"], ["2026-07-28"])
        self.assertEqual((discover["resultType"], discover["capabilities"]["tools"]["listChanged"]), ("complete", False))
        listing = self.mcp.rpc("tools/list", meta)["result"]
        self.assertEqual((listing["resultType"], listing["cacheScope"], listing["ttlMs"]), ("complete", "private", 0))  # portal requires ttlMs
        call = self.mcp.rpc("tools/call", {**meta, "name": "list_targets", "arguments": {}})["result"]
        self.assertEqual((call["resultType"], call["isError"]), ("complete", False))
        self.assertNotIn("resultType", self.mcp.rpc("tools/list", {})["result"])  # legacy clients unchanged

    def test_task_defaults_precedence(self):
        argv = lambda task: json.loads(task["result"]["output"][5:])["argv"]
        task = self.mcp.run(target="codex2", prompt="x")
        self.assertEqual((task["model"], task["effort"]), ("gpt-test", "high"))  # TaskBridge default
        self.assertIn("model_reasoning_effort=high", argv(task))
        task = self.mcp.run(target="codex2", prompt="x", effort="low")
        self.assertEqual((task["model"], task["effort"]), ("gpt-test", "low"))  # task args win
        task = self.mcp.run(target="codex", prompt="x")
        self.assertEqual((task["model"], task["effort"]), (None, None))  # no default: harness decides
        self.assertNotIn("--model", argv(task))

    # --- subscription usage ------------------------------------------------------

    def test_usage_blocks_routing_and_warns(self):
        until = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(timespec="seconds")
        self.node.usage["claude"] = {"status": "limited", "until": until, "windows": [], "source": "api", "error": ""}
        self.node._push_usage()
        claude = {t["target"]: t for t in self.mcp.call("list_targets")["targets"]}["claude"]["catalog"]
        self.assertEqual(claude["usage"]["claude"]["status"], "limited")
        routed = self.mcp.call("submit_task", capability="semble", prompt="x", caller="claude")
        self.assertNotEqual(routed["target"], "claude")
        self.assertIn(f"claude (subscription claude limited until {until})", routed["routing"]["skipped"])
        explicit = self.mcp.call("submit_task", target="claude", prompt="x")
        self.assertIn("subscription claude limited", explicit["warning"])  # explicit target still runs

    def test_quota_error_sets_account_aside(self):
        task = self.mcp.run(target="opencode", prompt="QUOTA", model="prov/model-a")
        self.assertEqual(task["status"], "failed")
        deadline = time.time() + 5
        while time.time() < deadline:
            usage_state = {t["target"]: t for t in self.mcp.call("list_targets")["targets"]}["opencode"]["catalog"].get("usage", {})
            if "opencode:prov" in usage_state:
                break
            time.sleep(0.1)
        self.assertEqual(usage_state["opencode:prov"]["status"], "limited")
        self.assertIn("skipped: ['opencode (subscription opencode:prov limited until",
                      self.mcp.error("submit_task", model="model-a", prompt="x"))

    def test_updates_summary(self):
        record = {"binary": "codex", "method": "npm", "installed": "1.0.0", "latest": "1.1.0", "status": "update available"}
        with patch.object(updates, "check", return_value=record):
            self.node.check_updates()
        listing = self.mcp.call("list_targets")
        self.assertIn("agent/codex: 1.0.0 -> 1.1.0 (npm, update available)", listing["updates"])
        self.assertEqual({t["target"]: t for t in listing["targets"]}["codex"]["catalog"]["install"], record)

    # --- robustness (spec "Verifiche di robustezza") -----------------------------------------

    def _wait_all(self, ids, limit=30):
        deadline = time.time() + limit
        while time.time() < deadline:
            tasks = [self.mcp.call("get_task", task_id=i) for i in ids]
            if all(t["status"] not in ("queued", "running") for t in tasks):
                return tasks
            time.sleep(0.2)
        raise AssertionError([t["status"] for t in tasks])

    def test_queue_order_and_concurrency(self):
        ids = [self.mcp.call("submit_task", target="codex", prompt=f"SLEEP=0.5 n{i}")["task_id"] for i in range(3)]
        tasks = self._wait_all(ids)
        self.assertEqual([t["status"] for t in tasks], ["succeeded"] * 3)
        starts = [t["started_at"] for t in tasks]
        self.assertEqual(starts, sorted(starts))  # FIFO on a concurrency-1 target
        ids = [self.mcp.call("submit_task", target="codex2", prompt="SLEEP=2")["task_id"] for _ in range(3)]
        deadline, peak = time.time() + 10, 0
        while time.time() < deadline and peak < 2:
            peak = max(peak, sum(self.mcp.call("get_task", task_id=i)["status"] == "running" for i in ids))
            time.sleep(0.1)
        self.assertEqual(peak, 2)
        self.assertEqual({t["status"] for t in self._wait_all(ids)}, {"succeeded"})

    def test_parallel_isolated_tasks_do_not_interfere(self):
        ids = [self.mcp.call("submit_task", target=t, prompt=f"SLEEP=0.5 WRITE={t}.txt", isolate=True)["task_id"]
               for t in ("codex", "claude", "opencode")]
        tasks = self._wait_all(ids)
        for target, task in zip(("codex", "claude", "opencode"), tasks):
            self.assertEqual(task["status"], "succeeded", task)
            self.assertEqual(task["result"]["files_changed"], [f"{target}.txt"])
        self.assertEqual(len({t["result"]["worktree"]["path"] for t in tasks}), 3)
        self.assertFalse(any((self.repo / f"{t}.txt").exists() for t in ("codex", "claude", "opencode")))

    def test_child_timeout_does_not_block_parent_and_busy_target_is_avoided(self):
        parent = self.mcp.call("submit_task", target="opencode", prompt="SLEEP=3")["task_id"]
        child = self.mcp.run(target="codex", prompt="SLEEP=30", timeout_s=1, parent_task_id=parent)
        self.assertEqual(child["status"], "timed_out")
        self.assertEqual(self._wait_all([parent])[0]["status"], "succeeded")
        busy = self.mcp.call("submit_task", target="codex3", prompt="SLEEP=3")["task_id"]
        time.sleep(0.5)
        routed = self.mcp.call("submit_task", model="gpt-test", prefer="score", prompt="x")
        self.assertNotEqual(routed["target"], "codex3")  # free slots weigh in the score
        self._wait_all([busy, routed["task_id"]])

    def _pids(self):
        return [int(p) for p in self.pid_file.read_text().split()] if self.pid_file.exists() else []

    def test_subagents_leave_no_orphans(self):
        task = self.mcp.run(target="claude", prompt="SPAWN")
        self.assertEqual(task["status"], "succeeded")
        time.sleep(0.5)
        self.assertEqual([p for p in self._pids() if pid_alive(p)], [])  # leftover group killed at exit
        self.pid_file.unlink()
        task_id = self.mcp.call("submit_task", target="codex", prompt="SPAWN SLEEP=60")["task_id"]
        deadline = time.time() + 10
        while time.time() < deadline and len(self._pids()) < 2:
            time.sleep(0.1)
        self.assertTrue(all(pid_alive(p) for p in self._pids()))
        self.assertEqual(self.mcp.call("cancel_task", task_id=task_id)["status"], "cancelled")
        time.sleep(0.5)
        self.assertEqual([p for p in self._pids() if pid_alive(p)], [])

    def test_huge_binary_and_interactive_output(self):
        big = self.mcp.run(target="claude", prompt="BIG=3000000")
        self.assertEqual(big["status"], "succeeded")
        self.assertLessEqual(len(big["result"]["output"]), 200_000)
        self.assertTrue(big["result"].get("output_truncated"))
        binary = self.mcp.run(target="opencode", prompt="BINARY")
        self.assertEqual(binary["status"], "succeeded", binary)
        started = time.time()
        ask = self.mcp.run(target="codex", prompt="ASK", timeout_s=30)
        self.assertEqual(ask["status"], "failed")
        self.assertLess(time.time() - started, 15)  # stdin is closed: no hang until the timeout

    # --- phase 3: fallback, accounting, caps, capability diff -------------------------------

    def test_fallback_on_quota_moves_to_another_harness(self):
        task = self.mcp.run(model="gpt-test", prefer="score", prompt="QUOTA_ON=codex hello")
        self.assertEqual(task["status"], "succeeded", task)
        self.assertNotIn(task["target"], ("codex", "codex2", "codex3"))
        self.assertGreaterEqual(len(task["fallback_path"]), 2)
        first = self.mcp.call("get_task", task_id=task["fallback_path"][0])
        self.assertEqual((first["status"], first["fallback_task_id"]), ("failed", task["fallback_path"][1]))
        record = task["routing"]["fallback"]
        self.assertEqual((record["cause"], record["tier"]), ("quota", "strong"))
        self.assertEqual(task["fallback_of"], task["fallback_path"][-2])

    def test_explicit_target_falls_back_only_when_asked(self):
        task = self.mcp.run(target="opencode", prompt="AUTH_ON=opencode x")
        self.assertEqual((task["status"], task["fallback_task_id"]), ("failed", None))
        self.assertNotIn("fallback_path", task)
        task = self.mcp.run(target="opencode", prompt="AUTH_ON=opencode x", fallback=True)
        self.assertEqual(task["status"], "succeeded", task)
        self.assertEqual(task["routing"]["fallback"]["cause"], "auth")
        self.assertEqual(task["fallback_path"][0][:3], "tb-")

    def test_accounting_and_caps(self):
        self.mcp.run(target="codex", prompt="x")
        listing = self.mcp.call("list_targets")
        day = listing["accounting"]["codex"]["day"]
        self.assertGreaterEqual(day["tasks"], 1)
        task = self.mcp.run(target="codex", prompt="y")
        self.assertEqual(task["account"], "codex")
        with patch.dict(gateway.CAPS, {"codex": {"day_tasks": 1}}):
            error = self.mcp.error("submit_task", model="gpt-test", prompt="z", capability="")
            self.assertIn("over cap day_tasks=1", error)
            self.assertIn("over cap", self.mcp.call("submit_task", target="codex", prompt="w")["warning"])
            self.assertEqual(self.mcp.call("list_targets")["accounting"]["codex"]["caps"], {"day_tasks": 1})

    def test_capability_diff(self):
        diff = self.mcp.call("capability_diff", source="claude")
        self.assertEqual(diff["source"], "claude")
        self.assertIn("codex", diff["targets"])
        claude = {f"{c['kind']}:{c['name']}" for c in
                  {t["target"]: t for t in self.mcp.call("list_targets")["targets"]}["claude"]["catalog"]["capabilities"]}
        self.assertEqual(set(diff["manifest"]), claude)
        entry = diff["targets"]["codex"]
        self.assertTrue(set(entry["missing"]) <= claude)
        self.assertIn("unknown source", self.mcp.error("capability_diff", source="nope"))

    # --- phase 2: dsh, agy, hermes, notify, per-caller defaults ---------------------------

    def test_dsh_adapter(self):
        catalog = {t["target"]: t for t in self.mcp.call("list_targets")["targets"]}["dsh"]["catalog"]
        self.assertIn("prov:m2", [m["id"] for m in catalog["models"]])
        self.assertEqual(catalog["default_model"], "prov:m1")
        self.assertIn(("mcp", "browse"), {(c["kind"], c["name"]) for c in catalog["capabilities"]})
        task = self.mcp.run(target="dsh", prompt="x", model="prov:m2")
        self.assertEqual((task["status"], task["result"]["session_id"]), ("succeeded", "session-new"), task)
        output = task["result"]["output"]
        self.assertIn('"provider": "prov", "model": "m2"', output)  # model set through the patch overlay
        argv = json.loads(output[5:output.index(" PATCH=")])["argv"]
        self.assertIn("danger-full-access", argv)
        again = self.mcp.call("continue_task", task_id=task["id"], prompt="more")
        done = self.mcp.call("wait_task", task_id=again["task_id"], max_wait_s=10)
        self.assertEqual(done["result"]["session_id"], "session-new")

    def test_agy_adapter(self):
        catalog = {t["target"]: t for t in self.mcp.call("list_targets")["targets"]}["agy"]["catalog"]
        self.assertEqual([m["id"] for m in catalog["models"]], ["gem-high", "gem-low"])
        task = self.mcp.run(target="agy", prompt="-starts with a dash", model="gem-low", effort="high")
        self.assertEqual((task["status"], task["result"]["session_id"]), ("succeeded", "conv-new"), task)
        argv = json.loads(task["result"]["output"][5:])["argv"]
        self.assertEqual(argv[argv.index("--model") + 1], "gem-low")
        again = self.mcp.call("continue_task", task_id=task["id"], prompt="more")
        argv = json.loads(self.mcp.call("wait_task", task_id=again["task_id"], max_wait_s=10)["result"]["output"][5:])["argv"]
        self.assertEqual(argv[argv.index("--conversation") + 1], "conv-new")

    def test_per_caller_defaults_and_parent_template(self):
        web = self.mcp.run(target="codex2", prompt="x", caller="webclient")
        self.assertEqual((web["model"], web["effort"]), ("gpt-test", "low"))  # caller default beats target default
        other = self.mcp.run(target="codex2", prompt="x", caller="opencode")
        self.assertEqual(other["effort"], "high")
        unexpanded = self.mcp.call("submit_task", target="codex", prompt="x",
                                   headers={"X-TaskBridge-Parent-Task": "${TASKBRIDGE_TASK_ID}"})
        self.assertEqual(unexpanded["depth"], 0)

    def test_notify_telegram(self):
        sent = []

        class Telegram(BaseHTTPRequestHandler):
            def do_POST(self):
                sent.append((self.path, urllib.parse.parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())))
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"{}")

            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Telegram)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        with patch.dict(os.environ, {"TASKBRIDGE_TELEGRAM_API": f"http://127.0.0.1:{server.server_address[1]}",
                                     "TASKBRIDGE_TELEGRAM_BOT_TOKEN": "t0k", "TASKBRIDGE_TELEGRAM_CHAT_ID": "-100",
                                     "TASKBRIDGE_TELEGRAM_THREAD_ID": "5"}):
            quiet = self.mcp.run(target="codex", prompt="x")
            loud = self.mcp.run(target="codex", prompt="x", notify=True)
            deadline = time.time() + 5
            while not sent and time.time() < deadline:
                time.sleep(0.05)
        self.assertEqual(len(sent), 1)
        path, body = sent[0]
        self.assertEqual(path, "/bott0k/sendMessage")
        self.assertEqual((body["chat_id"], body["message_thread_id"]), (["-100"], ["5"]))
        self.assertIn(loud["id"], body["text"][0])
        self.assertTrue(loud["notify"] and not quiet["notify"])

    def test_hermes_adapter(self):
        calls, state = [], {"status": "running"}

        class Hermes(BaseHTTPRequestHandler):
            def reply(self, body):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps(body).encode())

            def do_GET(self):
                calls.append(("GET", self.path, self.headers.get("Authorization")))
                if self.path == "/api/model/options":
                    return self.reply({"provider": "openai-codex", "model": "gpt-x", "providers": [
                        {"slug": "openai-codex", "authenticated": True, "models": ["gpt-x"]},
                        {"slug": "nokey", "authenticated": False, "models": ["y"]}]})
                if self.path in ("/v1/skills", "/v1/toolsets"):
                    return self.reply({"data": [{"name": "mcp-browse" if "tool" in self.path else "notes"}]})
                if state["status"] == "running":
                    state["status"] = "waiting_for_approval"
                return self.reply({"run_id": "run_1", "status": state["status"], "session_id": "sess_1",
                                   "output": "HERMES DONE", "usage": {"total_tokens": 9}})

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])) or b"{}")
                calls.append(("POST", self.path, body))
                if self.path == "/v1/runs" and not state.get("restarted"):  # gateway still restarting
                    state["restarted"] = True
                    self.send_response(503)
                    self.end_headers()
                    return
                if self.path.endswith("/approval"):
                    state["status"] = "completed"
                self.reply({"run_id": "run_1", "status": "started"})

            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Hermes)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        env_file = self.tmp / "hermes.env"
        env_file.write_text("TELEGRAM_BOT_TOKEN=x\nAPI_SERVER_KEY='k3y'\n")
        settings = {"adapter": "hermes", "url": f"http://127.0.0.1:{server.server_address[1]}", "env_file": str(env_file)}
        catalog = adapters.discover("hermes", settings)
        self.assertEqual(([m["id"] for m in catalog["models"]], catalog["default_model"]), (["openai-codex/gpt-x"], "openai-codex/gpt-x"))
        self.assertIn(("mcp", "mcp-browse"), {(c["kind"], c["name"]) for c in catalog["capabilities"]})
        self.node.targets["hermes"] = settings
        self.node.refresh(["hermes"])
        self.node.register()
        task = self.mcp.run(target="hermes", prompt="hi", model="openai-codex/gpt-x", session_id="sess_0")
        self.assertEqual((task["status"], task["result"]["output"], task["result"]["session_id"]),
                         ("succeeded", "HERMES DONE", "sess_1"), task)
        runs = [c[2] for c in calls if c[:2] == ("POST", "/v1/runs")]
        self.assertEqual(len(runs), 2)  # one 503 during restart, then started once
        run = runs[-1]
        self.assertEqual((run["model"], run["provider"], run["session_id"]), ("gpt-x", "openai-codex", "sess_0"))
        self.assertIn(("POST", "/v1/runs/run_1/approval", {"choice": "session", "all": True}), calls)
        self.assertTrue(all(c[2] == "Bearer k3y" for c in calls if c[0] == "GET"))

    def test_capability_failure_keeps_previous(self):
        with patch.dict(os.environ, {"FAKE_CAPS_FAIL": "1"}):
            codex = self.mcp.call("refresh_targets", target="codex")["targets"][0]["catalog"]
        self.assertTrue(codex["refresh_ok"])  # models still refreshed
        self.assertIn("capability listing broken", codex["capabilities_error"])
        self.assertIn("semble", {c["name"] for c in codex["capabilities"]})

    def test_opencode_service_down(self):
        with patch.dict(os.environ, {"FAKE_OPENCODE_API_FAIL": "1"}):
            stale = self.mcp.call("refresh_targets", target="opencode")["targets"][0]["catalog"]
            self.assertTrue(stale["stale"])
            self.assertIn("background service unavailable", stale["refresh_error"])
            self.assertEqual(stale["models"][0]["efforts"], ["low", "high"])  # last good catalog kept
            first = adapters.discover("opencode", {})  # no earlier catalog: names only, still stale
        self.assertEqual([m["id"] for m in first["models"]], ["prov/model-a", "prov/model-b"])
        self.assertTrue(first["stale"])
        self.assertEqual(first["models"][0]["efforts"], [])

    def test_opencode_cold_start_empty_list_is_retried(self):
        model = {"providerID": "prov", "id": "m", "variants": []}
        answers = {"model.list": [[], [], [model]], "model.default": [None]}
        with patch.object(adapters, "_opencode_api", lambda op, _s: answers[op].pop(0)), \
             patch.object(adapters.time, "sleep") as sleep:
            catalog = adapters.opencode_discover({})
        self.assertEqual([m["id"] for m in catalog["models"]], ["prov/m"])
        self.assertEqual(sleep.call_count, 2)

    def test_discover_never_raises(self):
        catalog = adapters.discover("codex", {"adapter": "missing-adapter"})
        self.assertTrue(catalog["stale"])
        self.assertEqual(catalog["models"], [])

    # --- isolate -----------------------------------------------------------------

    def test_isolate_uses_worktree(self):
        task = self.mcp.run(target="codex", prompt="WRITE=iso.txt", isolate=True, cwd=str(self.repo))
        self.assertEqual(task["status"], "succeeded", task)
        worktree = task["result"]["worktree"]["path"]
        self.assertNotEqual(worktree, str(self.repo))
        self.assertTrue(Path(worktree, "iso.txt").exists())
        self.assertFalse((self.repo / "iso.txt").exists())
        self.assertEqual(task["result"]["files_changed"], ["iso.txt"])

    # --- protocol ------------------------------------------------------------------

    def test_mcp_protocol_basics(self):
        init = self.mcp.rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                           "clientInfo": {"name": "t", "version": "1"}})
        self.assertEqual(init["result"]["serverInfo"]["name"], "taskbridge")
        names = {tool["name"] for tool in self.mcp.rpc("tools/list")["result"]["tools"]}
        self.assertEqual(names, {"list_targets", "find_capability", "capability_diff", "submit_task", "wait_task", "get_task", "list_tasks",
                                 "cancel_task", "continue_task", "refresh_targets"})
        request = urllib.request.Request(self.mcp.url, json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}).encode(),
                                         {"Content-Type": "application/json"})
        with urllib.request.urlopen(request) as response:
            self.assertEqual(response.status, 202)

    def test_node_token_guards_node_endpoints(self):
        with patch.dict(os.environ, {"TASKBRIDGE_NODE_TOKEN": "s3cret"}):
            request = urllib.request.Request(f"http://127.0.0.1:{self.port}/node/poll", b'{"node": "evil"}',
                                             {"Content-Type": "application/json"})
            with self.assertRaises(urllib.error.HTTPError) as caught:
                urllib.request.urlopen(request)
            self.assertEqual(caught.exception.code, 401)
            self.node.token = "s3cret"
            task = self.mcp.run(target="codex", prompt="with token")
            self.assertEqual(task["status"], "succeeded")
            self.assertIsNone(json.loads(task["result"]["output"][5:])["node_token"])
            self.assertIn("claude", [t["target"] for t in self.mcp.call("list_targets")["targets"]])  # /mcp needs no node token

    def test_per_node_tokens(self):
        def poll(node, token):
            request = urllib.request.Request(f"http://127.0.0.1:{self.port}/node/poll",
                                             json.dumps({"node": node, "hold_s": 0}).encode(),
                                             {"Content-Type": "application/json", "Authorization": f"Bearer {token}"})
            try:
                return urllib.request.urlopen(request).status
            except urllib.error.HTTPError as exc:
                return exc.code
        with patch.dict(os.environ, {"TASKBRIDGE_NODE_TOKENS": json.dumps({"agent": "a-tok", "hermes": "h-tok"})}):
            self.assertEqual(poll("hermes", "h-tok"), 200)
            self.assertEqual(poll("hermes", "a-tok"), 401)  # a token works only for its own node
            self.assertEqual(poll("other", "a-tok"), 401)  # unknown node, no shared token configured

    def test_mcp_token(self):
        with patch.dict(os.environ, {"TASKBRIDGE_MCP_TOKEN": "portal"}):
            with self.assertRaises(urllib.error.HTTPError) as caught:
                self.mcp.call("list_targets")
            self.assertEqual(caught.exception.code, 401)
            self.assertTrue(self.mcp.call("list_targets", headers={"Authorization": "Bearer portal"})["targets"])

    def tearDown(self):
        self.node.stop.set()
        shutil.rmtree(self.tmp, ignore_errors=True)


class TierTest(unittest.TestCase):
    def test_tiers(self):
        for model in ("deepseek-official:deepseek-flash", "openai/gpt-6-mini", "claude-haiku-4", "opencode/big-pickle", "x-flash-lite"):
            self.assertEqual(usage.tier(model), "fast", model)
        for model in ("gemini-helium-high", "openai/gpt-6-luna", "opus", "gem-low"):
            self.assertEqual(usage.tier(model), "strong", model)
        self.assertEqual(usage.tier("prov/x", {"x": "fast"}), "fast")


class QuotaErrorTest(unittest.TestCase):
    def test_billing_messages(self):
        for text in ("API Error: 402 Insufficient Balance", "insufficient_balance", "Payment Required",
                     "429 Too Many Requests", "out of credits"):
            self.assertTrue(usage.QUOTA_ERROR.search(text), text)
        for text in ("connect ETIMEDOUT", "exit code 1", "4020 lines"):
            self.assertFalse(usage.QUOTA_ERROR.search(text), text)


class UpdatesTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.fetched = []
        def fake_fetch(url):
            self.fetched.append(url)
            if "registry.npmjs.org" in url:
                return {"version": "1.3.0"}
            if "api.github.com" in url:
                return {"tag_name": "v2.0.0"}
            return {"latest": {"cli": {"version": "0.9.0"}}}
        fetch = patch.object(updates, "fetch_json", fake_fetch)
        fetch.start()
        self.addCleanup(fetch.stop)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        env = patch.dict(os.environ, {"PATH": f"{self.bin}:{os.environ['PATH']}"})
        env.start()
        self.addCleanup(env.stop)

    def _exe(self, path, body):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body)
        path.chmod(0o755)
        return path

    def test_npm_global(self):
        package = self.root / "lib/node_modules/@acme/tool"
        package.mkdir(parents=True)
        (package / "package.json").write_text(json.dumps({"name": "@acme/tool", "version": "1.2.0"}))
        (self.bin / "tool").symlink_to(self._exe(package / "bin/tool.js", "#!/bin/sh\necho 9.9.9\n"))
        record = updates.check("tool", {})
        self.assertEqual((record["method"], record["installed"], record["latest"], record["status"]),
                         ("npm", "1.2.0", "1.3.0", "update available"), record)
        self.assertIn("@acme/tool", self.fetched[0])

    def test_git_checkout_behind_launcher(self):
        checkout = self.root / "agent-src"
        checkout.mkdir()
        git = lambda *a: subprocess.run(["git", "-C", str(checkout), *a], check=True, capture_output=True)
        git("init", "-q")
        git("remote", "add", "origin", "https://github.com/acme/agent.git")
        git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x")
        git("tag", "v2.0.0")
        self._exe(checkout / "bin/agent", "#!/bin/sh\necho agent\n")
        self._exe(self.bin / "hermes", f"#!/bin/sh\nexec {checkout}/bin/agent \"$@\"\n")
        record = updates.check("hermes", {})
        self.assertEqual((record["method"], record["installed"], record["status"]), ("git", "2.0.0", "up to date"), record)
        self.assertIn("repos/acme/agent/releases/latest", self.fetched[0])

    def test_standalone_with_json_source_and_failure(self):
        self._exe(self.bin / "agy", "#!/bin/sh\necho 1.0.0\n")
        record = updates.check("agy", {})
        self.assertEqual((record["installed"], record["latest"], record["status"]), ("1.0.0", "0.9.0", "up to date"))
        self.assertEqual(updates.check("nothing-here", {})["status"], "unknown")
        with patch.object(updates, "fetch_json", side_effect=OSError("offline")):
            self.assertIn("offline", updates.check("agy", {})["error"])


class UsageTest(unittest.TestCase):
    def setUp(self):
        home = Path(tempfile.mkdtemp())
        (home / ".codex").mkdir()
        (home / ".codex/auth.json").write_text(json.dumps({"tokens": {"access_token": "a", "account_id": "b"}}))
        (home / ".claude").mkdir()
        (home / ".claude/.credentials.json").write_text(json.dumps({"claudeAiOauth": {"accessToken": "c", "subscriptionType": "pro"}}))
        env = patch.dict(os.environ, {"HOME": str(home)})
        env.start()
        self.addCleanup(env.stop)
        self.replies = {}
        replies = self.replies

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                code, body = replies[self.path]
                self.send_response(code)
                self.end_headers()
                self.wfile.write(json.dumps(body).encode())

            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        for name, path in (("CODEX_URL", "/codex"), ("CLAUDE_URL", "/claude")):
            p = patch.object(usage, name, base + path)
            p.start()
            self.addCleanup(p.stop)

    def test_readings_and_failures(self):
        reset = int(time.time()) + 600
        self.replies["/codex"] = (200, {"plan_type": "plus", "rate_limit": {"allowed": True, "limit_reached": False,
                                  "primary_window": {"used_percent": 100, "limit_window_seconds": 18000, "reset_at": reset},
                                  "secondary_window": {"used_percent": 11, "limit_window_seconds": 604800, "reset_at": reset + 9999}}})
        codex = usage.check("codex")
        self.assertEqual((codex["status"], codex["plan"], codex["until"]), ("limited", "plus", usage.iso(reset)))
        self.assertTrue(usage.blocked(codex).startswith("limited until"))
        self.assertEqual(usage.next_check(codex, time.time(), 1800), reset + 60)  # right after the reset
        self.replies["/claude"] = (200, {"five_hour": {"utilization": 8.0, "resets_at": "2026-12-19T20:50:00+00:00"},
                                         "seven_day": {"utilization": 13.0, "resets_at": "2026-12-25T08:00:00+00:00"}})
        claude = usage.check("claude")
        self.assertEqual((claude["status"], [w["used_percent"] for w in claude["windows"]]), ("available", [8.0, 13.0]))
        self.assertEqual(usage.blocked(claude), "")
        self.replies["/claude"] = (403, {})
        self.assertEqual(usage.check("claude")["status"], "unavailable")
        self.replies["/codex"] = (500, {})  # endpoint broken, no session logs: unknown, still routable
        broken = usage.check("codex")
        self.assertEqual(broken["status"], "unknown")
        self.assertIn("HTTP 500", broken["error"])
        self.assertEqual(usage.blocked(broken), "")
        self.assertEqual(usage.account_for("claude-agent/sonnet", {"claude-agent/": "claude"}, "opencode"), "claude")
        self.assertEqual(usage.account_for("openai/gpt-6-luna", {"claude-agent/": "claude"}, "opencode"), "opencode:openai")


class ParserTest(unittest.TestCase):
    """Parsers against output captured from the real CLIs on the agent host (2026-12-18)."""

    def test_real_samples(self):
        run_dir = Path(tempfile.mkdtemp())
        codex = adapters.codex_parse(
            '{"type":"thread.started","thread_id":"01a2"}\n'
            '{"type":"item.completed","item":{"id":"item_0","type":"error","message":"deprecated"}}\n'
            '{"type":"item.completed","item":{"id":"item_2","type":"agent_message","text":"PONG","phase":"final_answer"}}\n'
            '{"type":"turn.completed","usage":{"input_tokens":17046,"output_tokens":6}}\n', "", run_dir)
        self.assertEqual((codex["output"], codex["session_id"], codex["error"]), ("PONG", "01a2", ""))
        claude = adapters.claude_parse('{"type":"result","subtype":"success","is_error":false,"result":"PONG",'
                                       '"session_id":"aeea","total_cost_usd":0.3,"usage":{"output_tokens":5}}', "", run_dir)
        self.assertEqual((claude["output"], claude["session_id"], claude["usage"]["total_cost_usd"]), ("PONG", "aeea", 0.3))
        opencode = adapters.opencode_parse(
            '{"type":"step_start","sessionID":"ses_1","part":{"type":"step-start"}}\n'
            '{"type":"text","sessionID":"ses_1","part":{"messageID":"m1","type":"text","text":"PONG"}}\n'
            '{"type":"step_finish","sessionID":"ses_1","part":{"type":"step-finish","reason":"stop","cost":0,'
            '"tokens":{"input":11062,"output":4,"reasoning":17}}}\n', "", run_dir)
        self.assertEqual((opencode["output"], opencode["session_id"], opencode["usage"]["input"]), ("PONG", "ses_1", 11062))
        self.assertIn("bad", adapters.opencode_parse('{"type":"session.error","error":{"message":"bad"}}', "", run_dir)["error"])
        shutil.rmtree(run_dir)


if __name__ == "__main__":
    unittest.main()
