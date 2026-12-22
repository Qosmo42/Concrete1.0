import asyncio
import json
import logging
import os
import platform
import re
import sqlite3
import stat
import time
from collections import deque
from contextlib import closing, suppress
from dataclasses import asdict, replace
from ipaddress import ip_address
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from uuid import uuid4

import aiohttp

from .backend import HttpWeChatBackend
from .bridge import Bridge, identity, nickname
from .config import Config
from .guard import GuardEvaluator, GuardRules
from .onebot_ws import ReverseWSClient
from .policy import AccessPolicy, decide_access
from .store import BridgeStore

log = logging.getLogger(__name__)


def _mask_secret(secret: str) -> str:
    if not secret:
        return ""
    if len(secret) <= 8:
        return "*" * len(secret)
    return f"{secret[:4]}***{secret[-4:]}"


def _atomic_write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def _validate_url(url: str, schemes: tuple[str, ...], field_name: str) -> str:
    value = str(url or "").strip()
    parsed = urlsplit(value)
    if (parsed.scheme not in schemes or not parsed.hostname or parsed.port == 0
            or parsed.username is not None or any(c.isspace() for c in value)):
        raise ValueError(f"{field_name} must use {schemes} with a valid host")
    if field_name == "api_base":
        try:
            local = parsed.hostname == "localhost" or ip_address(parsed.hostname).is_loopback
        except ValueError:
            local = False
        if not local or parsed.query or parsed.fragment or "\\" in value:
            raise ValueError("请填写本机 agent-wechat 地址，例如 http://127.0.0.1:6174/v1")
    return value


_HOME_PATH = re.compile(
    r"(?:[A-Za-z]:[\\/]+Users[\\/]+|/(?:home|Users)/)"
    r"[\w.@'-]+(?:(?: [\w.@'-]+)+(?=[\\/]))?|/root(?![\w.-])",
    re.IGNORECASE,
)
_WECHAT_ID = re.compile(
    r"(?<![A-Za-z0-9_-])(?:[A-Za-z0-9_-]{6,}@chatroom|wxid_[A-Za-z0-9_-]{6,})"
    r"(?![A-Za-z0-9_-])"
)


def _redact(data: Any, *secrets: str, diagnostics: bool = False) -> Any:
    keys = sorted(set(filter(None, secrets)), key=len, reverse=True)
    if not keys and not diagnostics:
        return data
    pattern = re.compile("|".join(map(re.escape, keys))) if keys else None
    local_home = None
    if diagnostics:
        with suppress(RuntimeError):
            home = Path.home()
            if home != home.parent:
                local_home = re.compile(re.escape(str(home)) + r"(?![\w.-])",
                                        re.IGNORECASE if os.name == "nt" else 0)

    def clean(value):
        if isinstance(value, str):
            if pattern:
                value = pattern.sub("***REDACTED***", value)
            if diagnostics:
                if local_home:
                    value = local_home.sub("<USER_HOME>", value)
                value = _HOME_PATH.sub("<USER_HOME>", value)
                value = _WECHAT_ID.sub("***REDACTED***", value)
            return value
        if isinstance(value, dict):
            return {clean(k): clean(v) for k, v in value.items()}
        if isinstance(value, (tuple, list)):
            return [clean(v) for v in value]
        return value

    return clean(data)


def _state_dict(cfg: Config, policy: AccessPolicy, guard_rules: GuardRules) -> dict:
    config = asdict(cfg)
    config.update(db_path=str(cfg.db_path), media_cache_dir=str(cfg.media_cache_dir))
    return {"config": config, "policy": policy.to_dict(), "guard_rules": guard_rules.to_dict()}


def _public_accounts(items: list[dict]) -> list[dict]:
    return [
        {
            "id": acc.get("id") or acc.get("accountId") or "",
            "alias": acc.get("alias") or "",
            "own_username": acc.get("ownUsername") or "",
            "connection": acc.get("connection") or "",
            "authenticated": bool(acc.get("authenticated")),
        }
        for acc in items
    ]


class BridgeRuntime:
    """Manages Bridge lifecycle, hot-reloaded AccessPolicy, traces, and Web UI state."""

    def __init__(self, config_path: Path, base_config: Config | None = None,
                 token_file: Path | None = None):
        self.config_path = Path(config_path)
        self.snapshots_dir = self.config_path.parent / "snapshots"
        self.snapshot_dir = self.snapshots_dir
        self._snapshot_seq = 0
        self.token_file = token_file
        self.cfg: Config = base_config or Config()
        self.policy: AccessPolicy = AccessPolicy(
            filehelper_sandbox=True,
            group_mode="whitelist",
            private_mode="whitelist",
            private_whitelist=frozenset({"filehelper"}),
        )
        self.guard_rules: GuardRules = GuardRules()
        self._guard_evaluator = GuardEvaluator()
        self._load_or_init()

        self.state: str = "stopped"  # stopped | starting | running | error
        self.last_error: str = ""
        self.started_at: float | None = None
        self.account_info: dict[str, Any] = {}
        self.agent_online: bool = False

        self._session: aiohttp.ClientSession | None = None
        self._store: BridgeStore | None = None
        self._ws_client: ReverseWSClient | None = None
        self._bridge: Bridge | None = None
        self._task: asyncio.Task | None = None
        self._lock = asyncio.Lock()

        self._trace_seq = 0
        self.traces: deque[dict[str, Any]] = deque(maxlen=300)
        self.stats: dict[str, int] = {
            "inbound": 0,
            "actions": 0,
            "degraded": 0,
            "blocked": 0,
            "errors": 0,
        }
        self._subscribers: set[asyncio.Queue] = set()
        self._chats_cache: dict[str, Any] = {"fetched_at": 0.0, "groups": [], "privates": []}

    def _load_or_init(self) -> None:
        if self.config_path.exists():
            raw = json.loads(self.config_path.read_text(encoding="utf-8"))
            self._apply_raw_dict(raw)
            return
        # Bootstrap from base_config + optional token_file on first run.
        token = self.cfg.token
        if not token and self.token_file and self.token_file.exists():
            token = self.token_file.read_text(encoding="utf-8").strip()
        self.cfg = replace(self.cfg, token=token)
        if self.cfg.allowed_thread_set:
            self.policy = AccessPolicy.from_legacy_allowed_threads(self.cfg.allowed_thread_set)
        self._save_state()

    def _save_state(self) -> None:
        _atomic_write_json(self.config_path, _state_dict(self.cfg, self.policy, self.guard_rules))

    def _apply_raw_dict(self, raw: dict) -> None:
        cfg_raw = raw.get("config") or {}
        token = cfg_raw.get("token", self.cfg.token)
        if not token and self.token_file and self.token_file.exists():
            token = self.token_file.read_text(encoding="utf-8").strip()
        self.cfg = self._parse_config({**cfg_raw, "token": token}, restore=True)
        self.policy = AccessPolicy.from_dict(raw.get("policy"))
        self.guard_rules = GuardRules.from_dict(raw.get("guard_rules"))

    def _snapshot_paths(self) -> list[Path]:
        entries = []
        for path in self.snapshots_dir.glob("snap_*.json"):
            if not re.fullmatch(r"snap_(?:[0-9]{19}|[0-9]+_[0-9]+)", path.stem):
                continue
            with suppress(OSError):
                info = path.lstat()
                if stat.S_ISREG(info.st_mode):
                    parts = tuple(map(int, path.stem.split("_")[1:]))
                    entries.append((info.st_mtime_ns, parts, path))
        return [path for _, _, path in sorted(entries, reverse=True)]

    def _snapshot(self, reason: str) -> None:
        self._save_snapshot(reason)

    def _save_snapshot(self, reason: str) -> str:
        now = time.time()
        while True:
            self._snapshot_seq += 1
            revision = f"snap_{int(now * 1000)}_{self._snapshot_seq}"
            path = self.snapshots_dir / f"{revision}.json"
            if not path.exists() and not path.is_symlink():
                break
        p = self.policy
        mode = "暂停" if p.paused else "沙盒" if p.filehelper_sandbox else "正常"
        summary = (f"{mode}，群白名单 {len(p.group_whitelist)}，"
                   f"私聊白名单 {len(p.private_whitelist)}，黑名单 {len(p.blacklist)}")
        _atomic_write_json(path, {
            "revision": revision, "created_at": int(now),
            "reason": _redact(reason, self.cfg.token, self.cfg.ws_token),
            "summary": _redact(summary, self.cfg.token, self.cfg.ws_token),
            "state": _state_dict(self.cfg, p, self.guard_rules),
        })
        for old in self._snapshot_paths()[12:]:
            old.unlink(missing_ok=True)
        return revision

    def list_snapshots(self) -> list[dict]:
        items = []
        for path in self._snapshot_paths():
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
                if raw["revision"] != path.stem or not isinstance(raw["created_at"], (int, float)):
                    continue
                if not all(isinstance(raw[k], str) for k in ("reason", "summary")):
                    continue
                cfg = raw.get("state", raw)["config"]
                reason, summary = _redact([raw["reason"], raw["summary"]],
                                          cfg.get("token"), cfg.get("ws_token"),
                                          self.cfg.token, self.cfg.ws_token)
                items.append({"revision": path.stem, "created_at": raw["created_at"],
                              "reason": reason, "summary": summary})
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                log.warning("无法读取配置快照 %s", path.name)
        return items

    def _commit(self, cfg: Config, policy: AccessPolicy, reason: str, kind: str, summary: str,
                *, guard_rules: GuardRules | None = None) -> None:
        self._save_snapshot(reason)
        previous_cfg, previous, previous_rules = self.cfg, self.policy, self.guard_rules
        self.cfg, self.policy = cfg, policy
        if guard_rules is not None:
            self.guard_rules = guard_rules
        try:
            self._save_state()
        except Exception:
            self.cfg, self.policy, self.guard_rules = previous_cfg, previous, previous_rules
            raise
        if cfg.account_id != previous_cfg.account_id or cfg.api_base != previous_cfg.api_base:
            self._chats_cache = {"fetched_at": 0.0, "groups": [], "privates": []}
        self.record_trace({"kind": kind, "summary": summary})
        if kind == "guard" or previous != policy:
            self._broadcast("guard_state_changed", policy.to_dict())
        self._broadcast("overview", self.overview())

    def export_config(self) -> dict:
        result = _state_dict(self.cfg, self.policy, self.guard_rules)
        result["config"].update(token="", ws_token="")
        return {"version": 1, "exported_at": int(time.time()), **result}

    async def rollback_config(self, revision: str, reload: bool = False) -> dict:
        try:
            result = await self.rollback_snapshot(revision, reload=reload)
        except FileNotFoundError as exc:
            raise ValueError("未找到该配置快照") from exc
        return result["overview"]

    async def rollback_snapshot(self, revision: str, *, reload: bool = False) -> dict:
        if not isinstance(revision, str) or not re.fullmatch(r"[a-zA-Z0-9_-]+", revision):
            raise ValueError("无效的快照版本号")
        path = next((p for p in self._snapshot_paths() if p.stem == revision), None)
        if not path:
            raise FileNotFoundError(f"未找到该配置快照: {revision}")
        # Read before backing up, since the selected revision may be evicted.
        raw = json.loads(path.read_text(encoding="utf-8"))
        state = raw.get("state", raw)  # Support older flat snapshots.
        cfg = self._parse_config(state["config"], restore=True)
        policy = self._parse_policy(state["policy"])
        rules = GuardRules.from_dict(state.get("guard_rules"))
        self._commit(cfg, policy, "回滚前自动备份", "rollback", f"已回滚至 {revision}", guard_rules=rules)
        if reload and self.state == "running":
            await self.reload()
        return {"ok": True, "revision": revision, "overview": self.overview()}

    async def import_config(self, payload: dict | None = None, *, reload: bool = False,
                            data: dict | None = None) -> dict:
        # Keep the old data= keyword and top-level overview fields.
        if payload is not None:
            data = payload
        if not isinstance(data, dict):
            raise ValueError("导入内容必须是 JSON 对象")
        if not ("config" in data or "policy" in data or "guard_rules" in data):
            raise ValueError("导入文件需包含 config、policy 或 guard_rules")
        cfg = self.cfg
        if "config" in data:
            config = data["config"]
            if not isinstance(config, dict):
                raise ValueError("config 必须是 JSON 对象")
            cfg = self._parse_config({**config, "clear_token": False, "clear_ws_token": False})
        policy = self._parse_policy(data["policy"]) if "policy" in data else self.policy
        rules = GuardRules.from_dict(data["guard_rules"]) if "guard_rules" in data else self.guard_rules
        self._commit(cfg, policy, "导入配置前备份", "import", "已导入配置", guard_rules=rules)
        if (reload or data.get("reload")) and self.state == "running":
            await self.reload()
        overview = self.overview()
        return {**overview, "ok": True, "overview": overview}

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=100)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        self._subscribers.discard(q)

    def _broadcast(self, msg_type: str, data: Any) -> None:
        frame = {"type": msg_type, "data": data}
        for q in list(self._subscribers):
            if q.full():
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                q.put_nowait(frame)
            except asyncio.QueueFull:
                pass

    def record_trace(self, entry: dict[str, Any]) -> None:
        self._trace_seq += 1
        item = {
            "id": self._trace_seq,
            "ts": int(time.time()),
            "direction": entry.get("direction", "system"),
            "kind": entry.get("kind", "info"),
            "action": entry.get("action", ""),
            "thread": entry.get("thread", ""),
            "status": entry.get("status", "ok"),
            "degraded": bool(entry.get("degraded", False)),
            "latency_ms": entry.get("latency_ms"),
            "summary": str(entry.get("summary") or "")[:240],
            "detail": entry.get("detail"),
        }
        self.traces.append(item)
        if item["direction"] == "inbound":
            self.stats["inbound"] += 1
        elif item["direction"] == "blocked":
            self.stats["blocked"] += 1
        elif item["direction"] == "action":
            self.stats["actions"] += 1
            if item["degraded"]:
                self.stats["degraded"] += 1
            if item["status"] == "failed":
                self.stats["errors"] += 1
        self._broadcast("trace", item)
        self._broadcast("stats", dict(self.stats))

    def public_config(self) -> dict[str, Any]:
        return {
            "self_id": self.cfg.self_id,
            "api_base": self.cfg.api_base,
            "has_token": bool(self.cfg.token),
            "token_masked": _mask_secret(self.cfg.token),
            "account_id": self.cfg.account_id,
            "ws_url": self.cfg.ws_url,
            "has_ws_token": bool(self.cfg.ws_token),
            "ws_token_masked": _mask_secret(self.cfg.ws_token),
            "db_path": str(self.cfg.db_path),
            "media_cache_dir": str(self.cfg.media_cache_dir),
            "heartbeat_interval": self.cfg.heartbeat_interval,
            "reconnect_initial": self.cfg.reconnect_initial,
            "reconnect_max": self.cfg.reconnect_max,
            "request_timeout": self.cfg.request_timeout,
            "retries": self.cfg.retries,
            "allow_filehelper_self": self.cfg.allow_filehelper_self,
        }

    def overview(self) -> dict[str, Any]:
        ws_connected = bool(self._ws_client and self._ws_client.ready.is_set() and not self._ws_client.closed)
        return {
            "state": self.state,
            "guard_mode": self._guard_mode(),
            "last_error": self.last_error,
            "started_at": self.started_at,
            "uptime_sec": int(time.time() - self.started_at) if self.started_at and self.state == "running" else 0,
            "agent_online": self.agent_online,
            "ws_connected": ws_connected,
            "account": {
                "id": self.account_info.get("id") or self.cfg.account_id,
                "alias": self.account_info.get("alias", ""),
                "own_username": self.account_info.get("ownUsername", ""),
                "connection": self.account_info.get("connection", "unknown"),
            },
            "policy": self.policy.to_dict(),
            "guard_rules": self.guard_rules.to_dict(),
            "stats": dict(self.stats),
            "config": self.public_config(),
        }

    def _guard_mode(self) -> str:
        if self.policy.paused:
            return "paused"
        return "sandbox_filehelper" if self.policy.filehelper_sandbox else "normal"

    @staticmethod
    def _parse_policy(data: dict) -> AccessPolicy:
        if not isinstance(data, dict):
            raise ValueError("policy 必须是 JSON 对象")
        for key in ("paused", "filehelper_sandbox"):
            if key in data and not isinstance(data[key], bool):
                raise ValueError(f"{key} 必须是布尔值")
        for key in ("group_whitelist", "private_whitelist", "blacklist"):
            if key in data and not isinstance(data[key], (list, str, set, frozenset, tuple)):
                raise ValueError(f"{key} 必须是名单")
        return AccessPolicy.from_dict(data)

    def update_policy(self, data: dict[str, Any]) -> dict[str, Any]:
        policy = self._parse_policy(data)
        # Older clients do not send paused when editing lists.
        if "paused" not in data:
            policy = replace(policy, paused=self.policy.paused)
        self._commit(self.cfg, policy, "修改访问策略前自动备份", "policy", "已热更新访问策略")
        return policy.to_dict()

    def update_guard_rules(self, data: dict) -> dict:
        rules = GuardRules.from_dict(data)
        self._commit(self.cfg, self.policy, "修改控流规则前自动备份", "guard_rules",
                     "已热更新控流规则", guard_rules=rules)
        return rules.to_dict()

    def set_guard_mode(self, mode: str) -> dict:
        if mode == "paused":
            policy = replace(self.policy, paused=True)
        elif mode in ("sandbox_filehelper", "normal"):
            policy = replace(self.policy, paused=False, filehelper_sandbox=mode == "sandbox_filehelper")
        else:
            raise ValueError(f"不支持的模式: {mode}")
        self._commit(self.cfg, policy, "切换转发模式前自动备份", "guard", f"已切换转发模式：{mode}")
        return policy.to_dict()

    def _parse_config(self, data: dict, *, restore: bool = False) -> Config:
        def secret(key: str) -> str:
            value = data.get(key, "")
            if value is None:
                value = ""
            if not isinstance(value, str):
                raise ValueError(f"{key} 必须是字符串")
            if restore:
                return value
            return "" if data.get(f"clear_{key}") else value.strip() or getattr(self.cfg, key)

        for key in ("db_path", "media_cache_dir"):
            if key in data and (not isinstance(data[key], (str, Path)) or not str(data[key]).strip()):
                raise ValueError(f"{key} 路径不能为空")
        if "allow_filehelper_self" in data and not isinstance(data["allow_filehelper_self"], bool):
            raise ValueError("allow_filehelper_self 必须是布尔值")
        return Config(
            self_id=int(data.get("self_id", self.cfg.self_id)),
            api_base=_validate_url(data.get("api_base", self.cfg.api_base), ("http", "https"), "api_base"),
            token=secret("token"),
            account_id=str(data.get("account_id", self.cfg.account_id)).strip(),
            ws_url=_validate_url(data.get("ws_url", self.cfg.ws_url), ("ws", "wss"), "ws_url"),
            ws_token=secret("ws_token"),
            db_path=Path(data.get("db_path", self.cfg.db_path)),
            media_cache_dir=Path(data.get("media_cache_dir", self.cfg.media_cache_dir)),
            heartbeat_interval=float(data.get("heartbeat_interval", self.cfg.heartbeat_interval)),
            reconnect_initial=float(data.get("reconnect_initial", self.cfg.reconnect_initial)),
            reconnect_max=float(data.get("reconnect_max", self.cfg.reconnect_max)),
            request_timeout=float(data.get("request_timeout", self.cfg.request_timeout)),
            retries=int(data.get("retries", self.cfg.retries)),
            allowed_threads=str(data.get("allowed_threads", "")),
            allow_filehelper_self=data.get("allow_filehelper_self", self.cfg.allow_filehelper_self),
        )

    def update_config(self, data: dict[str, Any]) -> dict[str, Any]:
        cfg = self._parse_config(data)
        self._commit(cfg, self.policy, "修改配置前自动备份", "config", "配置已保存")
        return self.public_config()

    async def start(self) -> dict[str, Any]:
        async with self._lock:
            if self._task and not self._task.done():
                return self.overview()
            self.state = "starting"
            self.last_error = ""
            self._broadcast("overview", self.overview())
            try:
                self._session = aiohttp.ClientSession()
                backend = HttpWeChatBackend(self.cfg, self._session)
                accounts = await backend.accounts()
                selected = None
                for acc in accounts:
                    key = acc.get("accountId") or acc.get("id")
                    if key and (not self.cfg.account_id or self.cfg.account_id == key):
                        backend.account_id = key
                        selected = acc
                        break
                if not selected:
                    raise RuntimeError("未找到匹配的 agent-wechat 账号")
                self.account_info = selected
                self.agent_online = True
                self._store = BridgeStore(self.cfg.db_path, backend.account_id, self.cfg.self_id)
                self._ws_client = ReverseWSClient(self.cfg, self._session)
                bridge = Bridge(
                    self.cfg, backend, self._store, self._ws_client, selected,
                    policy_getter=lambda: self.policy,
                    observer=self.record_trace,
                    guard_rules_getter=lambda: self.guard_rules,
                    guard_evaluator=self._guard_evaluator,
                )
                self._bridge = bridge
                self.started_at = time.time()
                self.state = "running"
                self._task = asyncio.create_task(self._run_bridge(bridge))
                self.record_trace({
                    "direction": "system",
                    "kind": "lifecycle",
                    "summary": f"桥接已启动 (account={backend.account_id}, ws={self.cfg.ws_url})",
                })
            except (Exception, asyncio.CancelledError) as exc:
                await self._shutdown_bridge()
                self.started_at = None
                self.agent_online = False
                if isinstance(exc, asyncio.CancelledError):
                    self.state = "stopped"
                    self._broadcast("overview", self.overview())
                    raise
                self.state = "error"
                self.last_error = f"{type(exc).__name__}: {exc}"
                self.record_trace({
                    "direction": "system",
                    "kind": "error",
                    "status": "failed",
                    "summary": f"启动失败: {self.last_error}",
                })
            self._broadcast("overview", self.overview())
            return self.overview()

    async def _run_bridge(self, bridge: Bridge) -> None:
        try:
            await bridge.run()
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            self.state = "error"
            self.last_error = f"{type(exc).__name__}: {exc}"
            self.record_trace({
                "direction": "system",
                "kind": "error",
                "status": "failed",
                "summary": f"桥接异常退出: {self.last_error}",
            })
        finally:
            if self.state == "running":
                self.state = "stopped"
            await self._cleanup_resources()
            self._broadcast("overview", self.overview())

    async def _cleanup_resources(self) -> None:
        ws, store, session = self._ws_client, self._store, self._session
        self._ws_client = self._store = self._session = self._bridge = None
        try:
            if ws is not None:
                with suppress(Exception):
                    await ws.close()
        finally:
            if store is not None:
                with suppress(Exception):
                    store.close()
            if session is not None:
                with suppress(Exception):
                    await session.close()

    async def _shutdown_bridge(self) -> None:
        task = self._task
        self._task = None
        if task and not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        await self._cleanup_resources()

    async def stop(self) -> dict[str, Any]:
        async with self._lock:
            await self._shutdown_bridge()
            self.state = "stopped"
            self.started_at = None
            self.record_trace({"direction": "system", "kind": "lifecycle", "summary": "桥接已停止"})
            self._broadcast("overview", self.overview())
            return self.overview()

    async def reload(self) -> dict[str, Any]:
        await self.stop()
        return await self.start()

    async def test_connection(self, api_base: str = "", token: str = "") -> dict:
        start = time.monotonic()
        try:
            if not isinstance(api_base, str) or not isinstance(token, str):
                raise ValueError("请填写正确的服务地址和令牌")
            url = _validate_url(api_base.strip() or self.cfg.api_base, ("http", "https"), "api_base")
            cfg = replace(self.cfg, api_base=url, token=token.strip() or self.cfg.token, retries=0)
            async with aiohttp.ClientSession() as session:
                rows = await HttpWeChatBackend(cfg, session).accounts()
            accounts = _public_accounts(rows)
            ok = True
            message = f"连接成功，已检测到 {len(accounts)} 个微信账号"
            hint = ""
        except Exception as exc:
            ok = False
            accounts = []
            message = f"连接失败（{type(exc).__name__}）"
            hint = "请检查 agent-wechat 是否已启动、端口是否正确、以及 Token 是否有 read 权限"
        return {
            "ok": ok, "latency_ms": round((time.monotonic() - start) * 1000),
            "accounts": accounts, "message": message, "fix_hint": hint,
        }

    async def test_filehelper(self) -> dict:
        if self.state != "running" or not self._bridge:
            raise ValueError("桥接尚未运行，请在概览页启动桥接后再测试。")
        return await self.send_filehelper_probe(f"【WeChat-OneBot】文件传输助手连接测试，无需回复。({uuid4().hex[:8]})")

    async def send_filehelper_probe(self, custom_text: str = "") -> dict:
        bridge = self._bridge
        if self.state != "running" or not bridge:
            raise RuntimeError("桥接尚未启动，请先点击顶部「启动桥接」后再发送测试消息")
        text = custom_text.strip() or (
            f"[WeChat-OneBot 连通性测试] 看到这条消息说明桥接已打通 ({time.strftime('%H:%M:%S')})"
        )
        start = time.monotonic()
        # The SSE echo can arrive before the HTTP acknowledgement.
        recent = getattr(bridge, "_recent_sent", None)
        entry = (start, "filehelper", "text", text.strip())
        if recent is not None:
            if hasattr(bridge, "_prune_recent_sent"):
                bridge._prune_recent_sent(start)
            recent.append(entry)
        backend = bridge.backend
        try:
            if hasattr(backend, "send_text"):
                response = await backend.send_text("filehelper", text, idempotency_key=f"probe-{int(time.time()*1000)}")
            else:
                # HttpWeChatBackend.send sets Idempotency-Key once for all retries.
                response = await backend.send({"kind": "text", "threadId": "filehelper", "text": text})
        except (Exception, asyncio.CancelledError):
            if recent is not None:
                with suppress(ValueError):
                    recent.remove(entry)
            raise
        msg = response.get("message") or response
        latency = round((time.monotonic() - start) * 1000)
        detail = "测试消息已发送，请在微信文件传输助手中查看。"
        self.record_trace({"direction": "system", "kind": "probe", "thread": "filehelper",
                           "latency_ms": latency, "summary": detail})
        return {
            "ok": True, "target": "filehelper", "latency_ms": latency, "detail": detail,
            "message_id": msg.get("messageId") or msg.get("localMessageId") or msg.get("message_id") or msg.get("id"),
            "server_id": msg.get("serverId") or msg.get("serverMessageId") or msg.get("server_id"),
        }

    async def fetch_accounts(self) -> list[dict[str, Any]]:
        async with aiohttp.ClientSession() as session:
            backend = HttpWeChatBackend(self.cfg, session)
            items = await backend.accounts()
            self.agent_online = True
            return _public_accounts(items)

    async def fetch_chats(self, *, refresh: bool = False, query: str = "") -> dict[str, Any]:
        now = time.time()
        if refresh or not self._chats_cache["fetched_at"] or now - self._chats_cache["fetched_at"] > 300:
            cfg = self.cfg
            async with aiohttp.ClientSession() as session:
                backend = HttpWeChatBackend(cfg, session)
                accounts = await backend.accounts()
                self.agent_online = True
                acc_id = cfg.account_id
                if not acc_id and accounts:
                    acc_id = accounts[0].get("id") or accounts[0].get("accountId") or ""
                if not acc_id:
                    raise RuntimeError("未找到可用的 agent-wechat 账号")
                backend.account_id = acc_id
                raw_groups, raw_contacts = await asyncio.gather(
                    backend.groups(), backend.contacts()
                )
                groups = []
                for g in raw_groups:
                    gid = g.get("roomId") or g.get("id") or g.get("groupId") or ""
                    if not gid:
                        continue
                    groups.append({
                        "id": gid,
                        "name": g.get("displayName") or g.get("groupName") or gid,
                        "remark": g.get("remark") or "",
                    })
                privates = [{
                    "id": "filehelper",
                    "name": "文件传输助手",
                    "remark": "安全测试首选",
                    "special": True,
                }]
                seen = {"filehelper"}
                for c in raw_contacts:
                    cid = identity(c) or ""
                    if not cid or cid in seen or cid.endswith("@chatroom"):
                        continue
                    seen.add(cid)
                    privates.append({
                        "id": cid,
                        "name": nickname(c) or cid,
                        "remark": c.get("remark") or "",
                        "special": False,
                    })
            if cfg.account_id != self.cfg.account_id or cfg.api_base != self.cfg.api_base:
                raise RuntimeError("账号或接口地址已切换，请重新获取联系人")
            self._chats_cache = {"fetched_at": now, "groups": groups, "privates": privates}

        q = query.strip().lower()

        def annotate(items: list[dict], kind: str) -> list[dict]:
            out = []
            for it in items:
                if q and q not in it["name"].lower() and q not in it["remark"].lower() and q not in it["id"].lower():
                    continue
                allowed, reason = decide_access(self.policy, it["id"])
                wl = self.policy.group_whitelist if kind == "group" else self.policy.private_whitelist
                out.append({
                    **it,
                    "whitelisted": it["id"] in wl,
                    "blacklisted": it["id"] in self.policy.blacklist,
                    "effective_allowed": allowed,
                    "reason": reason,
                })
            return out

        return {
            "fetched_at": self._chats_cache["fetched_at"],
            "groups": annotate(self._chats_cache["groups"], "group"),
            "privates": annotate(self._chats_cache["privates"], "private"),
            "total_groups": len(self._chats_cache["groups"]),
            "total_privates": len(self._chats_cache["privates"]),
        }

    def _cache_files(self):
        directory = self.cfg.media_cache_dir
        if not directory.is_dir():
            return
        root = directory.resolve()
        if (root == root.parent or Path.cwd().resolve().is_relative_to(root)
                or self.config_path.resolve().is_relative_to(root)
                or root.is_relative_to(self.snapshot_dir.resolve())
                or self.cfg.db_path.resolve().is_relative_to(root)
                or (self.token_file and self.token_file.resolve().is_relative_to(root))):
            raise ValueError("缓存目录与程序或数据目录重叠，请先设置独立的媒体缓存目录。")

        def safe(path: Path) -> bool:
            try:
                info = path.lstat()
                return (not stat.S_ISLNK(info.st_mode)
                        and not getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
                        and path.resolve(strict=True).is_relative_to(root))
            except (OSError, RuntimeError):
                return False

        if not safe(directory):
            return
        for folder, dirs, files in os.walk(root):
            parent = Path(folder)
            dirs[:] = [name for name in dirs if safe(parent / name)]
            for name in files:
                path = parent / name
                if safe(path) and path.is_file():
                    yield path

    def storage_stats(self) -> dict:
        media_files = media_bytes = db_bytes = 0
        with suppress(OSError, RuntimeError, ValueError):
            for path in self._cache_files():
                with suppress(OSError):
                    media_bytes += path.stat().st_size
                    media_files += 1
        counts = {"entity_map": 0, "msg_map": 0}
        db = self.cfg.db_path
        with suppress(OSError, RuntimeError, sqlite3.Error):
            if db.is_file():
                db_bytes = db.stat().st_size
                with closing(sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True, timeout=1)) as conn:
                    for table in counts:
                        with suppress(sqlite3.Error):
                            counts[table] = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        return {
            "media_files": media_files, "media_bytes": media_bytes, "db_bytes": db_bytes,
            "media_cache_files": media_files, "media_cache_bytes": media_bytes, "db_size_bytes": db_bytes,
            "entity_map_rows": counts["entity_map"], "msg_map_rows": counts["msg_map"],
            "entity_count": counts["entity_map"], "msg_count": counts["msg_map"],
            "snapshot_count": len(self._snapshot_paths()),
        }

    def clear_cache(self) -> dict:
        return self.clear_media_cache()

    def clear_media_cache(self) -> dict:
        deleted = freed = 0
        for path in self._cache_files():
            with suppress(FileNotFoundError):
                size = path.stat().st_size
                path.unlink()
                deleted += 1
                freed += size
        self.record_trace({"kind": "storage", "summary": f"已清理 {deleted} 个缓存文件，释放 {freed} 字节"})
        return {"ok": True, "deleted_files": deleted, "freed_bytes": freed}

    def export_diagnostics(self) -> dict:
        data = {
            "exported_at": int(time.time()), "platform": platform.platform(),
            "python_version": platform.python_version(), "overview": self.overview(),
            "storage": self.storage_stats(), "recent_traces": list(self.traces)[-300:],
        }
        return _redact(data, self.cfg.token, self.cfg.ws_token, diagnostics=True)

    async def run_selftest(self) -> dict[str, Any]:
        checks: list[dict[str, Any]] = []

        # 1. agent-wechat connectivity
        try:
            accounts = await self.fetch_accounts()
            ok = len(accounts) > 0
            checks.append({
                "name": "agent-wechat HTTP API 连通性",
                "ok": ok,
                "detail": f"发现 {len(accounts)} 个账号 ({accounts[0]['id']})" if ok else "账号列表为空",
                "reason": "已读到微信账号。" if ok else "能连上微信服务，但还没有可用账号。",
                "fix_hint": "无需处理。" if ok else "请在 agent-wechat 中登录微信，再运行自检。",
                "action_page": "config",
            })
        except Exception as exc:
            checks.append({
                "name": "agent-wechat HTTP API 连通性",
                "ok": False,
                "detail": f"{type(exc).__name__}: {exc}",
                "reason": "桥接没能从 agent-wechat 读取微信账号。",
                "fix_hint": "请启动 agent-wechat，核对配置页的地址和端口，并确认 Token 有 read 权限。",
                "action_page": "config",
            })

        # 2. AstrBot reverse WS connection
        ws_ok = bool(self._ws_client and self._ws_client.ready.is_set() and not self._ws_client.closed)
        checks.append({
            "name": "AstrBot 反向 WebSocket 连接",
            "ok": ws_ok,
            "detail": f"已连接 {self.cfg.ws_url}" if ws_ok else f"未连接（当前桥接状态: {self.state}）",
            "reason": "桥接已连上 AstrBot。" if ws_ok else "桥接还没连上 AstrBot，暂时无法转发消息。",
            "fix_hint": ("无需处理。" if ws_ok else "请先在概览页点击「启动桥接」。" if self.state != "running"
                         else "请在 AstrBot 启用 OneBot v11，核对两端的 WebSocket 地址和令牌。"),
            "action_page": "config" if self.state == "running" else "overview",
        })

        # 3. OneBot identity & version contract
        if self._bridge:
            ver = await self._bridge.handle_action("get_version_info")
            ver_ok = (ver.get("status") == "ok"
                      and (ver.get("data") or {}).get("app_name") == "NapCat.OneBot"
                      and (ver.get("data") or {}).get("protocol_version") == "v11")
            checks.append({
                "name": "NapCat / OneBot v11 伪装契约",
                "ok": ver_ok,
                "detail": json.dumps(ver.get("data"), ensure_ascii=False),
                "reason": "桥接返回了正确的版本信息。" if ver_ok else "版本信息不匹配，AstrBot 可能无法识别桥接。",
                "fix_hint": "无需处理。" if ver_ok else "请重启桥接再自检。若仍失败，请导出诊断包排查版本问题。",
                "action_page": "overview",
            })

            # 4. Plugin fallback safety (no real WeChat traffic)
            fb = await self._bridge.handle_action("set_msg_emoji_like", {"message_id": 1, "emoji_id": "66"})
            hist_remain = await self._bridge.handle_action("get_group_at_all_remain", {"group_id": 2000000001})
            fb_ok = (fb.get("status") == "ok" and hist_remain.get("status") == "ok"
                     and "can_at_all" in (hist_remain.get("data") or {}))
            checks.append({
                "name": "OneBot 插件兜底与合规返回结构",
                "ok": fb_ok,
                "detail": "set_msg_emoji_like / get_group_at_all_remain 均无异常返回",
                "reason": "插件可以正常读取测试结果。" if fb_ok else "部分插件可能读不懂桥接的回复。",
                "fix_hint": "无需处理。" if fb_ok else "请重启桥接再自检。若仍失败，请导出诊断包查看接口返回。",
                "action_page": "overview",
            })
        else:
            checks.append({
                "name": "NapCat / OneBot v11 运行态接口",
                "ok": False,
                "detail": "桥接未启动，请先点击启动桥接后再自检",
                "reason": "桥接还没运行，暂时无法测试插件接口。",
                "fix_hint": "在概览页点击「启动桥接」，等状态变为运行中后再自检。",
                "action_page": "overview",
            })

        # 5. Access policy isolation check
        fh_ok, fh_reason = decide_access(self.policy, "filehelper")
        stranger_ok, stranger_reason = decide_access(self.policy, "wxid_unlisted_probe_test")
        checks.append({
            "name": "黑白名单访问策略校验",
            "ok": True,
            "detail": (
                f"filehelper={'放行' if fh_ok else '拦截'}({fh_reason}) | "
                f"陌生人={'放行' if stranger_ok else '拦截'}({stranger_reason})"
            ),
            "reason": ("已暂停所有消息转发。" if self.policy.paused else
                       f"文件传输助手的消息会被{'放行' if fh_ok else '拦截'}，"
                       f"测试陌生人的消息会被{'放行' if stranger_ok else '拦截'}。"),
            "fix_hint": ("如需恢复转发，请在策略页切换到沙盒或正常模式。" if self.policy.paused else
                         "如果结果与预期不符，请在策略页检查沙盒开关、黑名单和私聊白名单。"),
            "action_page": "policy",
        })

        passed = sum(1 for c in checks if c["ok"])
        return {"passed": passed, "total": len(checks), "all_ok": passed == len(checks), "checks": checks}

    async def detailed_health(self) -> dict:
        result = await self.run_selftest()
        agent, ws = result["checks"][:2]
        running = self.state == "running"
        return {
            **result,
            "onboarding": {
                "agent_ready": agent["ok"],
                "ws_ready": ws["ok"],
                "bridge_running": running,
                "policy_mode": self._guard_mode(),
                "all_ready": running and result["all_ok"],
            },
        }
