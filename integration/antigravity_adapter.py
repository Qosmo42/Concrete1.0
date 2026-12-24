"""Google Antigravity CLI (`agy`) adapter for the external coding agent controller.

Uses only the documented headless interface of the unmodified Antigravity harness
(https://antigravity.google/docs/cli/headless/), in the form the installed CLI lists in `agy --help`:

    agy --input-format stream-json --output-format stream-json --mode accept-edits --sandbox
        --disable-slash-commands [--model <slug>] [--conversation <conversation_id>]

The prompt goes in as one NDJSON line on stdin ({"event":"user","message":{"content": ...}}); closing stdin ends
the session. Events come back as NDJSON: one `init`, `step_update` lines, one `result` per turn.

Zero-inference probes: `agy --version`, `agy models` (models available to the signed-in account), `agy usage --json`
(per-group quota, v1.5.22+) and `agy login --status` (exit 0 = signed in). A CLI without a sign-in status command
(1.4.8 had none) can't be verified, and the controller refuses to run it.

Sign-in (https://antigravity.google/docs/install/): Deciplain runs `agy` with its own private home, the "Deciplain
Antigravity profile" (resolve_antigravity_profile_home). The owner signs that profile in once, themselves, with
`agy login --no-browser` and no desktop keyring reachable, so `agy` keeps its token in its own file-based store inside
that profile. The sandbox mounts only that profile: it never sees the desktop keyring, the session bus, or the owner's
own ~/.gemini, and Deciplain never reads the token. Every run also passes `--settings` (session-only, never saved) with
the restrictive settings below, including `useG1Credits: false`, so a run can never spend AI credits beyond the plan.

What this adapter never does:
  - read, copy or pass on Antigravity's own credentials or OAuth tokens (the CLI keeps them itself);
  - use `--dangerously-skip-permissions`, an API key, ADC, or any other way around the signed-in subscription;
  - call the models through anything but the Antigravity harness itself (it is never used as a raw model proxy);
  - send a model slug the CLI did not list.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from typing import Any, Dict, List, Optional, Sequence, Tuple

from integration.external_agent_controller import (
    ExternalAgentEvent,
    ExternalAgentTaskSpec,
    detect_operational_unavailability_in_text,
    detect_usage_limit_in_text,
    format_governed_agent_prompt,
    redact_event_object,
)
from integration.project_store import utc_now_iso
from integration.workflow_engine import redact_incident_text

ANTIGRAVITY_AGENT_KIND = "antigravity"
ALLOWED_ANTIGRAVITY_MODES = frozenset({"accept-edits", "plan"})
_MODEL_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{1,79}$")
# Antigravity `result.status` values (headless docs). Only SUCCESS is a finished turn.
ANTIGRAVITY_FAILURE_STATUSES = frozenset({"ERROR", "CANCELED", "INTERRUPTED", "INVALID", "WAITING", "RUNNING"})
_QUOTA_PATTERNS = (
    re.compile(r"(?i)\bresource[_\s-]*exhausted\b"),
    re.compile(r"(?i)\b(?:weekly|five[\s-]*hour|5[\s-]*hour)\s+limit\b"),
    re.compile(r"(?i)\bquota\b.{0,40}\b(?:exceeded|exhausted|reached|remaining:\s*0)\b"),
    re.compile(r"(?i)\bout\s+of\s+(?:quota|credits)\b"),
)

# Settings the controller writes into the sandboxed agent home. Deny every tool that reaches outside the workspace.
# The OS sandbox (bubblewrap) is the real boundary; this keeps Antigravity's own permission layer consistent with it.
RESTRICTIVE_ANTIGRAVITY_SETTINGS: Dict[str, Any] = {
    "useG1Credits": False,  # never fall back to paid AI credits when the plan's quota is used up
    "agentMode": "accept-edits",
    "toolPermission": "request-review",
    "enableTerminalSandbox": True,
    "allowNonWorkspaceAccess": False,
    "disableSlashCommands": True,
    "permissions": {
        "allow": [],
        "ask": [],
        "deny": ["command(*)", "read_url(*)", "execute_url(*)", "mcp(*)", "unsandboxed(*)"],
    },
}


PROFILE_HOME_ENV = "DECIPLAIN_ANTIGRAVITY_HOME"


def resolve_antigravity_profile_home() -> Path:
    """The private home `agy` uses for Deciplain's runs (signed in once by the owner; never the owner's own ~/.gemini)."""
    v = os.environ.get(PROFILE_HOME_ENV, "").strip()
    return Path(v).expanduser() if v else Path.home() / ".local" / "state" / "deciplain_executor_profiles" / "antigravity"


def owner_sign_in_command(profile_home: Optional[Path] = None, agy_bin: str = "agy") -> str:
    """The exact command the owner runs once to sign the Deciplain profile in (file-based token, no desktop keyring)."""
    home = profile_home or resolve_antigravity_profile_home()
    return (f"mkdir -p -m 700 {home} && env -u DBUS_SESSION_BUS_ADDRESS HOME={home} "
            f"DBUS_SESSION_BUS_ADDRESS=unix:path=/nonexistent {agy_bin} login --no-browser")


def parse_agy_usage_json(text: str) -> Dict[str, Any]:
    """Parses `agy usage --json` (zero inference). Returns {"ok", "groups": [{"name", "members", "remaining_fraction",
    "reset_time", "buckets"}]}; a group's remaining fraction is the smallest of its windows (5-hour and weekly)."""
    try:
        doc = json.loads((text or "").strip().splitlines()[-1] if (text or "").strip() else "")
    except (ValueError, IndexError):
        try:
            doc = json.loads(text or "")
        except ValueError:
            return {"ok": False, "groups": [], "error": "USAGE_OUTPUT_NOT_JSON"}
    data = ((doc or {}).get("command") or {}).get("data") or {}
    groups = []
    for g in data.get("groups") or []:
        desc = str(g.get("description") or "")
        members = [m.strip() for m in desc.split(":", 1)[1].split(",")] if ":" in desc else []
        buckets = []
        for b in g.get("buckets") or []:
            try:
                frac = float(b.get("remaining_fraction"))
            except (TypeError, ValueError):
                continue
            buckets.append({"window": str(b.get("window") or b.get("id") or "?"), "remaining_fraction": max(0.0, min(1.0, frac)),
                            "reset_time": b.get("reset_time") or None})
        if not buckets:
            continue
        low = min(buckets, key=lambda b: b["remaining_fraction"])
        groups.append({"name": str(g.get("name") or "?"), "members": [m for m in members if m],
                       "remaining_fraction": low["remaining_fraction"], "limiting_window": low["window"],
                       "reset_time": low["reset_time"], "buckets": buckets})
    return {"ok": bool(groups) and str((doc or {}).get("status") or "SUCCESS") == "SUCCESS", "groups": groups}


def map_models_to_quota(models: Sequence[Dict[str, str]], usage: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    """slug -> quota of its group, matched by display name ("Claude Opus 5.5 (High)" belongs to "Claude Opus 5.5").
    A model whose group can't be matched gets no entry (unknown stays unknown)."""
    out: Dict[str, Dict[str, Any]] = {}
    for m in models:
        name = str(m.get("display_name") or "")
        base = re.sub(r"\s*\([^)]*\)\s*$", "", name).strip()
        for g in usage.get("groups") or []:
            if name in g["members"] or base in g["members"]:
                out[m["model_id"]] = {"group": g["name"], "remaining_fraction": g["remaining_fraction"],
                                      "limiting_window": g.get("limiting_window"), "reset_time": g["reset_time"]}
                break
    return out


def parse_agy_models_output(text: str) -> List[Dict[str, str]]:
    """`agy models` prints `<slug><TAB or spaces><display name>` per line. Returns only well-formed slugs."""
    out: List[Dict[str, str]] = []
    seen = set()
    for raw in (text or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        parts = re.split(r"\t+|\s{2,}", line, maxsplit=1)
        slug = parts[0].strip()
        if not _MODEL_SLUG_RE.match(slug) or slug in seen:
            continue
        seen.add(slug)
        out.append({"model_id": slug, "display_name": (parts[1].strip() if len(parts) > 1 else slug)})
    return out


class AntigravityAgentAdapter:
    """Governed adapter for the local `agy` CLI (or an offline test double named by `executable`)."""

    agent_kind: str = ANTIGRAVITY_AGENT_KIND
    # Where the controller mounts the private agent home inside the sandbox (HOME=/agent_home).
    sandbox_config_subdir: str = ""  # the whole private profile home is mounted as /agent_home
    sandbox_config_env: Tuple[Tuple[str, str], ...] = ()

    def __init__(self, *, executable: Optional[str | Path] = None, mode: str = "accept-edits", terminal_sandbox: bool = True) -> None:
        if mode not in ALLOWED_ANTIGRAVITY_MODES:
            raise ValueError(f"Unsafe Antigravity mode {mode!r}; allowed: {sorted(ALLOWED_ANTIGRAVITY_MODES)}.")
        self._explicit_executable = str(executable) if executable is not None else None
        self.mode = mode
        self.terminal_sandbox = bool(terminal_sandbox)

    # ---- installation, sign-in and models (zero inference) -------------------------------------------------
    def binary_path(self) -> Optional[str]:
        if self._explicit_executable:
            return self._explicit_executable
        return shutil.which("agy")

    def _run(self, argv: Sequence[str], timeout: float = 30.0) -> subprocess.CompletedProcess:
        return subprocess.run(list(argv), capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)

    def supports_login_status(self) -> bool:
        """True only if this CLI lists a `login` subcommand (1.4.8 does not; later documented versions do)."""
        bin_path = self.binary_path()
        if not bin_path:
            return False
        try:
            r = self._run([bin_path, "--help"], timeout=20)
        except (OSError, subprocess.TimeoutExpired):
            return False
        text = (r.stdout or "") + "\n" + (r.stderr or "")
        return bool(re.search(r"(?m)^\s+login\s", text))

    def auth_status_argv(self, bin_path: str, *, supports_status: bool) -> Optional[List[str]]:
        """Zero-inference sign-in check, or None when the installed CLI offers none."""
        return [bin_path, "login", "--status"] if supports_status else None

    def list_models(self) -> Dict[str, Any]:
        """Runs `agy models` (lists slugs, no inference). The list is the CLI's catalogue: it is only the
        account's own list when the CLI is signed in, which the caller must establish separately."""
        bin_path = self.binary_path()
        if not bin_path or not Path(bin_path).exists():
            return {"ok": False, "models": [], "error": "EXTERNAL_AGENT_BINARY_MISSING"}
        try:
            r = self._run([bin_path, "models"], timeout=45)
        except (OSError, subprocess.TimeoutExpired) as exc:
            return {"ok": False, "models": [], "error": f"MODEL_LIST_FAILED: {exc}"}
        models = parse_agy_models_output(r.stdout or "")
        return {"ok": r.returncode == 0 and bool(models), "models": models, "exit_code": r.returncode,
                "source": "agy models", "error": None if r.returncode == 0 else redact_incident_text((r.stderr or "")[:300])}

    def probe_installation(self) -> Dict[str, Any]:
        bin_path = self.binary_path()
        if not bin_path or not Path(bin_path).exists():
            return {"agent_kind": self.agent_kind, "installed": False, "binary_path": bin_path, "version": None,
                    "authenticated": False, "auth_status": "NOT_INSTALLED"}
        v = self._run([bin_path, "--version"], timeout=15)
        version = (v.stdout or v.stderr or "").strip() or None
        supports = self.supports_login_status()
        authenticated: Optional[bool] = None
        auth_status = "UNVERIFIABLE: this agy version has no sign-in status command"
        if supports:
            a = self._run([bin_path, "login", "--status"], timeout=15)
            authenticated = a.returncode == 0
            auth_status = "SIGNED_IN" if authenticated else "NOT_SIGNED_IN"
        return {
            "agent_kind": self.agent_kind, "installed": v.returncode == 0, "binary_path": bin_path, "version": version,
            "authenticated": authenticated, "auth_status": auth_status, "configured_mode": self.mode,
            "terminal_sandbox": self.terminal_sandbox, "structured_output_flag": "--output-format stream-json",
            "resume_command": "agy --conversation <CONVERSATION_ID> --input-format stream-json --output-format stream-json",
        }

    # ---- one run ----------------------------------------------------------------------------------------
    def build_command(self, *, spec: ExternalAgentTaskSpec, staging_dir: Path, last_message_file: Path) -> Tuple[List[str], str]:
        del staging_dir, last_message_file  # agy works in its cwd (the staging copy) and streams results to stdout
        bin_path = self.binary_path()
        if not bin_path:
            raise FileNotFoundError("Antigravity CLI binary ('agy') not found on PATH.")
        argv = [bin_path, "--input-format", "stream-json", "--output-format", "stream-json",
                "--mode", self.mode, "--disable-slash-commands",
                "--settings", json.dumps(RESTRICTIVE_ANTIGRAVITY_SETTINGS, sort_keys=True, separators=(",", ":"))]
        if self.terminal_sandbox:
            argv.append("--sandbox")
        if spec.model_override:
            if not _MODEL_SLUG_RE.match(str(spec.model_override)):
                raise ValueError(f"INVALID_MODEL_OVERRIDE: {spec.model_override!r}")
            argv.extend(["--model", str(spec.model_override)])
        if spec.resume_session_id:
            argv.extend(["--conversation", str(spec.resume_session_id)])
        line = json.dumps({"event": "user", "message": {"content": format_governed_agent_prompt(spec)}}, ensure_ascii=False)
        return argv, line + "\n"

    def parse_event_line(self, line: str, seq: int) -> ExternalAgentEvent:
        ts = utc_now_iso()
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            clean = redact_incident_text(line)[:500]
            limited, hint = self._quota_in_text(clean)
            return ExternalAgentEvent(seq=seq, timestamp_utc=ts, event_type="raw_text", summary=clean, raw_redacted={"text": clean},
                                      session_id=None, usage_limit_hit=limited, reset_hint=hint)
        if not isinstance(obj, dict):
            obj = {"value": obj}
        red = redact_event_object(obj)
        kind = str(red.get("event") or "agy_event")
        body = red.get(kind) if isinstance(red.get(kind), dict) else {}
        sid = body.get("conversation_id") if isinstance(body, dict) else None
        summary = kind
        limited, hint = False, None
        if kind == "init":
            summary = f"init: model={body.get('model') or 'not reported'} permission_mode={body.get('permission_mode')}"
        elif kind == "step_update":
            step_type = str(body.get("step_type") or "")
            tool = body.get("tool_info") if isinstance(body.get("tool_info"), dict) else {}
            summary = f"step_update:{step_type}:{body.get('state') or ''}"
            if tool.get("name"):
                summary += f" tool={tool.get('name')}"
            if isinstance(tool.get("error"), dict):
                summary += f" error={str(tool['error'].get('message') or '')[:200]}"
                limited, hint = self._quota_in_text(json.dumps(tool["error"]))
        elif kind == "result":
            status = str(body.get("status") or "")
            summary = f"result:{status}"
            if isinstance(body.get("error"), (str, dict)):
                err = body["error"] if isinstance(body["error"], str) else json.dumps(body["error"])
                summary += f": {err[:300]}"
                limited, hint = self._quota_in_text(err)
            elif isinstance(body.get("response"), str):
                summary += f": {body['response'].strip()[:300]}"
        return ExternalAgentEvent(seq=seq, timestamp_utc=ts, event_type=kind if kind != "step_update" else summary.split(" ")[0],
                                  summary=summary, raw_redacted=red, session_id=str(sid) if sid else None,
                                  usage_limit_hit=limited, reset_hint=hint)

    @staticmethod
    def _quota_in_text(text: str) -> Tuple[bool, Optional[str]]:
        for pat in _QUOTA_PATTERNS:
            m = pat.search(text or "")
            if m:
                return True, f"Antigravity quota: {m.group(0)}"
        return detect_usage_limit_in_text(text or "")

    @staticmethod
    def _result(events: Sequence[ExternalAgentEvent]) -> Optional[Dict[str, Any]]:
        for ev in reversed(events):
            if ev.raw_redacted.get("event") == "result" and isinstance(ev.raw_redacted.get("result"), dict):
                return ev.raw_redacted["result"]
        return None

    def detect_usage_limit(self, events: Sequence[ExternalAgentEvent], stderr_text: str, exit_code: Optional[int]) -> Tuple[bool, Optional[str]]:
        for ev in events:
            if ev.usage_limit_hit:
                return True, ev.reset_hint
        if exit_code not in (0, None) or (self._result(events) or {}).get("status") not in (None, "SUCCESS"):
            return self._quota_in_text(stderr_text)
        return False, None

    def detect_operational_unavailability(self, events: Sequence[ExternalAgentEvent], stderr_text: str, exit_code: Optional[int]) -> Tuple[bool, Optional[str]]:
        res = self._result(events) or {}
        if exit_code == 0 and res.get("status") in (None, "SUCCESS"):
            return False, None
        text = stderr_text + "\n" + json.dumps(res.get("error") or "")
        if re.search(r"(?i)authentication required|not logged in(?:to antigravity)?|sign[\s-]*in required", text):
            return True, "Antigravity CLI is not signed in (authentication required)"
        return detect_operational_unavailability_in_text(text)

    def result_failure_reason(self, events: Sequence[ExternalAgentEvent]) -> Optional[str]:
        """Exit code 0 alone is not success: the turn must have ended with result.status SUCCESS."""
        res = self._result(events)
        if res is None:
            return "Antigravity produced no result event"
        status = str(res.get("status") or "")
        if status != "SUCCESS":
            return f"Antigravity result status {status or 'missing'}"
        return None

    def extract_session_id(self, events: Sequence[ExternalAgentEvent]) -> Optional[str]:
        res = self._result(events)
        if res and res.get("conversation_id"):
            return str(res["conversation_id"])
        for ev in events:
            if ev.session_id:
                return ev.session_id
        return None

    def extract_final_message(self, events: Sequence[ExternalAgentEvent], last_message_file: Path) -> str:
        del last_message_file
        res = self._result(events) or {}
        if isinstance(res.get("response"), str):
            return res["response"].strip()
        return "".join(str((ev.raw_redacted.get("step_update") or {}).get("text_delta") or "") for ev in events).strip()

    def extract_run_provenance(self, events: Sequence[ExternalAgentEvent]) -> Dict[str, Any]:
        """Only what the CLI itself reported. Missing values stay None (shown as unavailable)."""
        model = None
        tools: List[str] = []
        permission_mode = None
        for ev in events:
            if ev.raw_redacted.get("event") == "init" and isinstance(ev.raw_redacted.get("init"), dict):
                init = ev.raw_redacted["init"]
                model = init.get("model") or None
                permission_mode = init.get("permission_mode")
                tools = [str(t) for t in (init.get("tools") or []) if isinstance(t, str)][:40]
        res = self._result(events) or {}
        usage = res.get("usage") if isinstance(res.get("usage"), dict) else None
        return {
            "reported_model_id": str(model) if model else None,
            "provider_status": str(res.get("status")) if res.get("status") else None,
            "usage": {k: usage.get(k) for k in ("input_tokens", "output_tokens", "thinking_tokens", "cache_read_tokens", "total_tokens") if k in usage} if usage else None,
            "billing": "SUBSCRIPTION_QUOTA (no per-run price reported by the CLI)",
            "num_turns": res.get("num_turns"),
            "permission_mode": permission_mode,
            "tools_offered": tools,
        }
