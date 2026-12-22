"""Safety classification and confirmation guardrails for tool execution."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Any, Awaitable, Callable, Dict, Optional

from assistant.config import SafetyConfig


class RiskLevel(str, Enum):
    SAFE = "safe"          # Read-only or harmless inspection
    SENSITIVE = "sensitive"  # Modifies files, runs commands, sends messages, controls UI
    BLOCKED = "blocked"    # Explicitly forbidden destructive patterns


# Tools that only read/inspect state and do not mutate the system
READ_ONLY_TOOLS = {
    "list_directory",
    "read_file",
    "search_files",
    "get_system_status",
    "list_processes",
    "list_open_windows",
    "take_screenshot",
    "web_navigate_and_extract",
    "web_screenshot",
    "git_status_and_diff",
    "search_code_in_repo",
    "read_recent_emails",
}


@dataclass
class SafetyDecision:
    risk: RiskLevel
    reason: str
    requires_confirmation: bool


ConfirmationCallback = Callable[[str, Dict[str, Any], str], Awaitable[bool]]


class SafetyGuard:
    """Evaluates tool calls against safety rules and prompts for confirmation if needed."""

    def __init__(self, config: SafetyConfig):
        self.config = config
        self._always_allow_tools: set[str] = set()

    def allow_always(self, tool_name: str) -> None:
        self._always_allow_tools.add(tool_name)

    def evaluate(self, tool_name: str, args: Dict[str, Any]) -> SafetyDecision:
        # Check blocked command patterns for shell/script execution
        if tool_name in {"run_powershell", "run_tests_or_linter"}:
            cmd = str(args.get("command", "")).lower()
            for pattern in self.config.blocked_command_patterns:
                if pattern.lower() in cmd:
                    return SafetyDecision(
                        risk=RiskLevel.BLOCKED,
                        reason=f"Blocked dangerous command pattern: '{pattern}'",
                        requires_confirmation=False,
                    )

        if tool_name in READ_ONLY_TOOLS:
            return SafetyDecision(
                risk=RiskLevel.SAFE,
                reason="Read-only inspection tool",
                requires_confirmation=False,
            )

        if not self.config.confirm_sensitive_actions or tool_name in self._always_allow_tools:
            return SafetyDecision(
                risk=RiskLevel.SENSITIVE,
                reason="Sensitive action auto-approved by configuration/session",
                requires_confirmation=False,
            )

        return SafetyDecision(
            risk=RiskLevel.SENSITIVE,
            reason=f"Action '{tool_name}' can modify your system or send external data",
            requires_confirmation=True,
        )
