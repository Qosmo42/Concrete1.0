"""Anthropic Claude Code CLI Adapter for the Independent External Coding Agent Controller.

Targets locally verified `2.1.316 (Claude Code)` non-interactive headless interfaces:
  - Fresh execution:
      claude -p --output-format stream-json --verbose --restricted
        --permission-mode acceptEdits --permission-prompts none
        --tools Read,Edit,Write,Glob,Grep --strict-mcp-config
        --no-chrome --disable-slash-commands
  - Session resumption:
      claude -p --resume <session_id> --output-format stream-json --verbose --restricted
        --permission-mode acceptEdits --permission-prompts none
        --tools Read,Edit,Write,Glob,Grep --strict-mcp-config
        --no-chrome --disable-slash-commands
  - Read-only installation/auth probe (zero inference):
      claude --version
      claude auth status

Security posture:
  - Uses `--restricted` + `--tools Read,Edit,Write,Glob,Grep` (no `Bash`, no `WebFetch`,
    confines file edits to staging working directory, ignores user/project settings,
    refuses `bypassPermissions` and refuses writes to `.git` or settings files).
  - Never enables `--dangerously-skip-permissions` or `--allow-dangerously-skip-permissions`.
  - Never switches accounts or bypasses Claude Pro/Max or API usage limits.
"""

from __future__ import annotations

import json
from pathlib import Path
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

DEFAULT_CLAUDE_RESTRICTED_TOOLS = "Read,Edit,Write,Glob,Grep"
ALLOWED_CLAUDE_PERMISSION_MODES = frozenset({"acceptEdits", "plan", "dontAsk"})


class ClaudeCodeAgentAdapter:
    """Governed adapter wrapping the local `claude` CLI (or an offline mock executable in tests)."""

    agent_kind: str = "claude_code"

    def __init__(
        self,
        *,
        executable: Optional[str | Path] = None,
        permission_mode: str = "acceptEdits",
        allowed_tools: str = DEFAULT_CLAUDE_RESTRICTED_TOOLS,
    ) -> None:
        if permission_mode not in ALLOWED_CLAUDE_PERMISSION_MODES:
            raise ValueError(
                f"Unsafe Claude Code permission_mode {permission_mode!r}; allowed: {sorted(ALLOWED_CLAUDE_PERMISSION_MODES)}."
            )
        tool_list = [t.strip() for t in allowed_tools.split(",") if t.strip()]
        for t in tool_list:
            if t.lower().startswith("bash") or t.lower().startswith("powershell") or t.lower() in ("webfetch", "websearch"):
                raise ValueError(
                    f"Unsafe Claude Code tool {t!r} disallowed in restricted Phase 3A controller mode."
                )
        self._explicit_executable = str(executable) if executable is not None else None
        self.permission_mode = permission_mode
        self.allowed_tools = ",".join(tool_list)

    def binary_path(self) -> Optional[str]:
        if self._explicit_executable:
            return self._explicit_executable
        return shutil.which("claude")

    def probe_installation(self) -> Dict[str, Any]:
        """Read-only probe of local Claude Code binary, version, and auth status (0 inference)."""
        bin_path = self.binary_path()
        if not bin_path or not Path(bin_path).exists():
            return {
                "agent_kind": self.agent_kind,
                "installed": False,
                "binary_path": bin_path,
                "version": None,
                "authenticated": False,
                "auth_status": "NOT_INSTALLED",
                "structured_output_flag": "--output-format stream-json --verbose",
                "resume_command": "claude -p --resume <SESSION_ID> ...",
            }
        v_r = subprocess.run([bin_path, "--version"], capture_output=True, text=True, timeout=15)
        version = (v_r.stdout or v_r.stderr or "").strip() or None
        a_r = subprocess.run([bin_path, "auth", "status"], capture_output=True, text=True, timeout=15)
        auth_summary: Dict[str, Any] = {}
        authenticated = False
        try:
            parsed = json.loads((a_r.stdout or "").strip())
            if isinstance(parsed, dict):
                authenticated = bool(parsed.get("loggedIn"))
                auth_summary = {
                    "loggedIn": authenticated,
                    "authMethod": parsed.get("authMethod"),
                    "apiProvider": parsed.get("apiProvider"),
                    "subscriptionType": parsed.get("subscriptionType"),
                }
        except json.JSONDecodeError:
            auth_summary = {"raw": redact_incident_text((a_r.stdout or a_r.stderr or "").strip())}
        return {
            "agent_kind": self.agent_kind,
            "installed": v_r.returncode == 0,
            "binary_path": bin_path,
            "version": version,
            "authenticated": authenticated,
            "auth_status": auth_summary,
            "restricted_mode": True,
            "configured_permission_mode": self.permission_mode,
            "configured_tools": self.allowed_tools,
            "structured_output_flag": "--output-format stream-json --verbose",
            "resume_command": "claude -p --resume <SESSION_ID> --output-format stream-json --verbose ...",
        }

    def build_command(
        self,
        *,
        spec: ExternalAgentTaskSpec,
        staging_dir: Path,
        last_message_file: Path,
    ) -> Tuple[List[str], str]:
        del staging_dir, last_message_file  # Claude Code executes with cwd=staging_dir and streams JSON to stdout
        bin_path = self.binary_path()
        if not bin_path:
            raise FileNotFoundError("Claude Code CLI binary ('claude') not found on PATH.")

        prompt = format_governed_agent_prompt(spec)
        argv = [
            bin_path,
            "-p",
            "--output-format",
            "stream-json",
            "--verbose",
            "--restricted",
            "--permission-mode",
            self.permission_mode,
            "--permission-prompts",
            "none",
            "--tools",
            self.allowed_tools,
            "--strict-mcp-config",
            "--no-chrome",
            "--disable-slash-commands",
        ]
        if spec.resume_session_id:
            argv.extend(["--resume", spec.resume_session_id])
        if spec.model_override:
            argv.extend(["--model", spec.model_override])
        return argv, prompt

    def parse_event_line(self, line: str, seq: int) -> ExternalAgentEvent:
        ts = utc_now_iso()
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            clean = redact_incident_text(line)[:500]
            limited, hint = detect_usage_limit_in_text(clean)
            return ExternalAgentEvent(
                seq=seq,
                timestamp_utc=ts,
                event_type="raw_text",
                summary=clean,
                raw_redacted={"text": clean},
                session_id=None,
                usage_limit_hit=limited,
                reset_hint=hint,
            )

        if not isinstance(obj, dict):
            obj = {"value": obj}
        red = redact_event_object(obj)
        ev_type = str(red.get("type") or "claude_event")
        subtype = str(red.get("subtype") or "")
        full_type = f"{ev_type}:{subtype}" if subtype else ev_type
        sid = red.get("session_id")

        summary = full_type
        if isinstance(red.get("result"), str) and red["result"].strip():
            summary = f"{full_type}: {red['result'].strip()[:300]}"
        elif isinstance(red.get("error"), str) and red["error"].strip():
            summary = f"{full_type}: {red['error'].strip()[:300]}"
        elif isinstance(red.get("message"), dict):
            content = red["message"].get("content")
            if isinstance(content, list) and content:
                first = content[0]
                if isinstance(first, dict) and isinstance(first.get("text"), str):
                    summary = f"{full_type}: {first['text'].strip()[:300]}"

        # Explicitly handle Claude Code structured `rate_limit_event` telemetry:
        # `status == "allowed"` is normal quota status telemetry (NOT a usage limit!).
        # Any non-"allowed" status (e.g. "rejected", "rate_limited", "denied") IS a documented usage limit.
        if ev_type == "rate_limit_event" and isinstance(red.get("rate_limit_info"), dict):
            rli = red["rate_limit_info"]
            rl_status = str(rli.get("status") or "").strip().lower()
            if rl_status == "allowed":
                limited, hint = False, None
            elif rl_status:
                limited = True
                rl_type = str(rli.get("rateLimitType") or "subscription")
                resets_at = rli.get("resetsAt")
                hint = (
                    f"{rl_type} limit ({rl_status}; resetsAt={resets_at})"
                    if resets_at is not None
                    else f"{rl_type} limit ({rl_status})"
                )
            else:
                limited, hint = False, None
        else:
            serialized = json.dumps(red, sort_keys=True)
            limited, hint = detect_usage_limit_in_text(serialized)
        return ExternalAgentEvent(
            seq=seq,
            timestamp_utc=ts,
            event_type=full_type,
            summary=summary,
            raw_redacted=red,
            session_id=str(sid) if sid else None,
            usage_limit_hit=limited,
            reset_hint=hint,
        )

    def detect_usage_limit(
        self,
        events: Sequence[ExternalAgentEvent],
        stderr_text: str,
        exit_code: Optional[int],
    ) -> Tuple[bool, Optional[str]]:
        for ev in events:
            if ev.usage_limit_hit:
                return True, ev.reset_hint
            if ev.raw_redacted.get("type") == "rate_limit_event" and isinstance(ev.raw_redacted.get("rate_limit_info"), dict):
                rli = ev.raw_redacted["rate_limit_info"]
                st = str(rli.get("status") or "").strip().lower()
                if st and st != "allowed":
                    resets_at = rli.get("resetsAt")
                    rl_type = str(rli.get("rateLimitType") or "subscription")
                    return True, (f"{rl_type} limit ({st}; resetsAt={resets_at})" if resets_at is not None else f"{rl_type} limit ({st})")
            if ev.raw_redacted.get("is_error") is True:
                res_txt = str(ev.raw_redacted.get("result") or ev.raw_redacted.get("error") or "")
                lim, hint = detect_usage_limit_in_text(res_txt)
                if lim:
                    return True, hint
        limited, hint = detect_usage_limit_in_text(stderr_text)
        if limited:
            return True, hint
        return False, None

    def detect_operational_unavailability(
        self,
        events: Sequence[ExternalAgentEvent],
        stderr_text: str,
        exit_code: Optional[int],
    ) -> Tuple[bool, Optional[str]]:
        if exit_code == 0:
            return False, None
        for ev in events:
            raw = ev.raw_redacted
            if raw.get("is_error") is True or ev.event_type in ("error", "result:error", "raw_text"):
                txt = str(raw.get("result") or raw.get("error") or raw.get("text") or ev.summary)
                unavail, reason = detect_operational_unavailability_in_text(txt)
                if unavail:
                    return True, reason
                api_status = raw.get("api_error_status")
                if isinstance(api_status, int) and api_status in (500, 502, 503, 504, 529):
                    return True, f"Claude API operational error HTTP {api_status}"
        unavail, reason = detect_operational_unavailability_in_text(stderr_text)
        if unavail:
            return True, reason
        return False, None

    def extract_session_id(self, events: Sequence[ExternalAgentEvent]) -> Optional[str]:
        for ev in events:
            if ev.session_id:
                return ev.session_id
        return None

    def extract_final_message(
        self,
        events: Sequence[ExternalAgentEvent],
        last_message_file: Path,
    ) -> str:
        del last_message_file
        for ev in reversed(events):
            if ev.raw_redacted.get("type") == "result" and isinstance(ev.raw_redacted.get("result"), str):
                return ev.raw_redacted["result"].strip()
        for ev in reversed(events):
            msg = ev.raw_redacted.get("message")
            if isinstance(msg, dict) and isinstance(msg.get("content"), list):
                texts = [c.get("text", "") for c in msg["content"] if isinstance(c, dict) and isinstance(c.get("text"), str)]
                joined = "\n".join(t.strip() for t in texts if t.strip())
                if joined:
                    return joined
        return ""


    def extract_run_provenance(self, events: Sequence[ExternalAgentEvent]) -> Dict[str, Any]:
        """Only what Claude Code reported: the model in its init event, and usage/cost in its result event."""
        model = None
        result: Dict[str, Any] = {}
        for ev in events:
            raw = ev.raw_redacted
            if raw.get("type") == "system" and raw.get("subtype") == "init" and raw.get("model"):
                model = str(raw["model"])
            if raw.get("type") == "result":
                result = raw
        usage = result.get("usage") if isinstance(result.get("usage"), dict) else None
        cost = result.get("total_cost_usd")
        return {
            "reported_model_id": model,
            "provider_status": (str(result.get("subtype")) if result.get("subtype") else None),
            "usage": ({k: v for k, v in usage.items() if isinstance(v, (int, float))} or None) if usage else None,
            "billing": (f"SUBSCRIPTION_QUOTA; CLI-reported notional cost {cost} USD (not an invoice)"
                        if isinstance(cost, (int, float)) else "SUBSCRIPTION_QUOTA (no cost reported by the CLI)"),
        }
