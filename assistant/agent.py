"""Core Ollama tool-calling AI assistant agent."""

from __future__ import annotations

import json
import platform
from datetime import datetime
from typing import Any, Awaitable, Callable, Dict, List, Optional

import ollama

from assistant.config import AppConfig
from assistant.safety import ConfirmationCallback, RiskLevel, SafetyGuard
from assistant.tools import ToolRegistry


EventCallback = Callable[[Dict[str, Any]], Awaitable[None]]


SYSTEM_PROMPT_TEMPLATE = """You are JARVIS (Just A Rather Very Intelligent System), the user's personal, 100% local AI automation assistant running on their {os_name} computer.
Current local date/time: {now}

Your job is to help automate the user's work safely and accurately using the tools available to you:
- File management: list, read, write, move, copy, delete, search, and batch-organize folders.
- Windows system & shell: run PowerShell commands, inspect CPU/RAM/disk/processes, schedule Windows tasks.
- Desktop & UI automation: open applications, list/focus windows, take screenshots, click, type, press hotkeys.
- Browser & web automation: navigate to URLs, extract page text/links, fill & submit web forms, take web screenshots.
- Coding & Git: inspect git status/diff, search code, run tests/linters, commit and push changes.
- Email & Messaging: read recent emails (IMAP), send emails (SMTP), send Windows toast notifications or webhooks.

Rules:
1. Always inspect before making destructive changes (e.g., list directory before organizing or deleting).
2. Be concise, sharp, and natural (suitable for being spoken aloud like JARVIS). Address the user respectfully.
3. Never invent file paths, command outputs, or email contents—only report what tools actually returned.
4. If a tool is blocked or denied by the user, respect that and suggest a safe alternative.
"""


class LocalAIAgent:
    """Conversational tool-calling agent backed by local Ollama."""

    def __init__(
        self,
        config: AppConfig,
        registry: Optional[ToolRegistry] = None,
        safety: Optional[SafetyGuard] = None,
        client: Optional[ollama.Client] = None,
    ):
        self.config = config
        self.registry = registry or ToolRegistry(config)
        self.safety = safety or SafetyGuard(config.safety)
        self.client = client or ollama.Client(host=config.ollama.host)
        self.history: List[Dict[str, Any]] = []
        self._init_system_prompt()

    def _init_system_prompt(self) -> None:
        sys_prompt = SYSTEM_PROMPT_TEMPLATE.format(
            os_name=platform.system(),
            now=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        )
        self.history = [{"role": "system", "content": sys_prompt}]

    def reset_history(self) -> None:
        self._init_system_prompt()

    async def run_turn(
        self,
        user_message: str,
        on_event: Optional[EventCallback] = None,
        confirm_cb: Optional[ConfirmationCallback] = None,
    ) -> str:
        """Process a user message through the Ollama tool-calling loop."""
        self.history.append({"role": "user", "content": user_message})
        tools_schema = self.registry.get_ollama_tools()

        for step in range(self.config.ollama.max_steps):
            if on_event:
                await on_event({"type": "thinking", "step": step + 1, "model": self.config.ollama.model})

            try:
                response = self.client.chat(
                    model=self.config.ollama.model,
                    messages=self.history,
                    tools=tools_schema,
                    options={"temperature": self.config.ollama.temperature},
                )
            except Exception as exc:
                err_msg = (
                    f"Failed to communicate with local Ollama at {self.config.ollama.host} "
                    f"(model={self.config.ollama.model}): {exc}\n"
                    f"Make sure Ollama is running (`ollama serve`) and the model is pulled "
                    f"(`ollama pull {self.config.ollama.model}`)."
                )
                if on_event:
                    await on_event({"type": "error", "message": err_msg})
                return err_msg

            message = response.get("message", {}) if isinstance(response, dict) else response.message
            content = (message.get("content") if isinstance(message, dict) else message.content) or ""
            tool_calls = (message.get("tool_calls") if isinstance(message, dict) else message.tool_calls) or []

            assistant_msg: Dict[str, Any] = {"role": "assistant", "content": content}
            if tool_calls:
                assistant_msg["tool_calls"] = [
                    tc if isinstance(tc, dict) else tc.model_dump() for tc in tool_calls
                ]
            self.history.append(assistant_msg)

            if not tool_calls:
                if on_event:
                    await on_event({"type": "response", "content": content})
                return content

            # Execute each requested tool call
            for tc in tool_calls:
                fn = tc.get("function", {}) if isinstance(tc, dict) else tc.function
                tool_name = fn.get("name") if isinstance(fn, dict) else fn.name
                raw_args = fn.get("arguments") if isinstance(fn, dict) else fn.arguments
                if isinstance(raw_args, str):
                    try:
                        args = json.loads(raw_args)
                    except json.JSONDecodeError:
                        args = {}
                else:
                    args = dict(raw_args or {})

                if on_event:
                    await on_event({"type": "tool_call", "tool": tool_name, "args": args})

                decision = self.safety.evaluate(tool_name, args)
                if decision.risk == RiskLevel.BLOCKED:
                    result_str = f"BLOCKED: {decision.reason}"
                elif decision.requires_confirmation:
                    approved = False
                    if confirm_cb is not None:
                        approved = await confirm_cb(tool_name, args, decision.reason)
                    if not approved:
                        result_str = "CANCELLED_BY_USER: The user declined to execute this sensitive action."
                    else:
                        result_str = await self.registry.execute(tool_name, args)
                else:
                    result_str = await self.registry.execute(tool_name, args)

                if on_event:
                    await on_event({
                        "type": "tool_result",
                        "tool": tool_name,
                        "result": result_str[:2000],
                    })

                self.history.append({
                    "role": "tool",
                    "content": result_str,
                })

        final_msg = "Reached maximum reasoning steps for this request. Please break it into smaller tasks."
        if on_event:
            await on_event({"type": "response", "content": final_msg})
        return final_msg
