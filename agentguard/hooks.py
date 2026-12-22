"""Agent hook integration (Claude Code PreToolUse config and payload handler)."""

from __future__ import annotations

import json
from typing import Any

from agentguard.checker import CheckResult


def generate_claude_code_config(command: str = "agentguard hook claude-code") -> dict[str, Any]:
    """Generate a Claude Code PreToolUse hook snippet for ``.claude/settings.json``."""
    return {
        "hooks": {
            "PreToolUse": [
                {
                    "matcher": "Bash",
                    "hooks": [
                        {
                            "type": "command",
                            "command": command,
                        }
                    ],
                }
            ]
        }
    }


def extract_command_from_payload(payload: dict[str, Any]) -> str:
    """Extract the shell command string from a Claude Code / Codex hook JSON payload."""
    tool_input = payload.get("tool_input")
    if isinstance(tool_input, dict):
        cmd = tool_input.get("command")
        if isinstance(cmd, str):
            return cmd
    cmd = payload.get("command")
    if isinstance(cmd, str):
        return cmd
    return ""


def build_hook_response(result: CheckResult) -> dict[str, Any]:
    """Translate an Agentguard CheckResult into Claude Code PreToolUse JSON output.

    Note: When allowed, return an empty object so we do not bypass the agent's
    own built-in safety prompts or permission checks.
    """
    if result.decision == "block":
        reason = result.reason
        if result.suggestion:
            reason = f"{reason} Suggestion: {result.suggestion}"
        return {
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": f"[Agentguard:{result.rule_id}] {reason}",
            }
        }
    if result.decision == "ask":
        return {
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "ask",
                "permissionDecisionReason": f"[Agentguard:{result.rule_id}] {result.reason}",
            }
        }
    return {}


def parse_hook_stdin(raw: str) -> dict[str, Any]:
    """Safely parse JSON received on stdin from an agent hook."""
    text = raw.strip()
    if not text:
        return {}
    data = json.loads(text)
    if not isinstance(data, dict):
        raise ValueError("Hook payload must be a JSON object.")
    return data
