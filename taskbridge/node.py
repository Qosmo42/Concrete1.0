"""TaskBridge node: connects outbound to the gateway, runs tasks with the adapters.

No inbound port. One long-poll loop doubles as heartbeat; each task runs in
its own `taskbridge.runner` process so cancel is a SIGTERM.
"""

from __future__ import annotations

import json
import logging
import os
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from . import memsync, updates, usage
from .adapters import discover
from .runner import tail

log = logging.getLogger("taskbridge.node")
REPO_ROOT = Path(__file__).resolve().parent.parent


class Node:
    def __init__(self, config: dict[str, Any]):
        self.name = config["name"]
        self.gateway = config["gateway"].rstrip("/")
        self.mcp_url = config.get("mcp_url", self.gateway + "/mcp")
        self.targets: dict[str, dict[str, Any]] = config["targets"]
        self.data_root = Path(os.path.expanduser(config.get("data_root", "~/.local/share/taskbridge")))
        self.refresh_at = config.get("refresh_at", "04:00")
        self.poll_hold_s = float(config.get("poll_hold_s", 20))
        self.token = os.environ.get("TASKBRIDGE_NODE_TOKEN") or config.get("token", "")
        self.catalogs: dict[str, dict[str, Any]] = {}
        self.running: dict[str, subprocess.Popen] = {}
        self.cancelled: set[str] = set()
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.next_refresh = self._next_refresh_time()
        self.usage_period = float(config.get("usage_poll_s", 1800))
        self.usage: dict[str, dict[str, Any]] = {}
        self.usage_due: dict[str, float] = {a: 0.0 for name in self.targets for a in self._accounts(name).values()}
        self.usage_thread: threading.Thread | None = None
        self.update_period = float(config.get("update_check_s", 43200))  # 0 = off; check only, never installs
        self.updates: dict[str, dict[str, Any]] = {}
        self.updates_due = time.time() + 60 if self.update_period > 0 else float("inf")
        self.memsync = memsync.MemSync(config["memsync"], self.name, self.data_root) if config.get("memsync") else None
        self.memsync_period = float((config.get("memsync") or {}).get("interval_s", 1800))
        self.memsync_due = time.time() + 120 if self.memsync else float("inf")

    def _accounts(self, name: str) -> dict[str, str]:
        settings = self.targets[name]
        return settings.get("usage_accounts", usage.DEFAULT_ACCOUNTS.get(settings.get("adapter", name), {}))

    def _with_usage(self, name: str) -> dict[str, Any]:
        mapping = self._accounts(name)
        accounts = set(mapping.values()) | {a for a in self.usage if a.startswith(name + ":")}
        return {**self.catalogs.get(name, {}), "usage_accounts": mapping,
                "usage": {a: self.usage[a] for a in sorted(accounts) if a in self.usage},
                **({"install": self.updates[name]} if name in self.updates else {})}

    def _push_usage(self) -> None:
        self._retry(lambda: self.post("/node/catalog", {"node": self.name, "usage_only": True, "catalogs": {
            name: self._with_usage(name) for name in self.targets if name in self.catalogs}}))

    def poll_usage(self) -> None:
        """Check every due account; next check periodic or right after a window reset, never within 5 min."""
        now = time.time()
        for account in [a for a, due in self.usage_due.items() if due <= now]:
            record = usage.check(account)
            self.usage[account] = record
            self.usage_due[account] = max(usage.next_check(record, now, self.usage_period), now + 300) \
                if account in usage.PROBES else float("inf")
            log.info("usage %s: %s %s", account, record["status"],
                     " ".join(f"{w['name']}={w['used_percent']}%" for w in record["windows"]) or record["error"])
        self._push_usage()

    def check_updates(self) -> None:
        for name, settings in self.targets.items():
            record = updates.check(settings.get("adapter", name), settings)
            self.updates[name] = record
            log.info("updates %s: %s %s -> %s (%s)", name, record.get("method"), record.get("installed"),
                     record.get("latest"), record["status"])
        self._push_usage()

    def sync_memory(self) -> None:
        try:
            log.info("memsync: %s", self.memsync.run())
        except Exception:  # never let a memory sync failure touch task handling
            log.exception("memsync failed")

    def note_quota_error(self, task: dict[str, Any], result: dict[str, Any]) -> None:
        if result.get("status") == "succeeded" or not usage.QUOTA_ERROR.search(
                f"{result.get('error', '')}\n{result.get('log_tail', '')}"):
            return
        catalog = self.catalogs.get(task["target"], {})
        model = task.get("model") or (self.targets[task["target"]].get("task_defaults") or {}).get("model") \
            or catalog.get("default_model") or ""
        account = usage.account_for(model, self._accounts(task["target"]), task["target"])
        polled = account in usage.PROBES
        self.usage[account] = {"status": "limited", "until": usage.iso(time.time() + (300 if polled else 1800)),
                               "windows": [], "source": "task error", "checked_at": usage.iso(time.time()),
                               "error": f"task {task['id']} failed with a quota-like error"}
        if polled:
            self.usage_due[account] = time.time() + 300  # the real check then confirms or clears it
        log.warning("usage %s: set aside after quota-like failure of %s", account, task["id"])
        self._push_usage()

    def _next_refresh_time(self) -> datetime:
        hour, minute = (int(x) for x in self.refresh_at.split(":"))
        moment = datetime.now().replace(hour=hour, minute=minute, second=0, microsecond=0)
        return moment if moment > datetime.now() else moment + timedelta(days=1)

    def post(self, path: str, body: dict[str, Any], timeout: float = 30) -> dict[str, Any]:
        request = urllib.request.Request(self.gateway + path, json.dumps(body).encode(),
                                         {"Content-Type": "application/json",
                                          **({"Authorization": f"Bearer {self.token}"} if self.token else {})})
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read() or b"{}")

    def refresh(self, names: list[str] | None = None) -> dict[str, Any]:
        updated = {}
        for name in names or list(self.targets):
            if name in self.targets:
                self.catalogs[name] = discover(name, self.targets[name], self.catalogs.get(name))
                updated[name] = self._with_usage(name)
                log.info("catalog %s: %d models ok=%s", name, len(updated[name]["models"]), updated[name]["refresh_ok"])
        return updated

    def register(self) -> None:
        self.post("/node/register", {"node": self.name, "info": {"pid": os.getpid()}, "targets": {
            name: {"concurrency": settings.get("concurrency", 1), "catalog": self._with_usage(name) if name in self.catalogs else None}
            for name, settings in self.targets.items()}})

    def _refresh_and_push(self, names: list[str] | None) -> None:
        catalogs = self.refresh(names)
        self._retry(lambda: self.post("/node/catalog", {"node": self.name, "catalogs": catalogs}))

    def _retry(self, call) -> Any:
        delay = 1.0
        while not self.stop.is_set():
            try:
                return call()
            except (urllib.error.URLError, OSError, ValueError) as exc:
                log.warning("gateway unreachable (%s); retrying in %.0fs", exc, delay)
                self.stop.wait(delay)
                delay = min(delay * 2, 15)

    def start_task(self, task: dict[str, Any]) -> None:
        run_dir = self.data_root / "runs" / task["id"]
        run_dir.mkdir(parents=True, exist_ok=True)
        settings = self.targets[task["target"]]
        spec = {**task, "settings": settings, "gateway_url": self.mcp_url,
                "default_model": (self.catalogs.get(task["target"]) or {}).get("default_model")}
        (run_dir / "task.json").write_text(json.dumps(spec, indent=2))
        env = {**os.environ, "PYTHONPATH": str(REPO_ROOT) + os.pathsep + os.environ.get("PYTHONPATH", "")}
        process = subprocess.Popen([sys.executable, "-m", "taskbridge.runner", str(run_dir)], env=env,
                                   stdin=subprocess.DEVNULL, start_new_session=True)
        with self.lock:
            self.running[task["id"]] = process
        log.info("task %s started on %s (pid %d)", task["id"], task["target"], process.pid)
        threading.Thread(target=self._finish_task, args=(task, process, run_dir), daemon=True).start()

    def _finish_task(self, task: dict[str, Any], process: subprocess.Popen, run_dir: Path) -> None:
        task_id = task["id"]
        process.wait()
        try:
            result = json.loads((run_dir / "result.json").read_text())
        except (OSError, json.JSONDecodeError):
            result = {"status": "failed", "error": f"runner exited {process.returncode} without a result",
                      "log_tail": tail(run_dir / "stderr.log")}
        if task_id in self.cancelled:
            result["status"] = "cancelled"
        self.note_quota_error(task, result)
        self._retry(lambda: self.post("/node/result", {"node": self.name, "task_id": task_id, "result": result}))
        with self.lock:
            self.running.pop(task_id, None)
        log.info("task %s finished: %s", task_id, result.get("status"))

    def cancel(self, task_id: str) -> None:
        with self.lock:
            process = self.running.get(task_id)
        if process and process.poll() is None and task_id not in self.cancelled:
            self.cancelled.add(task_id)
            log.info("cancelling %s", task_id)
            process.send_signal(signal.SIGTERM)

    def poll_once(self) -> None:
        with self.lock:
            running = {task_id: {"log_tail": tail(self.data_root / "runs" / task_id / "stdout.log", 2000)}
                       for task_id in self.running}
        response = self.post("/node/poll", {"node": self.name, "running": running, "hold_s": self.poll_hold_s},
                             timeout=self.poll_hold_s + 15)
        for task_id in response.get("cancel", []):
            self.cancel(task_id)
        for task in response.get("tasks", []):
            self.start_task(task)
        if response.get("refresh"):
            threading.Thread(target=self._refresh_and_push, args=(response["refresh"],), daemon=True).start()

    def run(self) -> None:
        self.refresh()
        self._retry(self.register)
        while not self.stop.is_set():
            if datetime.now() >= self.next_refresh:
                self.next_refresh = self._next_refresh_time()
                threading.Thread(target=self._refresh_and_push, args=(None,), daemon=True).start()
            if (min(self.usage_due.values(), default=float("inf")) <= time.time()
                    and not (self.usage_thread and self.usage_thread.is_alive())):
                self.usage_thread = threading.Thread(target=self.poll_usage, daemon=True)
                self.usage_thread.start()
            if self.updates_due <= time.time():
                self.updates_due = time.time() + self.update_period
                threading.Thread(target=self.check_updates, daemon=True).start()
            if self.memsync_due <= time.time():
                self.memsync_due = time.time() + self.memsync_period
                threading.Thread(target=self.sync_memory, daemon=True).start()
            try:
                self.poll_once()
            except urllib.error.HTTPError as exc:
                log.warning("poll rejected (%s); re-registering", exc)
                self.stop.wait(2)
                self._retry(self.register)
            except (urllib.error.URLError, OSError, ValueError) as exc:
                log.warning("poll failed (%s); retrying", exc)
                self.stop.wait(2)
                self._retry(self.register)  # gateway may have restarted with a fresh database


def load_config(path: str) -> dict[str, Any]:
    with open(os.path.expanduser(path), encoding="utf-8") as handle:
        return json.load(handle)
