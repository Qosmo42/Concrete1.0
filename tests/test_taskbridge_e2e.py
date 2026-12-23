"""Phase-1 acceptance test against the REAL harness CLIs (uses inference, ~3-5 min).

Skipped unless TASKBRIDGE_E2E=1. Starts a node subprocess on this host and,
unless TASKBRIDGE_E2E_CONTAINER names a running gateway container (port in
TASKBRIDGE_E2E_PORT, default 18787), a local gateway subprocess.

    TASKBRIDGE_E2E=1 python3 -m pytest -s tests/test_taskbridge_e2e.py
    TASKBRIDGE_E2E_OPENCODE_MODEL=claude-agent/sonnet ...   # pick a model the account can use
"""

import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime, timezone
from pathlib import Path

from test_taskbridge import Mcp

REPO = Path(__file__).resolve().parent.parent
CONTAINER = os.environ.get("TASKBRIDGE_E2E_CONTAINER", "")
# OpenCode model for live runs; default = catalog default (may be a provider the account no longer pays for)
OPENCODE_MODEL = os.environ.get("TASKBRIDGE_E2E_OPENCODE_MODEL", "")
PORT = int(os.environ.get("TASKBRIDGE_E2E_PORT", "18787" if CONTAINER else "18788"))


def harness_pids(task_id: str) -> list[int]:
    """Processes whose environment carries this task id: the harness and everything it spawned."""
    pids = []
    for proc in Path("/proc").iterdir():
        try:
            if proc.name.isdigit() and f"TASKBRIDGE_TASK_ID={task_id}".encode() in (proc / "environ").read_bytes().split(b"\0"):
                pids.append(int(proc.name))
        except OSError:
            continue
    return pids


@unittest.skipUnless(os.environ.get("TASKBRIDGE_E2E") == "1", "set TASKBRIDGE_E2E=1 to run against real harnesses")
class EndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="taskbridge-e2e-"))
        cls.gateway = None if CONTAINER else cls.start_gateway()
        base = f"http://127.0.0.1:{PORT}"
        opencode_mcp = {"mcp": {"servers": {"taskbridge": {"type": "remote", "url": base + "/mcp", "headers": {
            "X-TaskBridge-Parent-Task": "{env:TASKBRIDGE_TASK_ID}", "X-TaskBridge-Caller": "opencode"}}}}}
        config = {"name": "agent", "gateway": base, "data_root": str(cls.tmp / "node"), "targets": {
            "codex": {"cwd": str(REPO)}, "claude": {"cwd": str(REPO)},
            "opencode": {"cwd": str(REPO), "env": {"OPENCODE_CONFIG_CONTENT": json.dumps(opencode_mcp)}}}}
        (cls.tmp / "node.json").write_text(json.dumps(config))
        cls.node = subprocess.Popen([str(REPO / "bin/taskbridge"), "node", "--config", str(cls.tmp / "node.json")],
                                    stdout=open(cls.tmp / "node.log", "w"), stderr=subprocess.STDOUT)
        cls.mcp = Mcp(base + "/mcp")
        deadline = time.time() + 120
        while time.time() < deadline:
            try:
                if {"codex", "claude", "opencode"} <= {t["target"] for t in cls.mcp.call("list_targets")["targets"] if t["online"]}:
                    return
            except OSError:
                pass
            time.sleep(1)
        raise RuntimeError("node did not come online; see " + str(cls.tmp / "node.log"))

    @classmethod
    def start_gateway(cls):
        process = subprocess.Popen([str(REPO / "bin/taskbridge"), "gateway", "--port", str(PORT), "--db", str(cls.tmp / "gw.sqlite3")],
                                   stdout=open(cls.tmp / "gateway.log", "a"), stderr=subprocess.STDOUT)
        time.sleep(1)
        return process

    @classmethod
    def restart_gateway(cls):
        if CONTAINER:
            subprocess.run(["docker", "restart", CONTAINER], check=True, capture_output=True)
        else:
            cls.gateway.terminate()
            cls.gateway.wait()
            cls.gateway = cls.start_gateway()
        for _ in range(30):
            try:
                cls.mcp.rpc("ping")
                return
            except OSError:
                time.sleep(1)

    @classmethod
    def tearDownClass(cls):
        cls.node.terminate()
        if cls.gateway:
            cls.gateway.terminate()
        print(f"\nnode/gateway logs kept in {cls.tmp}")

    def finish(self, task_id, limit_s=900):
        deadline = time.time() + limit_s
        while time.time() < deadline:
            task = self.mcp.call("wait_task", task_id=task_id, max_wait_s=50)
            if task["status"] not in ("queued", "running"):
                return task
        self.fail(f"{task_id} still running after {limit_s}s")

    def test_1_catalog_refresh(self):
        targets = {t["target"]: t for t in self.mcp.call("refresh_targets")["targets"]}
        today = datetime.now(timezone.utc).date().isoformat()
        for name in ("codex", "opencode", "claude"):
            catalog = targets[name]["catalog"]
            print(f"{name}: {len(catalog['models'])} models, default {catalog.get('default_model')}, "
                  f"efforts of first: {catalog['models'][0]['efforts']}, last_refresh {catalog['last_refresh']}")
            self.assertTrue(catalog["refresh_ok"], catalog.get("refresh_error"))
            self.assertTrue(catalog["last_refresh"].startswith(today))
        self.assertTrue(any(m["efforts"] for m in targets["codex"]["catalog"]["models"]))
        self.assertTrue(any(m["efforts"] for m in targets["claude"]["catalog"]["models"]))
        opencode = targets["opencode"]["catalog"]
        self.assertTrue(any(m["efforts"] for m in opencode["models"]), "OpenCode efforts not discovered")
        chosen = next(m for m in opencode["models"] if m["id"] == (OPENCODE_MODEL or opencode["default_model"]))
        if chosen["efforts"]:
            effort = chosen["efforts"][0]
            task_id = self.mcp.call("submit_task", target="opencode", prompt="Reply with exactly: VARIANT-OK",
                                    model=chosen["id"], effort=effort)["task_id"]
            task = self.finish(task_id)
            self.assertEqual(task["status"], "succeeded", task)
            self.assertIn("VARIANT-OK", task["result"]["output"])
        self.assertIn("is not in the catalog", self.mcp.error("submit_task", target="codex", prompt="x", model="no-such-model"))

    def test_2_codex_readonly_on_repo(self):
        """Criterion 1 (minus the Portal hop): submit to Codex, wait/get return the normalized result."""
        clone = self.tmp / "repo"  # a private clone: edits elsewhere must not show up as files_changed
        subprocess.run(["git", "clone", "-q", str(REPO), str(clone)], check=True)
        task_id = self.mcp.call("submit_task", target="codex", caller="e2e", cwd=str(clone), prompt=(
            "Without modifying any file, read README.md in the current directory and reply with its first Markdown heading text only."))["task_id"]
        task = self.finish(task_id)
        self.assertEqual(task["status"], "succeeded", task)
        self.assertIn("AI Harness", task["result"]["output"])
        self.assertEqual(task["result"]["files_changed"], [])
        self.assertTrue(task["result"]["session_id"])
        self.assertEqual(self.mcp.call("get_task", task_id=task_id)["result"]["output"], task["result"]["output"])

    def test_3_opencode_delegates_to_codex_and_cycle_refused(self):
        """Criteria 2 and 5."""
        root = self.mcp.call("submit_task", target="opencode", caller="e2e", timeout_s=900,
                             **({"model": OPENCODE_MODEL} if OPENCODE_MODEL else {}), prompt=(
            "Use the TaskBridge MCP tool submit_task to delegate to target \"codex\" the prompt "
            "\"Reply with exactly: DELEGATED-OK\" (pass parent_task_id as instructed below). Then call wait_task "
            "repeatedly until that task is no longer queued or running. Finally reply with the codex result output only."))["task_id"]
        task = self.finish(root)
        self.assertEqual(task["status"], "succeeded", task)
        children = [t for t in self.mcp.call("list_tasks", target="codex", limit=20)["tasks"] if t["parent_task_id"] == root]
        self.assertEqual(len(children), 1, children)
        self.assertEqual((children[0]["depth"], children[0]["status"]), (1, "succeeded"))
        self.assertIn("DELEGATED-OK", task["result"]["output"])
        self.assertIn("cycle refused", self.mcp.error("submit_task", target="opencode", prompt="loop back",
                                                      parent_task_id=children[0]["id"]))

    def test_4_cancel_terminates_harness(self):
        """Criterion 3."""
        task_id = self.mcp.call("submit_task", target="claude", caller="e2e", prompt=(
            "Use your Bash tool to run exactly `sleep 300`, then reply done."))["task_id"]
        deadline = time.time() + 180
        while time.time() < deadline and not any(
                b"sleep" in Path(f"/proc/{pid}/cmdline").read_bytes() for pid in harness_pids(task_id) if Path(f"/proc/{pid}").exists()):
            time.sleep(1)
        before = harness_pids(task_id)
        self.assertTrue(before, "harness never started its sleep")
        self.assertEqual(self.mcp.call("cancel_task", task_id=task_id)["status"], "cancelled")
        time.sleep(1)
        self.assertEqual(harness_pids(task_id), [], "harness processes survived cancel")

    def test_5_gateway_restart(self):
        """Criterion 4: queued tasks survive, running tasks resume (or end node_lost)."""
        running = self.mcp.call("submit_task", target="codex", caller="e2e", prompt=(
            "Run the shell command `sleep 25`, then reply with exactly: RESTART-OK"))["task_id"]
        queued = self.mcp.call("submit_task", target="codex", caller="e2e", prompt="Reply with exactly: QUEUED-OK")["task_id"]
        deadline = time.time() + 60
        while time.time() < deadline and self.mcp.call("get_task", task_id=running)["status"] != "running":
            time.sleep(1)
        self.restart_gateway()
        self.assertEqual(self.mcp.call("get_task", task_id=queued)["status"], "queued")
        first = self.finish(running)
        self.assertIn((first["status"], first["reason"]), {("succeeded", ""), ("failed", "node_lost")}, first)
        self.assertEqual(self.finish(queued)["status"], "succeeded")
        print(f"running task after restart: {first['status']}")


if __name__ == "__main__":
    sys.exit(unittest.main())
