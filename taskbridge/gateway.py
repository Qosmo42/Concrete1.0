"""TaskBridge gateway: MCP Streamable HTTP server + SQLite task queue.

The gateway executes nothing. Nodes connect outbound and long-poll
/node/poll for work; MCP clients talk JSON-RPC to /mcp.
"""

from __future__ import annotations

import hmac
import json
import os
import sqlite3
import threading
import time
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from . import FINAL_STATES, MAX_DEPTH, __version__
from .usage import AUTH_ERROR, QUOTA_ERROR, account_for, blocked, normalize, tier

NODE_LOST_S = float(os.environ.get("TASKBRIDGE_NODE_LOST_S", "60"))
POLL_HOLD_S = float(os.environ.get("TASKBRIDGE_POLL_HOLD_S", "20"))
PROTOCOL_VERSION = "2025-06-18"
SUPPORTED_PROTOCOLS = {"2025-06-18", "2025-03-26", "2024-11-05"}
# Stateless revision: server/discover instead of initialize, version + client capabilities in every request's _meta.
# The Cloudflare MCP portal tries it first; shapes mirror common FastMCP servers.
STATELESS_PROTOCOL = "2026-07-28"
INSTRUCTIONS = ("Delegate work to coding harnesses (Codex, Claude Code, OpenCode) on the owner's nodes: list_targets / "
                "find_capability to see models and installed MCP servers, plugins and skills; submit_task then wait_task. "
                "Pass caller with your client name (e.g. chatgpt); notify=true sends a Telegram message at the end.")
# prefer="score": weight of free slots, subscription cost class and configured quality
ROUTING_WEIGHTS = {"load": 1.0, "cost": 1.0, "quality": 1.0, **json.loads(os.environ.get("TASKBRIDGE_ROUTING_WEIGHTS") or "{}")}
# Optional caps per account: {"claude": {"day_tasks": 50, "day_tokens": 2e6, "month_cost_usd": 20}}; units: tasks, tokens, cost_usd
CAPS: dict[str, dict[str, float]] = json.loads(os.environ.get("TASKBRIDGE_CAPS") or "{}")
MAX_FALLBACKS = 2  # retries on other harnesses after a quota/auth failure

SCHEMA = """
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, target TEXT NOT NULL, node TEXT NOT NULL, prompt TEXT NOT NULL,
  cwd TEXT, isolate INTEGER NOT NULL DEFAULT 0, session_id TEXT, timeout_s INTEGER NOT NULL,
  model TEXT, effort TEXT, caller TEXT, parent_task_id TEXT, depth INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL, reason TEXT, cancel_requested INTEGER NOT NULL DEFAULT 0,
  result TEXT, log_tail TEXT, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT);
CREATE INDEX IF NOT EXISTS tasks_status ON tasks(status, target);
CREATE TABLE IF NOT EXISTS targets (
  name TEXT PRIMARY KEY, node TEXT NOT NULL, concurrency INTEGER NOT NULL DEFAULT 1,
  catalog TEXT, updated_at REAL);
CREATE TABLE IF NOT EXISTS nodes (name TEXT PRIMARY KEY, last_seen REAL, info TEXT);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class ToolError(Exception):
    """A caller error reported as an MCP tool result with isError=true."""


class Gateway:
    def __init__(self, db_path: str):
        self.db = sqlite3.connect(db_path, check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("PRAGMA journal_mode=WAL;" + SCHEMA)
        columns = {r[1] for r in self.db.execute("PRAGMA table_info(tasks)")}
        for column, kind in (("routing", "TEXT"), ("notify", "INTEGER NOT NULL DEFAULT 0"), ("account", "TEXT"),
                             ("fallback", "INTEGER NOT NULL DEFAULT 0"), ("fallback_of", "TEXT"), ("fallback_task_id", "TEXT")):
            if column not in columns:
                self.db.execute(f"ALTER TABLE tasks ADD COLUMN {column} {kind}")
        self.lock = threading.RLock()
        self.changed = threading.Condition(self.lock)
        self.refresh_pending: dict[str, set[str]] = {}
        # Nodes get a full grace period after a gateway restart to reconnect and report running tasks.
        with self.lock:
            self.db.execute("UPDATE nodes SET last_seen=?", (time.time(),))

    # --- helpers -------------------------------------------------------------

    def q(self, sql: str, args: tuple = ()) -> list[sqlite3.Row]:
        with self.lock:
            return self.db.execute(sql, args).fetchall()

    def task_row(self, task_id: str) -> dict[str, Any]:
        rows = self.q("SELECT * FROM tasks WHERE id=?", (task_id,))
        if not rows:
            raise ToolError(f"unknown task_id: {task_id}")
        task = dict(rows[0])
        task["isolate"] = bool(task["isolate"])
        task["cancel_requested"] = bool(task["cancel_requested"])
        task["result"] = json.loads(task["result"]) if task["result"] else None
        task["routing"] = json.loads(task["routing"]) if task.get("routing") else None
        task["notify"] = bool(task.get("notify"))
        task["fallback"] = bool(task.get("fallback"))
        return task

    def finish(self, task_id: str, status: str, reason: str = "", result: dict | None = None) -> None:
        with self.lock:
            changed = self.db.execute(
                "UPDATE tasks SET status=?, reason=?, result=COALESCE(?, result), finished_at=?,"
                " log_tail=COALESCE(?, log_tail) WHERE id=? AND status NOT IN ('succeeded','failed','cancelled','timed_out')",
                (status, reason, json.dumps(result) if result else None, now_iso(),
                 (result or {}).get("log_tail"), task_id)).rowcount
            if changed and status == "failed":
                self._fallback(task_id)
            self.changed.notify_all()
        if changed:
            self.notify(task_id)

    def notify(self, task_id: str) -> None:
        """Optional end-of-task message to Telegram (tasks submitted with notify=true)."""
        task = self.task_row(task_id)
        token, chat = os.environ.get("TASKBRIDGE_TELEGRAM_BOT_TOKEN"), os.environ.get("TASKBRIDGE_TELEGRAM_CHAT_ID")
        if not (task["notify"] and token and chat):
            return
        summary = (task["result"] or {}).get("summary") or task["reason"] or ""
        text = f"TaskBridge {task['id']} · {task['target']} · {task['status']}\n{summary[:500]}"
        body = {"chat_id": chat, "text": text, "disable_web_page_preview": "true"}
        if os.environ.get("TASKBRIDGE_TELEGRAM_THREAD_ID"):
            body["message_thread_id"] = os.environ["TASKBRIDGE_TELEGRAM_THREAD_ID"]

        def send() -> None:
            try:
                urllib.request.urlopen(f"{os.environ.get('TASKBRIDGE_TELEGRAM_API', 'https://api.telegram.org')}/bot{token}/sendMessage",
                                       urllib.parse.urlencode(body).encode(), timeout=15).read()
            except Exception as exc:  # best effort; never log the URL (it holds the bot token)
                print(f"telegram notify failed for {task_id}: {type(exc).__name__} {getattr(exc, 'code', '')}", flush=True)
        threading.Thread(target=send, daemon=True).start()

    def node_online(self, node: str) -> bool:
        rows = self.q("SELECT last_seen FROM nodes WHERE name=?", (node,))
        return bool(rows) and time.time() - (rows[0]["last_seen"] or 0) < NODE_LOST_S

    def sweep(self) -> None:
        """Fail running tasks of nodes that stopped polling (heartbeat lost)."""
        with self.lock:
            for row in self.db.execute("SELECT name FROM nodes WHERE last_seen < ?", (time.time() - NODE_LOST_S,)).fetchall():
                for task in self.db.execute("SELECT id FROM tasks WHERE node=? AND status='running'", (row["name"],)).fetchall():
                    self.finish(task["id"], "failed", "node_lost")

    # --- MCP tools -----------------------------------------------------------

    def list_targets(self) -> dict[str, Any]:
        targets = []
        for row in self.q("SELECT * FROM targets ORDER BY name"):
            counts = {r["status"]: r["n"] for r in self.q(
                "SELECT status, COUNT(*) n FROM tasks WHERE target=? AND status IN ('queued','running') GROUP BY status", (row["name"],))}
            targets.append({"target": row["name"], "node": row["node"], "online": self.node_online(row["node"]),
                            "concurrency": row["concurrency"], "queued": counts.get("queued", 0),
                            "running": counts.get("running", 0), "catalog": json.loads(row["catalog"] or "{}")})
        # harness versions at a glance, one line per installed harness (several targets may share one)
        lines = {f"{t['node']}/{i.get('binary', t['target'])}: {i.get('installed') or '?'}"
                 + (f" -> {i['latest']}" if i.get("status") == "update available" else "")
                 + f" ({i.get('method', '?')}, {i['status']})"
                 for t in targets if (i := t["catalog"].get("install"))}
        return {"targets": targets, "updates": sorted(lines)}

    def _validate_catalog(self, catalog: dict[str, Any], model: str, effort: str) -> None:
        models = {m["id"]: m for m in catalog.get("models", [])}
        if not models:
            return  # never refreshed: nothing to validate against
        if model and model not in models:
            raise ToolError(f"model {model!r} is not in the catalog; allowed: {sorted(models)}")
        if effort:
            chosen = models.get(model or catalog.get("default_model") or "")
            allowed = chosen["efforts"] if chosen else sorted({e for m in models.values() for e in m["efforts"]})
            if effort not in allowed:
                raise ToolError(f"effort {effort!r} is not supported for model {model or catalog.get('default_model')!r}; allowed: {allowed}")

    def _score(self, target: dict[str, Any]) -> float:
        routing = target["catalog"].get("routing") or {}
        free = max(0, target["concurrency"] - target["running"] - target["queued"]) / max(1, target["concurrency"])
        cost = {"subscription": 1.0, "api": 0.0}.get(routing.get("cost"), 0.5)
        return round(ROUTING_WEIGHTS["load"] * free + ROUTING_WEIGHTS["cost"] * cost
                     + ROUTING_WEIGHTS["quality"] * float(routing.get("quality", 0.5)), 3)

    def _unusable(self, catalog: dict[str, Any], account: str) -> str:
        """Why routing must avoid this account now: subscription state, then the optional caps."""
        return blocked((catalog.get("usage") or {}).get(account)) or self.cap_hit(account)

    # --- usage accounting and caps ---------------------------------------------

    def accounting(self, account: str | None = None) -> dict[str, Any]:
        """Per account: tasks, tokens and cost reported by the harnesses, today / last 7 days / this month (UTC)."""
        now = datetime.now(timezone.utc)
        starts = {"day": now.strftime("%Y-%m-%d"), "week": (now - timedelta(days=7)).isoformat(timespec="seconds"),
                  "month": now.strftime("%Y-%m")}
        sql = "SELECT account, status, result, created_at FROM tasks WHERE account IS NOT NULL AND created_at >= ?"
        rows = self.q(sql + (" AND account=?" if account else ""), (starts["month"] if starts["month"] < starts["week"]
                                                                     else starts["week"], *((account,) if account else ())))
        out: dict[str, dict[str, dict[str, float]]] = {}
        for row in rows:
            used = normalize((json.loads(row["result"]) if row["result"] else {}).get("usage"))
            for window, start in starts.items():
                if row["created_at"] < start:
                    continue
                bucket = out.setdefault(row["account"], {}).setdefault(window, {"tasks": 0, "failed": 0, "tokens": 0, "cost_usd": 0.0})
                bucket["tasks"] += 1
                bucket["failed"] += row["status"] in ("failed", "timed_out")
                bucket["tokens"] += used.get("tokens_in", 0) + used.get("tokens_out", 0)
                bucket["cost_usd"] = round(bucket["cost_usd"] + used.get("cost_usd", 0), 6)
        for name, caps in CAPS.items():
            out.setdefault(name, {})["caps"] = caps
        return out

    def cap_hit(self, account: str) -> str:
        caps = CAPS.get(account)
        if not caps:
            return ""
        totals = self.accounting(account).get(account, {})
        for key, limit in caps.items():
            window, _, unit = key.partition("_")
            if totals.get(window, {}).get(unit, 0) >= limit:
                return f"over cap {key}={limit:g}"
        return ""

    # --- fallback ----------------------------------------------------------------

    def _fallback(self, task_id: str) -> None:
        """Quota/auth failure of a task that allows it: same prompt on an equivalent model of another harness."""
        task = self.task_row(task_id)
        text = f"{task['reason'] or ''}\n{(task['result'] or {}).get('error', '')}\n{task['log_tail'] or ''}"
        cause = "quota" if QUOTA_ERROR.search(text) else "auth" if AUTH_ERROR.search(text) else ""
        if not (task["fallback"] and cause):
            return
        tried, origin = [task["target"]], task
        while origin["fallback_of"]:
            origin = self.task_row(origin["fallback_of"])
            tried.append(origin["target"])
        if len(tried) > MAX_FALLBACKS:
            return
        chain, parent = [], self.task_row(task["parent_task_id"]) if task["parent_task_id"] else None
        while parent:
            chain.append(parent["target"])
            parent = self.task_row(parent["parent_task_id"]) if parent["parent_task_id"] else None
        failed_catalog = json.loads((self.q("SELECT catalog FROM targets WHERE name=?", (task["target"],)) or [{"catalog": "{}"}])[0]["catalog"] or "{}")
        wanted = tier(task["model"] or (failed_catalog.get("task_defaults") or {}).get("model")
                      or failed_catalog.get("default_model") or "", (failed_catalog.get("routing") or {}).get("tiers"))
        candidates = []
        for target in self.list_targets()["targets"]:
            catalog = target["catalog"]
            if target["target"] in tried or target["target"] in chain or not target["online"] \
                    or (task["cwd"] and target["node"] != task["node"]):  # an explicit cwd is a path on the original node
                continue
            overrides = (catalog.get("routing") or {}).get("tiers")
            preferred = [(catalog.get("task_defaults") or {}).get("model"), catalog.get("default_model")]
            models = [m for m in preferred if m] + [m["id"] for m in catalog.get("models", [])]
            model = next((m for m in models if tier(m, overrides) == wanted), None)
            if model and not self._unusable(catalog, account_for(model, catalog.get("usage_accounts") or {}, target["target"])):
                candidates.append({"target": target["target"], "node": target["node"], "model": model, "score": self._score(target)})
        record = {"from_task": task_id, "from_target": task["target"], "cause": cause, "tier": wanted,
                  "tried": tried, "candidates": sorted(candidates, key=lambda c: (-c["score"], c["target"]))}
        if not candidates:
            self.db.execute("UPDATE tasks SET routing=? WHERE id=?",
                            (json.dumps({**(task["routing"] or {}), "fallback": {**record, "chosen": None}}), task_id))
            return
        chosen = record["candidates"][0]
        new_id = "tb-" + uuid.uuid4().hex[:16]
        catalog = next(t["catalog"] for t in self.list_targets()["targets"] if t["target"] == chosen["target"])
        self.db.execute(
            "INSERT INTO tasks (id,target,node,prompt,cwd,isolate,session_id,timeout_s,model,effort,caller,parent_task_id,depth,"
            "status,created_at,routing,notify,account,fallback,fallback_of) VALUES (?,?,?,?,?,?,NULL,?,?,NULL,?,?,?,'queued',?,?,?,?,1,?)",
            (new_id, chosen["target"], chosen["node"], task["prompt"], task["cwd"], int(task["isolate"]), task["timeout_s"],
             chosen["model"], task["caller"], task["parent_task_id"], task["depth"], now_iso(),
             json.dumps({"fallback": {**record, "chosen": chosen["target"]}}), int(task["notify"]),
             account_for(chosen["model"], catalog.get("usage_accounts") or {}, chosen["target"]), task_id))
        self.db.execute("UPDATE tasks SET fallback_task_id=? WHERE id=?", (new_id, task_id))

    def find_capability(self, query: str, kind: str = "") -> dict[str, Any]:
        query = query.strip().lower()
        if not query:
            raise ToolError("query is required")
        found: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for target in self.list_targets()["targets"]:
            catalog = target["catalog"]
            items = catalog.get("capabilities", []) + [{"kind": "model", "name": m["id"], "enabled": True}
                                                       for m in catalog.get("models", [])]
            for item in items:
                if query in item["name"].lower() and kind in ("", item["kind"]):
                    found.setdefault((item["kind"], item["name"]), []).append(
                        {"target": target["target"], "online": target["online"], "enabled": item["enabled"],
                         **({"detail": item["detail"]} if item.get("detail") else {})})
        return {"matches": [{"kind": k, "name": n, "targets": t} for (k, n), t in sorted(found.items())]}

    def capability_diff(self, source: str, targets: list[str] | None) -> dict[str, Any]:
        """What each target lacks or adds compared with the source harness (report only, nothing is applied)."""
        listing = {t["target"]: t for t in self.list_targets()["targets"]}
        if source not in listing:
            raise ToolError(f"unknown source target {source!r}; known: {sorted(listing)}")
        names = lambda t: {(c["kind"], c["name"].lower()): c["name"] for c in listing[t]["catalog"].get("capabilities", [])}
        base = names(source)
        diff = {}
        for name in targets or [t for t in listing if t != source]:
            if name not in listing:
                raise ToolError(f"unknown target {name!r}")
            have = names(name)
            diff[name] = {"missing": sorted(f"{k}:{base[(k, n)]}" for k, n in base.keys() - have.keys()),
                          "extra": sorted(f"{k}:{have[(k, n)]}" for k, n in have.keys() - base.keys()),
                          "common": len(base.keys() & have.keys())}
        return {"source": source, "manifest": sorted(f"{k}:{v}" for (k, _), v in base.items()), "targets": diff,
                "note": "names are compared case-insensitively per kind; a plugin may exist under another name elsewhere"}

    def _resolve(self, args: dict[str, Any], caller: str, chain: list[str]) -> tuple[str, str, dict[str, Any]]:
        """Pick a target for a capability and/or model; returns (target, target-specific model id, routing record)."""
        capability, model = str(args.get("capability") or "").strip(), str(args.get("model") or "").strip()
        prefer = args.get("prefer") or "caller"
        if prefer not in ("caller", "score"):
            raise ToolError("prefer must be 'caller' or 'score'")
        kind, _, name = capability.rpartition(":") if capability.split(":", 1)[0] in ("mcp", "plugin", "skill") else ("", "", capability)
        matches, skipped = [], []
        for target in self.list_targets()["targets"]:
            catalog = target["catalog"]
            if capability and not any(c["enabled"] and c["name"].lower() == name.lower() and kind in ("", c["kind"])
                                      for c in catalog.get("capabilities", [])):
                continue
            model_id = ""
            if model:
                ids = [m["id"] for m in catalog.get("models", []) if m["id"] == model or m["id"].endswith("/" + model)]
                if not ids:
                    continue
                model_id = model if model in ids else ids[0]
            used_model = model_id or (catalog.get("task_defaults") or {}).get("model") or catalog.get("default_model") or ""
            account = account_for(used_model, catalog.get("usage_accounts") or {}, target["target"])
            why = self._unusable(catalog, account)
            if why:
                skipped.append(f"{target['target']} (subscription {account} {why})")
                continue
            if not target["online"] or target["target"] in chain:
                skipped.append(f"{target['target']} ({'in delegation chain' if target['target'] in chain else 'offline'})")
                continue
            matches.append({"target": target["target"], "model": model_id, "score": self._score(target)})
        wanted = " and ".join(x for x in (f"capability {capability!r}" if capability else "",
                                           f"model {model!r}" if model else "") if x)
        if not matches:
            raise ToolError(f"no usable target offers {wanted}" + (f"; skipped: {skipped}" if skipped else ""))
        matches.sort(key=lambda m: (-m["score"], m["target"]))
        chosen = next((m for m in matches if prefer == "caller" and m["target"] == caller), None)
        reason = f"caller's own harness offers {wanted}" if chosen else (
            f"highest score among {len(matches)} targets offering {wanted}" if len(matches) > 1 else f"only target offering {wanted}")
        chosen = chosen or matches[0]
        return chosen["target"], chosen["model"], {"requested": {k: args[k] for k in ("capability", "model", "prefer") if args.get(k)},
                                                    "chosen": chosen["target"], "reason": reason, "candidates": matches,
                                                    "skipped": skipped, "weights": ROUTING_WEIGHTS if prefer == "score" else None}

    def submit_task(self, args: dict[str, Any], headers: dict[str, str]) -> dict[str, Any]:
        target, prompt = args.get("target"), str(args.get("prompt") or "").strip()
        if not prompt:
            raise ToolError("prompt is required")
        timeout_s = args.get("timeout_s", 1800)
        if type(timeout_s) is not int or not 1 <= timeout_s <= 86400:
            raise ToolError("timeout_s must be an integer between 1 and 86400")
        if type(args.get("isolate", False)) is not bool:
            raise ToolError("isolate must be a boolean")
        notify = args.get("notify", os.environ.get("TASKBRIDGE_NOTIFY_DEFAULT", "") in ("1", "true"))
        if type(notify) is not bool:
            raise ToolError("notify must be a boolean")
        header_parent = headers.get("x-taskbridge-parent-task") or ""
        # MCP configs send ${TASKBRIDGE_TASK_ID}; outside a task it may arrive empty or unexpanded
        parent_id = args.get("parent_task_id") or (header_parent if header_parent.startswith("tb-") else None)
        depth, chain = 0, []
        if parent_id:
            parent = self.task_row(parent_id)
            depth = parent["depth"] + 1
            while parent:
                chain.append(parent["target"])
                parent = self.task_row(parent["parent_task_id"]) if parent["parent_task_id"] else None
            # anti-loop guard, not a permission: bounded chains, no target twice
            if depth > MAX_DEPTH:
                raise ToolError(f"delegation depth {depth} exceeds the maximum of {MAX_DEPTH}")
        caller = args.get("caller") or headers.get("x-taskbridge-caller") or "anonymous"
        fallback = args.get("fallback", not target)  # routed tasks may move; an explicit target only if asked
        if type(fallback) is not bool:
            raise ToolError("fallback must be a boolean")
        model, effort, routing = str(args.get("model") or ""), str(args.get("effort") or ""), None
        if not target:
            if not (args.get("capability") or model):
                raise ToolError("target is required unless capability or model is given")
            target, model, routing = self._resolve(args, caller, chain)
        rows = self.q("SELECT * FROM targets WHERE name=?", (target,))
        if not rows:
            raise ToolError(f"unknown target {target!r}; known: {[r['name'] for r in self.q('SELECT name FROM targets')]}")
        if target in chain:
            raise ToolError(f"cycle refused: target {target!r} is already in the delegation chain {list(reversed(chain))}")
        catalog = json.loads(rows[0]["catalog"] or "{}")
        defaults = catalog.get("task_defaults") or {}
        defaults = {**defaults, **((defaults.get("callers") or {}).get(caller) or {})}  # per-caller beats per-target
        if not model and defaults.get("model"):
            model = defaults["model"]
        if not effort and defaults.get("effort") and defaults["effort"] in next(
                (m["efforts"] for m in catalog.get("models", []) if m["id"] == (model or catalog.get("default_model"))),
                [defaults["effort"]]):  # skip a default effort the chosen model does not support
            effort = defaults["effort"]
        self._validate_catalog(catalog, model, effort)
        account = account_for(model or catalog.get("default_model") or "", catalog.get("usage_accounts") or {}, target)
        warning = self._unusable(catalog, account)
        task_id = "tb-" + uuid.uuid4().hex[:16]
        with self.lock:
            self.db.execute(
                "INSERT INTO tasks (id,target,node,prompt,cwd,isolate,session_id,timeout_s,model,effort,caller,"
                "parent_task_id,depth,status,created_at,routing,notify,account,fallback) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'queued',?,?,?,?,?)",
                (task_id, target, rows[0]["node"], prompt, args.get("cwd") or None, int(bool(args.get("isolate"))),
                 args.get("session_id") or None, timeout_s, model or None, effort or None, caller, parent_id, depth, now_iso(),
                 json.dumps(routing) if routing else None, int(notify), account, int(fallback)))
            self.changed.notify_all()
        return {"task_id": task_id, "status": "queued", "target": target, "depth": depth,
                **({"model": model, "routing": routing} if routing else {}),
                **({"warning": f"subscription {account} {warning}"} if warning else {})}

    def view(self, task: dict[str, Any], full: bool = True) -> dict[str, Any]:
        keys = ["id", "target", "node", "status", "reason", "caller", "parent_task_id", "depth", "model", "effort",
                "session_id", "cwd", "isolate", "timeout_s", "created_at", "started_at", "finished_at", "routing", "notify",
                "account", "fallback", "fallback_of", "fallback_task_id"]
        out = {k: task[k] for k in keys}
        if task["result"]:
            out["usage"] = normalize(task["result"].get("usage"))
        if full:
            out["prompt"] = task["prompt"]
            out["result"] = task["result"]
            out["log_tail"] = task["log_tail"] or ""
        elif task["result"]:
            out["summary"] = task["result"].get("summary", "")
        return out

    def wait_task(self, task_id: str, max_wait_s: float) -> dict[str, Any]:
        """Follows fallbacks: a task retried elsewhere returns the retry's state, with the ids it came through."""
        deadline = time.monotonic() + max(0.0, min(float(max_wait_s), 50.0))
        path = [task_id]
        with self.changed:
            while True:
                task = self.task_row(path[-1])
                if task["status"] in FINAL_STATES and task["fallback_task_id"]:
                    path.append(task["fallback_task_id"])
                    continue
                if task["status"] in FINAL_STATES or time.monotonic() >= deadline:
                    break
                self.changed.wait(deadline - time.monotonic())
        return {**self.view(task), **({"fallback_path": path} if len(path) > 1 else {})}

    def list_tasks(self, args: dict[str, Any]) -> dict[str, Any]:
        sql, params = "SELECT * FROM tasks WHERE 1=1", []
        for key in ("status", "target"):
            if args.get(key):
                sql += f" AND {key}=?"
                params.append(args[key])
        limit = max(1, min(int(args.get("limit") or 20), 200))
        rows = self.q(sql + " ORDER BY created_at DESC, rowid DESC LIMIT ?", (*params, limit))
        return {"tasks": [self.view(self.task_row(r["id"]), full=False) for r in rows]}

    def cancel_task(self, task_id: str) -> dict[str, Any]:
        task = self.task_row(task_id)
        if task["status"] == "queued":
            self.finish(task_id, "cancelled", "cancelled before start")
        elif task["status"] == "running":
            with self.changed:
                self.db.execute("UPDATE tasks SET cancel_requested=1 WHERE id=?", (task_id,))
                self.changed.notify_all()
            self.wait_task(task_id, 15)
        return self.view(self.task_row(task_id), full=False)

    def continue_task(self, args: dict[str, Any], headers: dict[str, str]) -> dict[str, Any]:
        previous = self.task_row(str(args.get("task_id")))
        session_id = (previous["result"] or {}).get("session_id")
        if not session_id:
            raise ToolError(f"task {previous['id']} has no harness session_id to continue (status {previous['status']})")
        return self.submit_task({
            "target": previous["target"], "prompt": args.get("prompt"), "session_id": session_id,
            "cwd": (previous["result"] or {}).get("cwd") or previous["cwd"], "isolate": False,
            "timeout_s": args.get("timeout_s", previous["timeout_s"]), "model": previous["model"],
            "effort": previous["effort"], "caller": args.get("caller") or previous["caller"],
            "notify": args.get("notify", previous["notify"]),
            "parent_task_id": previous["parent_task_id"]}, {})

    def refresh_targets(self, target: str | None) -> dict[str, Any]:
        rows = self.q("SELECT name, node, updated_at FROM targets" + (" WHERE name=?" if target else ""),
                      (target,) if target else ())
        if target and not rows:
            raise ToolError(f"unknown target {target!r}")
        requested = time.time()
        with self.changed:
            for row in rows:
                self.refresh_pending.setdefault(row["node"], set()).add(row["name"])
            self.changed.notify_all()
            deadline = time.monotonic() + 45
            while time.monotonic() < deadline:
                waiting = [r["name"] for r in self.q("SELECT name, node, updated_at FROM targets" + (" WHERE name=?" if target else ""),
                                                     (target,) if target else ())
                           if (r["updated_at"] or 0) < requested and self.node_online(r["node"])]
                if not waiting:
                    break
                self.changed.wait(1)
        listing = self.list_targets()["targets"]
        return {"targets": [t for t in listing if not target or t["target"] == target]}

    def call_tool(self, name: str, args: dict[str, Any], headers: dict[str, str]) -> dict[str, Any]:
        if name == "list_targets":
            return {**self.list_targets(), "accounting": self.accounting()}
        if name == "capability_diff":
            return self.capability_diff(str(args.get("source") or "claude"), args.get("targets"))
        if name == "find_capability":
            return self.find_capability(str(args.get("query") or ""), str(args.get("kind") or ""))
        if name == "submit_task":
            return self.submit_task(args, headers)
        if name == "wait_task":
            return self.wait_task(str(args.get("task_id")), args.get("max_wait_s", 30))
        if name == "get_task":
            return self.view(self.task_row(str(args.get("task_id"))))
        if name == "list_tasks":
            return self.list_tasks(args)
        if name == "cancel_task":
            return self.cancel_task(str(args.get("task_id")))
        if name == "continue_task":
            return self.continue_task(args, headers)
        if name == "refresh_targets":
            return self.refresh_targets(args.get("target"))
        raise ToolError(f"unknown tool: {name}")

    # --- node protocol -------------------------------------------------------

    def node_register(self, body: dict[str, Any]) -> dict[str, Any]:
        node = body["node"]
        with self.changed:
            self.db.execute("INSERT INTO nodes(name,last_seen,info) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET "
                            "last_seen=excluded.last_seen, info=excluded.info", (node, time.time(), json.dumps(body.get("info", {}))))
            for name, target in body.get("targets", {}).items():
                self.db.execute(
                    "INSERT INTO targets(name,node,concurrency,catalog,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET "
                    "node=excluded.node, concurrency=excluded.concurrency, catalog=COALESCE(excluded.catalog, targets.catalog), "
                    "updated_at=COALESCE(excluded.updated_at, targets.updated_at)",
                    (name, node, int(target.get("concurrency", 1)),
                     json.dumps(target["catalog"]) if target.get("catalog") else None,
                     time.time() if target.get("catalog") else None))
            self.changed.notify_all()
        return {"ok": True}

    def node_catalog(self, body: dict[str, Any]) -> dict[str, Any]:
        with self.changed:
            for name, catalog in body.get("catalogs", {}).items():
                # a usage-only push must not count as a refresh (refresh_targets waits on updated_at)
                self.db.execute("UPDATE targets SET catalog=?, updated_at=COALESCE(?, updated_at) WHERE name=? AND node=?",
                                (json.dumps(catalog), None if body.get("usage_only") else time.time(), name, body["node"]))
            self.changed.notify_all()
        return {"ok": True}

    def node_poll(self, body: dict[str, Any]) -> dict[str, Any]:
        node, running = body["node"], body.get("running", {})
        deadline = time.monotonic() + min(float(body.get("hold_s", POLL_HOLD_S)), POLL_HOLD_S)
        with self.changed:
            self.db.execute("UPDATE nodes SET last_seen=? WHERE name=?", (time.time(), node))
            for task_id, progress in running.items():
                self.db.execute("UPDATE tasks SET log_tail=? WHERE id=? AND node=?", (progress.get("log_tail"), task_id, node))
            # running here but not on the node: the node restarted or never got it
            for row in self.db.execute("SELECT id FROM tasks WHERE node=? AND status='running'", (node,)).fetchall():
                if row["id"] not in running:
                    self.finish(row["id"], "failed", "node_lost")
            while True:
                response = self._poll_response(node, running)
                if response["tasks"] or response["cancel"] or response["refresh"] or time.monotonic() >= deadline:
                    return response
                self.changed.wait(deadline - time.monotonic())
                self.db.execute("UPDATE nodes SET last_seen=? WHERE name=?", (time.time(), node))

    def _poll_response(self, node: str, running: dict[str, Any]) -> dict[str, Any]:
        cancel = [r["id"] for r in self.db.execute(
            "SELECT id, status, cancel_requested FROM tasks WHERE node=? AND id IN (%s)" % ",".join("?" * len(running)),
            (node, *running)).fetchall() if r["cancel_requested"] or r["status"] in FINAL_STATES] if running else []
        tasks = []
        for target in self.db.execute("SELECT name, concurrency FROM targets WHERE node=?", (node,)).fetchall():
            busy = self.db.execute("SELECT COUNT(*) FROM tasks WHERE target=? AND status='running'", (target["name"],)).fetchone()[0]
            free = target["concurrency"] - busy
            if free <= 0:
                continue
            for row in self.db.execute("SELECT id FROM tasks WHERE target=? AND status='queued' ORDER BY created_at, rowid LIMIT ?",
                                       (target["name"], free)).fetchall():
                self.db.execute("UPDATE tasks SET status='running', started_at=?, node=? WHERE id=?", (now_iso(), node, row["id"]))
                tasks.append(self.task_row(row["id"]))
        if tasks:
            self.changed.notify_all()
        refresh = sorted(self.refresh_pending.pop(node, set()))
        return {"tasks": tasks, "cancel": cancel, "refresh": refresh}

    def node_result(self, body: dict[str, Any]) -> dict[str, Any]:
        result = body["result"]
        status = result.get("status") if result.get("status") in FINAL_STATES else "failed"
        self.finish(body["task_id"], status, result.get("error", "") if status != "succeeded" else "", result)
        return {"ok": True}


TOOLS = [
    {"name": "list_targets", "description": "List harness targets with node, online state, queue counts, model/effort "
     "catalog and capabilities (MCP servers, plugins, skills installed on each harness). `accounting` sums tasks, "
     "tokens and cost per subscription account (day, week, month) with optional caps. `updates` summarizes "
     "each harness's install method, installed and latest version (checked twice a day, never installed automatically).",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "find_capability", "description": "Search MCP servers, plugins, skills and models across all harnesses "
     "(case-insensitive substring); shows which targets offer each match.",
     "inputSchema": {"type": "object", "required": ["query"], "properties": {
         "query": {"type": "string"}, "kind": {"type": "string", "enum": ["mcp", "plugin", "skill", "model"]}}}},
    {"name": "submit_task", "description": "Queue a task on a target harness; returns task_id immediately. Use wait_task to wait. "
     "Instead of target, give capability and/or model: the gateway picks the harness (caller's own first, else best score) "
     "and records why in the task's routing.",
     "inputSchema": {"type": "object", "required": ["prompt"], "properties": {
         "target": {"type": "string"}, "prompt": {"type": "string"},
         "capability": {"type": "string", "description": "MCP server, plugin or skill name the task needs, optionally "
                        "prefixed with its kind (mcp:semble). Used when target is omitted."},
         "prefer": {"type": "string", "enum": ["caller", "score"], "default": "caller",
                    "description": "With several matches: the caller's own harness, or the highest score (load, cost, quality)."},
         "cwd": {"type": "string", "description": "Working directory on the node; default per target."},
         "isolate": {"type": "boolean", "default": False, "description": "Run in a new isolated git worktree of cwd."},
         "session_id": {"type": "string", "description": "Harness session to continue."},
         "timeout_s": {"type": "integer", "default": 1800, "minimum": 1, "maximum": 86400},
         "model": {"type": "string", "description": "Model id; without target, also matches provider/model ids on other harnesses."},
         "effort": {"type": "string"},
         "caller": {"type": "string", "description": "Who is submitting (until authentication exists)."},
         "notify": {"type": "boolean", "description": "Send a Telegram message when the task ends (if configured)."},
         "fallback": {"type": "boolean", "description": "On a quota/auth failure, retry on an equivalent model of another "
                      "harness. Default: true without target, false with an explicit target."},
         "parent_task_id": {"type": "string", "description": "Task this one is delegated from (chain guard)."}}}},
    {"name": "wait_task", "description": "Wait until the task finishes or max_wait_s (<= 50) passes, then return its state.",
     "inputSchema": {"type": "object", "required": ["task_id"], "properties": {
         "task_id": {"type": "string"}, "max_wait_s": {"type": "number", "default": 30, "maximum": 50}}}},
    {"name": "get_task", "description": "Task state, normalized result when finished, last log lines.",
     "inputSchema": {"type": "object", "required": ["task_id"], "properties": {"task_id": {"type": "string"}}}},
    {"name": "list_tasks", "description": "List recent tasks, optionally filtered.",
     "inputSchema": {"type": "object", "properties": {
         "status": {"type": "string", "enum": ["queued", "running", "succeeded", "failed", "cancelled", "timed_out"]},
         "target": {"type": "string"}, "limit": {"type": "integer", "default": 20, "maximum": 200}}}},
    {"name": "cancel_task", "description": "Cancel a queued or running task; a running harness process is terminated.",
     "inputSchema": {"type": "object", "required": ["task_id"], "properties": {"task_id": {"type": "string"}}}},
    {"name": "continue_task", "description": "New task on the same target continuing the previous task's harness session.",
     "inputSchema": {"type": "object", "required": ["task_id", "prompt"], "properties": {
         "task_id": {"type": "string"}, "prompt": {"type": "string"}, "timeout_s": {"type": "integer"},
         "caller": {"type": "string"}, "notify": {"type": "boolean"}}}},
    {"name": "capability_diff", "description": "Compare installed MCP servers, plugins and skills of one harness (source, "
     "default claude) with the others: what each lacks or adds. Report only; nothing is installed.",
     "inputSchema": {"type": "object", "properties": {"source": {"type": "string", "default": "claude"},
                                                      "targets": {"type": "array", "items": {"type": "string"}}}}},
    {"name": "refresh_targets", "description": "Ask nodes to re-discover models/efforts now (all targets or one); waits up to 45 s.",
     "inputSchema": {"type": "object", "properties": {"target": {"type": "string"}}}},
]


def make_handler(gateway: Gateway):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *args: Any) -> None:
            if os.environ.get("TASKBRIDGE_HTTP_LOG"):
                super().log_message(fmt, *args)

        def _send(self, code: int, body: Any = None, headers: dict[str, str] | None = None) -> None:
            data = b"" if body is None else json.dumps(body).encode()
            self.send_response(code)
            if body is not None:
                self.send_header("Content-Type", "application/json")
            for key, value in (headers or {}).items():
                self.send_header(key, value)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            if self.path == "/healthz":
                return self._send(200, {"ok": True, "version": __version__})
            # no server-initiated SSE stream: allowed by Streamable HTTP
            self._send(405 if self.path.startswith("/mcp") else 404, {"error": "method not allowed"}, {"Allow": "POST"})

        def do_DELETE(self) -> None:
            self._send(405, {"error": "sessions are stateless"}, {"Allow": "POST"})

        def do_POST(self) -> None:
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"null")
            except json.JSONDecodeError:
                return self._send(400, {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}})
            path = self.path.split("?")[0]
            if path.startswith("/mcp"):
                if not self._authorized("TASKBRIDGE_MCP_TOKEN"):
                    return self._send(401, {"error": "bearer token required"}, {"WWW-Authenticate": "Bearer"})
                return self._mcp(body)
            routes = {"/node/register": gateway.node_register, "/node/poll": gateway.node_poll,
                      "/node/result": gateway.node_result, "/node/catalog": gateway.node_catalog}
            if path not in routes:
                return self._send(404, {"error": "not found"})
            if not self._node_authorized(body):
                return self._send(401, {"error": "node token required"})
            try:
                self._send(200, routes[path](body))
            except (KeyError, TypeError, ValueError) as exc:
                self._send(400, {"error": f"{type(exc).__name__}: {exc}"})

        def _node_authorized(self, body: Any) -> bool:
            # TASKBRIDGE_NODE_TOKENS = JSON {"<node>": "<token>"}: one token per host, bound to its node name
            tokens = json.loads(os.environ.get("TASKBRIDGE_NODE_TOKENS") or "{}")
            node = body.get("node") if isinstance(body, dict) else None
            if node in tokens:
                return hmac.compare_digest(self.headers.get("Authorization", ""), f"Bearer {tokens[node]}")
            return self._authorized("TASKBRIDGE_NODE_TOKEN") and not (tokens and not os.environ.get("TASKBRIDGE_NODE_TOKEN"))

        def _authorized(self, variable: str) -> bool:
            # The origin is reachable through the tunnel without the portal's per-server Access policy,
            # so each surface can require its own static bearer token (unset = open, for local use).
            token = os.environ.get(variable, "")
            return not token or hmac.compare_digest(self.headers.get("Authorization", ""), f"Bearer {token}")

        def _mcp(self, body: Any) -> None:
            messages = body if isinstance(body, list) else [body]
            headers = {k.lower(): v for k, v in self.headers.items()}
            replies = [r for r in (self._rpc(m, headers) for m in messages) if r is not None]
            if not replies:
                return self._send(202)
            extra = {"Mcp-Session-Id": uuid.uuid4().hex} if any(
                isinstance(m, dict) and m.get("method") == "initialize" for m in messages) else {}
            self._send(200, replies if isinstance(body, list) else replies[0], extra)

        def _rpc(self, message: Any, headers: dict[str, str]) -> dict[str, Any] | None:
            if not isinstance(message, dict) or "method" not in message:
                return None  # responses/garbage from the client need no reply
            rid, method, params = message.get("id"), message["method"], message.get("params") or {}
            self.log_message("rpc %s %s session=%s protocol=%s", method, params.get("name", "") if isinstance(params, dict) else "",
                             headers.get("mcp-session-id", "-"), headers.get("mcp-protocol-version", "-"))
            if rid is None:
                return None  # notification
            meta = params.get("_meta") if isinstance(params.get("_meta"), dict) else {}
            stateless = STATELESS_PROTOCOL in (meta.get("io.modelcontextprotocol/protocolVersion"), headers.get("mcp-protocol-version"))
            if method == "server/discover":
                result = {"_meta": {"io.modelcontextprotocol/serverInfo": {"name": "taskbridge", "version": __version__}},
                          "ttlMs": 0, "cacheScope": "private", "supportedVersions": [STATELESS_PROTOCOL],
                          "capabilities": {"tools": {"listChanged": False}}, "instructions": INSTRUCTIONS}
            elif method == "initialize":
                requested = params.get("protocolVersion")
                result = {"protocolVersion": requested if requested in SUPPORTED_PROTOCOLS else PROTOCOL_VERSION,
                          "capabilities": {"tools": {"listChanged": False}},
                          "serverInfo": {"name": "taskbridge", "version": __version__}, "instructions": INSTRUCTIONS}
            elif method == "ping":
                result = {}
            elif method == "tools/list":
                result = {"tools": TOOLS, **({"cacheScope": "private", "ttlMs": 0} if stateless else {})}
            elif method == "tools/call":
                try:
                    value = gateway.call_tool(params.get("name", ""), params.get("arguments") or {}, headers)
                    result = {"content": [{"type": "text", "text": json.dumps(value, indent=2)}],
                              "structuredContent": value, "isError": False}
                except ToolError as exc:
                    result = {"content": [{"type": "text", "text": str(exc)}], "isError": True}
                except Exception as exc:  # keep the HTTP exchange well-formed on unexpected errors
                    return {"jsonrpc": "2.0", "id": rid, "error": {"code": -32603, "message": f"{type(exc).__name__}: {exc}"}}
            else:
                return {"jsonrpc": "2.0", "id": rid, "error": {"code": -32601, "message": f"method not found: {method}"}}
            if stateless or method == "server/discover":
                result["resultType"] = "complete"
            return {"jsonrpc": "2.0", "id": rid, "result": result}

    return Handler


def serve(host: str, port: int, db_path: str) -> ThreadingHTTPServer:
    """Start the gateway in background threads and return the server (caller owns shutdown)."""
    gateway = Gateway(db_path)
    server = ThreadingHTTPServer((host, port), make_handler(gateway))
    server.daemon_threads = True
    server.gateway = gateway  # type: ignore[attr-defined]

    def sweeper() -> None:
        while True:
            time.sleep(5)
            gateway.sweep()

    threading.Thread(target=sweeper, daemon=True).start()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
