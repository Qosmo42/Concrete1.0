"""Harness adapters: build the headless command, normalize output, discover models.

Each adapter is three plain functions. Commands run with every approval
bypassed: TaskBridge executes what it is sent (permissions are out of scope).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import tomllib
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

DISCOVERY_TIMEOUT = 120
OPENCODE_EMPTY_RETRIES, OPENCODE_EMPTY_DELAY = 5, 3.0


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _lines(text: str) -> list[dict[str, Any]]:
    events = []
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("{"):
            try:
                value = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(value, dict):
                events.append(value)
    return events


def _cap(kind: str, name: str, enabled: bool, detail: str = "") -> dict[str, Any]:
    return {"kind": kind, "name": name, "enabled": bool(enabled), **({"detail": detail} if detail else {})}


def _skills(settings: dict[str, Any], default_dirs: list[str]) -> list[dict[str, Any]]:
    """Skill = a directory holding SKILL.md, up to three levels down (synced/<id>/<skill>)."""
    names = set()
    for root in settings.get("skills_dirs", default_dirs):
        root_path = Path(root).expanduser()
        for pattern in ("*/SKILL.md", "*/*/SKILL.md", "*/*/*/SKILL.md"):
            names.update(path.parent.name for path in root_path.glob(pattern))
    return [_cap("skill", name, True) for name in sorted(names)]


# --- Codex -----------------------------------------------------------------

def codex_command(task: dict[str, Any], run_dir: Path) -> list[str]:
    command = ["codex", "exec"]
    if task.get("session_id"):
        command.append("resume")
    command += [
        "--json", "--skip-git-repo-check", "--dangerously-bypass-approvals-and-sandbox",
        "--output-last-message", str(run_dir / "last-message.txt"),
    ]
    if task.get("model"):
        command += ["--model", task["model"]]
    if task.get("effort"):
        command += ["-c", f"model_reasoning_effort={task['effort']}"]
    if task.get("session_id"):
        command.append(task["session_id"])
    command.append(task["prompt"])
    return command


def codex_parse(stdout: str, stderr: str, run_dir: Path) -> dict[str, Any]:
    parsed: dict[str, Any] = {"output": "", "session_id": "", "usage": None, "error": ""}
    for event in _lines(stdout):
        kind = event.get("type")
        if kind == "thread.started":
            parsed["session_id"] = event.get("thread_id", "")
        elif kind == "item.completed" and (event.get("item") or {}).get("type") == "agent_message":
            parsed["output"] = event["item"].get("text", "")
        elif kind == "turn.completed":
            parsed["usage"] = event.get("usage")
        elif kind in {"turn.failed", "error"}:
            # item-level "error" items are config warnings; only turn/stream errors fail the task
            parsed["error"] = json.dumps(event.get("error") or event.get("message") or event)[:500]
    last = run_dir / "last-message.txt"
    if last.exists() and last.read_text(errors="replace").strip():
        parsed["output"] = last.read_text(errors="replace").strip()
    return parsed


def codex_discover(settings: dict[str, Any]) -> dict[str, Any]:
    raw = subprocess.run(["codex", "debug", "models"], capture_output=True, text=True,
                         timeout=DISCOVERY_TIMEOUT, check=True).stdout
    models = []
    for model in json.loads(raw).get("models", []):
        if model.get("visibility") != "list":
            continue
        models.append({
            "id": model["slug"],
            "efforts": [level["effort"] for level in model.get("supported_reasoning_levels", [])],
            "default_effort": model.get("default_reasoning_level"),
        })
    config_path = Path(settings.get("codex_config", "~/.codex/config.toml")).expanduser()
    config = tomllib.loads(config_path.read_text()) if config_path.exists() else {}
    return {"models": models, "default_model": config.get("model"),
            "default_effort": config.get("model_reasoning_effort"), "source": "command: codex debug models"}


def codex_capabilities(settings: dict[str, Any]) -> list[dict[str, Any]]:
    raw = subprocess.run(["codex", "mcp", "list", "--json"], capture_output=True, text=True,
                         timeout=DISCOVERY_TIMEOUT, check=True).stdout
    caps = [_cap("mcp", s["name"], s.get("enabled", True), (s.get("transport") or {}).get("type", "")) for s in json.loads(raw)]
    # `codex plugin list` queries remote marketplaces and can hang: installed plugins are in config.toml
    config_path = Path(settings.get("codex_config", "~/.codex/config.toml")).expanduser()
    config = tomllib.loads(config_path.read_text()) if config_path.exists() else {}
    caps += [_cap("plugin", name, (value or {}).get("enabled", True)) for name, value in (config.get("plugins") or {}).items()]
    return caps + _skills(settings, ["~/.codex/skills", "~/.agents/skills"])


# --- Claude Code -----------------------------------------------------------

CLAUDE_MODELS = ["fable", "opus", "sonnet", "haiku"]
CLAUDE_EFFORTS = ["low", "medium", "high", "xhigh", "max"]


def claude_command(task: dict[str, Any], run_dir: Path) -> list[str]:
    command = ["claude", "-p", "--output-format", "json", "--permission-mode", "bypassPermissions"]
    if task.get("model"):
        command += ["--model", task["model"]]
    if task.get("effort"):
        command += ["--effort", task["effort"]]
    if task.get("session_id"):
        command += ["--resume", task["session_id"]]
    command.append(task["prompt"])
    return command


def claude_parse(stdout: str, stderr: str, run_dir: Path) -> dict[str, Any]:
    parsed: dict[str, Any] = {"output": "", "session_id": "", "usage": None, "error": ""}
    events = _lines(stdout)
    result = next((e for e in reversed(events) if e.get("type") == "result"), None)
    if result is None:
        parsed["error"] = "Claude Code produced no result object"
        return parsed
    parsed["output"] = result.get("result") or ""
    parsed["session_id"] = result.get("session_id", "")
    parsed["usage"] = {**(result.get("usage") or {}), "total_cost_usd": result.get("total_cost_usd")}
    # Claude Code skips a denied tool call and still ends with success
    parsed["denied"] = [{"tool": d.get("tool_name", ""), "input": json.dumps(d.get("tool_input"), ensure_ascii=False)[:500]}
                        for d in result.get("permission_denials") or []]
    if result.get("is_error"):
        parsed["error"] = str(result.get("result") or result.get("subtype") or "Claude Code reported an error")[:500]
    return parsed


def claude_discover(settings: dict[str, Any]) -> dict[str, Any]:
    # shortcut: Claude Code has no model-list command; the catalog is the node config (aliases), upgrade if one ships
    efforts = settings.get("efforts", CLAUDE_EFFORTS)
    models = [{"id": m, "efforts": efforts, "default_effort": None} for m in settings.get("models", CLAUDE_MODELS)]
    return {"models": models, "default_model": settings.get("default_model"),
            "default_effort": settings.get("default_effort"), "source": "config"}


def claude_capabilities(settings: dict[str, Any]) -> list[dict[str, Any]]:
    # `claude mcp list` has no JSON mode: lines are "<name>: <url or command> - <status>"
    raw = subprocess.run(["claude", "mcp", "list"], capture_output=True, text=True, timeout=DISCOVERY_TIMEOUT, check=True).stdout
    caps = []
    for line in raw.splitlines():
        name, sep, rest = line.partition(": ")
        if sep and " - " in rest:
            status = rest.rsplit(" - ", 1)[1].strip()
            caps.append(_cap("mcp", name.strip(), "Connected" in status, status))
    plugins = json.loads(subprocess.run(["claude", "plugin", "list", "--json"], capture_output=True, text=True,
                                        timeout=DISCOVERY_TIMEOUT, check=True).stdout)
    caps += [_cap("plugin", p["id"], p.get("enabled", True)) for p in plugins if not p["id"].endswith("@builtin")]
    return caps + _skills(settings, ["~/.claude/skills"])


# --- OpenCode --------------------------------------------------------------

def opencode_command(task: dict[str, Any], run_dir: Path) -> list[str]:
    command = ["opencode", "run", "--standalone", "--format", "json", "--auto"]
    model = task.get("model") or ""
    if task.get("effort"):
        model = model or task.get("default_model") or ""
        if not model:
            raise ValueError("OpenCode selects effort as a model variant: pass model together with effort")
        model = f"{model}#{task['effort']}"
    if model:
        command += ["--model", model]
    if task.get("session_id"):
        command += ["--session", task["session_id"]]
    command.append(task["prompt"])
    return command


def opencode_parse(stdout: str, stderr: str, run_dir: Path) -> dict[str, Any]:
    parsed: dict[str, Any] = {"output": "", "session_id": "", "usage": None, "error": ""}
    texts: dict[str, list[str]] = {}
    last_message = ""
    tokens = {"input": 0, "output": 0, "reasoning": 0}
    cost = 0.0
    for event in _lines(stdout) + _lines(stderr):
        parsed["session_id"] = parsed["session_id"] or event.get("sessionID", "")
        part = event.get("part") or {}
        kind = event.get("type")
        if kind == "text" and part.get("text", "").strip():
            last_message = part.get("messageID", "")
            texts.setdefault(last_message, []).append(part["text"].strip())
        elif kind == "step_finish":
            for key in tokens:
                tokens[key] += int((part.get("tokens") or {}).get(key) or 0)
            cost += float(part.get("cost") or 0)
        elif kind in {"error", "session.error"}:
            error = event.get("error") or event.get("message") or event
            parsed["error"] = (json.dumps(error) if not isinstance(error, str) else error)[:500]
    parsed["output"] = "\n\n".join(texts.get(last_message, []))
    parsed["usage"] = {**tokens, "cost": cost}
    return parsed


def _opencode_api(operation: str, settings: dict[str, Any]) -> Any:
    # The background service knows the providers; `--standalone` returns an empty list, so it is not a fallback.
    completed = subprocess.run(["opencode", "api", operation], capture_output=True, text=True, timeout=DISCOVERY_TIMEOUT,
                               cwd=os.path.expanduser(settings.get("cwd") or "~"))
    if completed.returncode != 0:
        raise RuntimeError(f"opencode api {operation} failed: {completed.stderr.strip()[:300]}")
    return json.loads(completed.stdout)["data"]


def opencode_discover(settings: dict[str, Any]) -> dict[str, Any]:
    # A freshly booted service location answers [] until its providers load (~4 s), so retry a cold start briefly.
    for attempt in range(OPENCODE_EMPTY_RETRIES + 1):
        listed = _opencode_api("model.list", settings)
        if listed or attempt == OPENCODE_EMPTY_RETRIES:
            break
        time.sleep(OPENCODE_EMPTY_DELAY)
    models = []
    for model in listed:
        if model.get("enabled") is False:
            continue
        models.append({"id": f"{model['providerID']}/{model['id']}",
                       "efforts": [variant["id"] for variant in model.get("variants") or []],
                       "default_effort": (model.get("experimental") or {}).get("defaultVariant")})
    try:
        default = _opencode_api("model.default", settings)
        default_model = f"{default['providerID']}/{default['id']}" if default else None
    except (RuntimeError, KeyError, TypeError, ValueError):
        default_model = None
    return {"models": models, "default_model": default_model, "default_effort": None,
            "source": "opencode api model.list (variants)"}


def opencode_capabilities(settings: dict[str, Any]) -> list[dict[str, Any]]:
    caps = [_cap("mcp", m["name"], (m.get("status") or {}).get("status") == "connected", (m.get("status") or {}).get("status", ""))
            for m in _opencode_api("mcp.list", settings)]
    caps += [_cap("plugin", p["id"], (p.get("state") or {}).get("status") == "active", (p.get("source") or {}).get("target", ""))
             for p in _opencode_api("plugin.list", settings) if (p.get("source") or {}).get("type") != "builtin"]
    return caps + [_cap("skill", k["id"], True) for k in _opencode_api("skill.list", settings)]


def opencode_fallback(settings: dict[str, Any]) -> dict[str, Any]:
    """Model names without efforts, used only when no earlier catalog exists."""
    raw = subprocess.run(["opencode", "models"], capture_output=True, text=True,
                         timeout=DISCOVERY_TIMEOUT, check=True).stdout
    models = [{"id": line.strip(), "efforts": [], "default_effort": None}
              for line in raw.splitlines() if "/" in line and " " not in line.strip()]
    return {"models": models, "default_model": None, "default_effort": None, "source": "command: opencode models (no efforts)"}


# --- DeepSeek Harness (dsh) ---------------------------------------------------
# Model ids are "<provider>:<model>" (the provider's own model id may contain "/"); headless has no
# --model flag, so the model is set with a per-task --patch overlay of agent-default-model.

def dsh_command(task: dict[str, Any], run_dir: Path) -> list[str]:
    settings = task.get("settings") or {}
    command = ["dsh", "--profile", settings.get("profile", "headless")]
    model = task.get("model") or ""
    if model:
        provider, _, model_id = model.partition(":")
        patch = run_dir / "model.patch.yml"
        patch.write_text(json.dumps([{"id": "agent-default-model", "config": {"provider": provider, "model": model_id}}]) + "\n")
        command += ["--patch", str(patch)]
    command += ["--json", "--permission-mode", "danger-full-access", "--approval-policy", "never"]
    if task.get("session_id"):
        command += ["--session-id", task["session_id"]]
    command.append(task["prompt"])
    return command


def dsh_parse(stdout: str, stderr: str, run_dir: Path) -> dict[str, Any]:
    parsed: dict[str, Any] = {"output": "", "session_id": "", "usage": None, "error": ""}
    tokens = {"inputTokens": 0, "outputTokens": 0, "totalTokens": 0}
    for event in _lines(stdout):
        parsed["session_id"] = parsed["session_id"] or event.get("sessionId", "")
        if event.get("type") == "status" and isinstance(event.get("usage"), dict):
            for key in tokens:
                tokens[key] += int(event["usage"].get(key) or 0)
        elif event.get("type") == "final":
            parsed["output"] = event.get("text") or ""
            reason = event.get("reason") or {}
            if isinstance(reason, dict) and reason.get("kind") == "error":
                parsed["error"] = str((reason.get("error") or {}).get("message") or reason)[:500]
    parsed["usage"] = tokens
    if not parsed["output"] and not parsed["error"]:
        parsed["error"] = next((l for l in stderr.splitlines() if l.startswith("dsh:")), "")[:500]
    return parsed


def dsh_discover(settings: dict[str, Any]) -> dict[str, Any]:
    """Providers/models from the composed profile (YAML read by indentation: no YAML parser in stdlib)."""
    raw = subprocess.run(["dsh", "--profile", settings.get("profile", "headless"), "--dump-config"], capture_output=True,
                         text=True, timeout=DISCOVERY_TIMEOUT, check=True).stdout
    models, default, block, provider = [], {}, "", ""
    for line in raw.splitlines():
        if line.startswith("- id: "):
            block = line[6:].strip()
        elif block == "llm-pi-ai" and len(line) - len(line.lstrip()) == 6 and line.strip().endswith(":"):
            provider = line.strip()[:-1]
        elif block == "llm-pi-ai" and line.strip().startswith("- id: ") and provider:
            models.append(f"{provider}:{line.strip()[6:].strip(chr(39) + chr(34))}")
        elif block == "agent-default-model" and line.strip().split(":")[0] in ("provider", "model"):
            key, _, value = line.strip().partition(":")
            default[key] = value.strip().strip("'\"")
    # deepseek-official lists its models from the API at run time: name them in the node config
    models += [m for m in settings.get("models", ["deepseek-official:deepseek-flash", "deepseek-official:deepseek-v4-pro"])
               if m not in models]
    return {"models": [{"id": m, "efforts": [], "default_effort": None} for m in models],
            "default_model": f"{default['provider']}:{default['model']}" if len(default) == 2 else None,
            "default_effort": None, "source": "dsh --dump-config"}


def dsh_capabilities(settings: dict[str, Any]) -> list[dict[str, Any]]:
    raw = subprocess.run(["dsh", "--profile", settings.get("profile", "headless"), "--dump-config"], capture_output=True,
                         text=True, timeout=DISCOVERY_TIMEOUT, check=True).stdout
    caps, block = [], ""
    for line in raw.splitlines():
        if line.startswith("- id: "):
            block = line[6:].strip()
        elif "serverName:" in line and block:
            caps.append(_cap("mcp", line.split("serverName:", 1)[1].strip().strip("'\""), True))
    return caps


# --- Antigravity CLI (agy) -----------------------------------------------------

def agy_command(task: dict[str, Any], run_dir: Path) -> list[str]:
    command = ["agy", "--output-format", "json", "--dangerously-skip-permissions"]
    if task.get("model"):
        command += ["--model", task["model"]]
    if task.get("effort"):
        command += ["--effort", task["effort"]]
    if task.get("session_id"):
        command += ["--conversation", task["session_id"]]
    return command + [f"--print={task['prompt']}"]  # --print takes the next argv word as its prompt


def agy_parse(stdout: str, stderr: str, run_dir: Path) -> dict[str, Any]:
    events = _lines(stdout)
    if not events:
        return {"output": "", "session_id": "", "usage": None, "error": (stderr.strip().splitlines() or ["no JSON output"])[-1][:500]}
    final = events[-1]
    return {"output": (final.get("response") or "").strip(), "session_id": final.get("conversation_id", ""),
            "usage": final.get("usage"),
            "error": "" if final.get("status") == "SUCCESS" else str(final.get("error") or final.get("status"))[:500]}


AGY_EFFORTS = ["none", "low", "medium", "high", "xhigh", "max"]


def agy_discover(settings: dict[str, Any]) -> dict[str, Any]:
    raw = subprocess.run(["agy", "models"], capture_output=True, text=True, timeout=DISCOVERY_TIMEOUT, check=True).stdout
    ids = [line.split("\t")[0].strip() for line in raw.splitlines() if "\t" in line]
    return {"models": [{"id": i, "efforts": AGY_EFFORTS, "default_effort": None} for i in ids],
            "default_model": settings.get("default_model"), "default_effort": None, "source": "command: agy models"}


def agy_capabilities(settings: dict[str, Any]) -> list[dict[str, Any]]:
    raw = subprocess.run(["agy", "mcp", "list"], capture_output=True, text=True, timeout=DISCOVERY_TIMEOUT, check=True).stdout
    caps = [_cap("mcp", cols[0], cols[2] == "enabled", cols[1]) for line in raw.splitlines()[1:]
            if len(cols := line.split()) >= 3]
    raw = subprocess.run(["agy", "plugin", "list"], capture_output=True, text=True, timeout=DISCOVERY_TIMEOUT, check=True).stdout
    for line in raw.splitlines():
        if line.startswith("- ") and "(" in line:
            name, _, state = line[2:].partition(" (")
            caps.append(_cap("plugin", name.strip(), state.startswith("enabled")))
    return caps + _skills(settings, ["~/.gemini/antigravity-cli/skills", "~/.agents/skills"])


# --- Hermes (local API on its own host) -------------------------------------------

def hermes_command(task: dict[str, Any], run_dir: Path) -> list[str]:
    settings = task.get("settings") or {}
    provider, _, model = (task.get("model") or "").rpartition("/")
    spec = {"url": settings.get("url", "http://127.0.0.1:8642"), "env_file": settings.get("env_file", "~/.hermes/.env"),
            "prompt": task["prompt"], "session_id": task.get("session_id"), "model": model, "provider": provider}
    return [sys.executable, "-m", "taskbridge.hermes_client", json.dumps(spec)]


def hermes_parse(stdout: str, stderr: str, run_dir: Path) -> dict[str, Any]:
    final = next((e for e in reversed(_lines(stdout)) if e.get("event") == "final"), None)
    if final is None:
        return {"output": "", "session_id": "", "usage": None,
                "error": (stderr.strip().splitlines() or ["Hermes client produced no final state"])[-1][:500]}
    ok = final.get("status") == "completed"
    output = final.get("output") or ""
    return {"output": output if ok else "", "session_id": final.get("session_id") or "", "usage": final.get("usage"),
            "error": "" if ok else str(final.get("error") or output or final.get("status"))[:500]}


def _hermes_get(settings: dict[str, Any], path: str) -> Any:
    from .hermes_client import Client, api_key
    return Client(settings.get("url", "http://127.0.0.1:8642"), api_key(settings.get("env_file", "~/.hermes/.env"))).call("GET", path)


def hermes_discover(settings: dict[str, Any]) -> dict[str, Any]:
    options = _hermes_get(settings, "/api/model/options")
    models = [{"id": f"{p['slug']}/{m}", "efforts": [], "default_effort": None}
              for p in options.get("providers", []) if p.get("authenticated") for m in p.get("models") or []]
    current = f"{options.get('provider')}/{options.get('model')}" if options.get("model") else None
    return {"models": models, "default_model": current, "default_effort": None, "source": "hermes /api/model/options"}


def hermes_capabilities(settings: dict[str, Any]) -> list[dict[str, Any]]:
    skills = _hermes_get(settings, "/v1/skills")
    items = skills.get("data", skills.get("skills", [])) if isinstance(skills, dict) else skills
    caps = [_cap("skill", s.get("name") or s.get("id"), s.get("enabled", True)) for s in items if isinstance(s, dict)]
    toolsets = _hermes_get(settings, "/v1/toolsets")
    items = toolsets.get("data", toolsets.get("toolsets", [])) if isinstance(toolsets, dict) else toolsets
    kind = lambda t: "mcp" if str(t.get("name") or t.get("id") or "").startswith("mcp") else "toolset"
    return caps + [_cap(kind(t), t.get("name") or t.get("id"), t.get("enabled", True)) for t in items if isinstance(t, dict)]


ADAPTERS: dict[str, dict[str, Callable[..., Any]]] = {
    "codex": {"command": codex_command, "parse": codex_parse, "discover": codex_discover, "capabilities": codex_capabilities},
    "claude": {"command": claude_command, "parse": claude_parse, "discover": claude_discover, "capabilities": claude_capabilities},
    "opencode": {"command": opencode_command, "parse": opencode_parse, "discover": opencode_discover,
                 "capabilities": opencode_capabilities, "fallback": opencode_fallback},
    "dsh": {"command": dsh_command, "parse": dsh_parse, "discover": dsh_discover, "capabilities": dsh_capabilities},
    "agy": {"command": agy_command, "parse": agy_parse, "discover": agy_discover, "capabilities": agy_capabilities},
    "hermes": {"command": hermes_command, "parse": hermes_parse, "discover": hermes_discover,
               "capabilities": hermes_capabilities},
}


def _fallback(target: str, settings: dict[str, Any]) -> dict[str, Any]:
    fallback = ADAPTERS.get(settings.get("adapter", target), {}).get("fallback")
    try:
        if fallback:
            return fallback(settings)
    except Exception:  # the fallback is best effort; the stale marker already reports the failure
        pass
    return {"models": [], "default_model": None, "default_effort": None, "source": "none"}


def discover(target: str, settings: dict[str, Any], previous: dict[str, Any] | None = None) -> dict[str, Any]:
    """Return a catalog; on failure keep the last known one marked stale. Capabilities fail independently."""
    adapter = ADAPTERS.get(settings.get("adapter", target), {})  # unknown adapter: KeyError below, reported as stale
    try:
        catalog = adapter["discover"](settings)
        if not catalog["models"]:
            raise RuntimeError("discovery returned no models")
        catalog = {**catalog, "last_refresh": _now(), "refresh_ok": True, "refresh_error": "", "stale": False}
    except Exception as exc:  # any discovery failure must leave the target usable
        base = dict(previous or _fallback(target, settings))
        catalog = {**base, "refresh_ok": False, "refresh_error": f"{type(exc).__name__}: {exc}"[:500], "stale": True,
                   "last_attempt": _now(), "last_refresh": base.get("last_refresh")}
    try:
        catalog["capabilities"], catalog["capabilities_error"] = adapter["capabilities"](settings), ""
    except Exception as exc:
        catalog["capabilities"] = (previous or {}).get("capabilities", [])
        catalog["capabilities_error"] = f"{type(exc).__name__}: {exc} {(getattr(exc, 'stderr', '') or '').strip()}"[:500]
    # routing hints for prefer="score": cost ("subscription" | "api") and quality (0..1), from node config
    catalog["routing"] = settings.get("routing", {})
    # TaskBridge-level defaults for delegated tasks (task args > these > the harness's own default)
    catalog["task_defaults"] = settings.get("task_defaults", {})
    return catalog
