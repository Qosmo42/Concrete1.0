"""OpenAI Codex CLI Adapter for the Independent External Coding Agent Controller.

Targets locally verified `codex-cli 0.166.0` non-interactive headless interfaces:
  - Fresh execution:
      codex exec --json --color never -s workspace-write -C <staging_dir>
        --skip-git-repo-check -o <last_message_file> -
  - Session resumption:
      codex exec resume --json --skip-git-repo-check -o <last_message_file> <session_id> -
  - Read-only installation/auth probe (zero inference):
      codex --version
      codex login status

Never enables `--dangerously-bypass-approvals-and-sandbox` or `danger-full-access`.
Never switches accounts or bypasses ChatGPT/OpenAI subscription usage limits.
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


class CodexAgentAdapter:
    """Governed adapter wrapping the local `codex` CLI (or an offline mock executable in tests)."""

    agent_kind: str = "codex"

    def __init__(
        self,
        *,
        executable: Optional[str | Path] = None,
        sandbox_mode: str = "workspace-write",
        extra_readonly_flags: Sequence[str] = (),
    ) -> None:
        if sandbox_mode not in ("read-only", "workspace-write"):
            raise ValueError(
                f"Unsafe Codex sandbox_mode {sandbox_mode!r}; only 'read-only' or 'workspace-write' is permitted."
            )
        self._explicit_executable = str(executable) if executable is not None else None
        self.sandbox_mode = sandbox_mode
        self.extra_readonly_flags = tuple(str(f) for f in extra_readonly_flags)

    def binary_path(self) -> Optional[str]:
        if self._explicit_executable:
            return self._explicit_executable
        return shutil.which("codex")

    def probe_installation(self) -> Dict[str, Any]:
        """Read-only probe of local Codex binary, version, and login status (0 inference)."""
        bin_path = self.binary_path()
        if not bin_path or not Path(bin_path).exists():
            return {
                "agent_kind": self.agent_kind,
                "installed": False,
                "binary_path": bin_path,
                "version": None,
                "auth_status": "NOT_INSTALLED",
                "structured_output_flag": "--json",
                "resume_command": "codex exec resume <SESSION_ID> -",
            }
        v_r = subprocess.run([bin_path, "--version"], capture_output=True, text=True, timeout=15)
        version = (v_r.stdout or v_r.stderr or "").strip() or None
        a_r = subprocess.run([bin_path, "login", "status"], capture_output=True, text=True, timeout=15)
        auth_raw = redact_incident_text((a_r.stdout or a_r.stderr or "").strip())
        return {
            "agent_kind": self.agent_kind,
            "installed": v_r.returncode == 0,
            "binary_path": bin_path,
            "version": version,
            "authenticated": a_r.returncode == 0,
            "auth_status": auth_raw,
            "supported_sandbox_modes": ["read-only", "workspace-write"],
            "configured_sandbox_mode": self.sandbox_mode,
            "structured_output_flag": "--json",
            "resume_command": "codex exec resume --json <SESSION_ID> -",
        }

    def build_command(
        self,
        *,
        spec: ExternalAgentTaskSpec,
        staging_dir: Path,
        last_message_file: Path,
    ) -> Tuple[List[str], str]:
        bin_path = self.binary_path()
        if not bin_path:
            raise FileNotFoundError("Codex CLI binary ('codex') not found on PATH.")

        prompt = format_governed_agent_prompt(spec)

        if spec.resume_session_id:
            argv = [
                bin_path,
                "exec",
                "resume",
                "--json",
                "--ignore-user-config",
                "--ignore-rules",
                "-c",
                f'sandbox_mode="{self.sandbox_mode}"',
                "--skip-git-repo-check",
                "-o",
                str(last_message_file),
            ]
            if spec.model_override:
                argv.extend(["-m", spec.model_override])
            argv.extend([spec.resume_session_id, "-"])
            return argv, prompt

        argv = [
            bin_path,
            "exec",
            "--json",
            "--color",
            "never",
            "--ignore-user-config",
            "--ignore-rules",
            "-s",
            self.sandbox_mode,
            "-C",
            str(staging_dir),
            "--skip-git-repo-check",
            "-o",
            str(last_message_file),
        ]
        if spec.model_override:
            argv.extend(["-m", spec.model_override])
        argv.append("-")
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
        ev_type = str(red.get("type") or red.get("event") or "codex_event")
        sid = (
            red.get("thread_id")
            or red.get("session_id")
            or ((red.get("thread") or {}).get("id") if isinstance(red.get("thread"), dict) else None)
        )
        if not sid and isinstance(red.get("payload"), dict):
            sid = red["payload"].get("thread_id") or red["payload"].get("session_id")

        # Extract human-readable summary safely
        summary = ev_type
        if isinstance(red.get("message"), str) and red["message"].strip():
            summary = f"{ev_type}: {red['message'].strip()[:300]}"
        elif isinstance(red.get("error"), dict):
            summary = f"{ev_type}: {str(red['error'].get('message') or red['error'])[:300]}"
        elif isinstance(red.get("item"), dict):
            item = red["item"]
            itext = item.get("text") or item.get("summary") or item.get("type") or ""
            summary = f"{ev_type}: {str(itext)[:300]}"

        serialized = json.dumps(red, sort_keys=True)
        limited, hint = detect_usage_limit_in_text(serialized)
        return ExternalAgentEvent(
            seq=seq,
            timestamp_utc=ts,
            event_type=ev_type,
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
            err = ev.raw_redacted.get("error")
            if isinstance(err, dict):
                code = str(err.get("code") or err.get("type") or "").lower()
                if code in ("usage_limit_reached", "rate_limit_exceeded", "insufficient_quota"):
                    _, hint = detect_usage_limit_in_text(json.dumps(err))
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
            err = ev.raw_redacted.get("error")
            if isinstance(err, dict):
                code = str(err.get("code") or err.get("type") or "").lower()
                if code in (
                    "service_unavailable",
                    "server_error",
                    "internal_server_error",
                    "overloaded_error",
                    "bad_gateway",
                    "gateway_timeout",
                    "authentication_error",
                    "token_expired",
                    "connection_error",
                ):
                    msg = str(err.get("message") or code)
                    return True, redact_incident_text(f"Codex operational error ({code}): {msg}")[:300]
                unavail, reason = detect_operational_unavailability_in_text(json.dumps(err))
                if unavail:
                    return True, reason
            elif ev.event_type in ("turn.failed", "error", "raw_text"):
                unavail, reason = detect_operational_unavailability_in_text(ev.summary)
                if unavail:
                    return True, reason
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
        if last_message_file.exists():
            txt = last_message_file.read_text(encoding="utf-8", errors="replace").strip()
            if txt:
                return txt
        for ev in reversed(events):
            item = ev.raw_redacted.get("item")
            if isinstance(item, dict) and isinstance(item.get("text"), str) and item["text"].strip():
                return item["text"].strip()
            if isinstance(ev.raw_redacted.get("message"), str) and ev.raw_redacted["message"].strip():
                return ev.raw_redacted["message"].strip()
        return ""

    def extract_run_provenance(self, events: Sequence[ExternalAgentEvent]) -> Dict[str, Any]:
        """Only what Codex reported: token usage from `turn.completed`; it does not report its model in --json mode."""
        usage: Optional[Dict[str, Any]] = None
        model = None
        status = None
        for ev in events:
            raw = ev.raw_redacted
            if raw.get("type") == "turn.completed" and isinstance(raw.get("usage"), dict):
                usage = {k: v for k, v in raw["usage"].items() if isinstance(v, (int, float))}
                status = "turn.completed"
            elif raw.get("type") in ("turn.failed", "error"):
                status = str(raw.get("type"))
            if isinstance(raw.get("model"), str) and raw.get("model"):
                model = raw["model"]
        return {"reported_model_id": model, "provider_status": status, "usage": usage or None,
                "billing": "SUBSCRIPTION_QUOTA (no cost reported by the CLI)"}
