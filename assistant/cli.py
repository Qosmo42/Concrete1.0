"""Interactive Rich CLI for the Local Windows AI Assistant."""

from __future__ import annotations

import asyncio
import json
from typing import Any, Dict

from prompt_toolkit import PromptSession
from rich.console import Console
from rich.markdown import Markdown
from rich.panel import Panel
from rich.table import Table

from assistant.agent import LocalAIAgent
from assistant.config import load_config

console = Console()


async def main() -> None:
    config = load_config()
    agent = LocalAIAgent(config)
    session = PromptSession()

    console.print(
        Panel.fit(
            f"[bold cyan]Nexus Local AI Assistant[/bold cyan]\n"
            f"Model: [green]{config.ollama.model}[/green] @ [dim]{config.ollama.host}[/dim]\n"
            f"Safety Confirmations: [yellow]{'ON' if config.safety.confirm_sensitive_actions else 'OFF'}[/yellow]\n"
            f"Type [bold]/help[/bold] for commands or [bold]/exit[/bold] to quit.",
            border_style="cyan",
        )
    )

    async def on_event(ev: Dict[str, Any]) -> None:
        etype = ev.get("type")
        if etype == "thinking":
            console.print(f"[dim]Thinking (step {ev['step']})...[/dim]")
        elif etype == "tool_call":
            args_str = json.dumps(ev.get("args", {}), indent=2)
            console.print(
                Panel(f"[bold yellow]{ev['tool']}[/bold yellow]\n{args_str}", title="Tool Call", border_style="yellow")
            )
        elif etype == "tool_result":
            console.print(
                Panel(ev.get("result", ""), title=f"Result: {ev.get('tool')}", border_style="blue")
            )
        elif etype == "error":
            console.print(f"[bold red]Error:[/bold red] {ev.get('message')}")

    async def confirm_cb(tool_name: str, args: Dict[str, Any], reason: str) -> bool:
        console.print(
            Panel(
                f"[bold red]Sensitive Action Confirmation[/bold red]\n"
                f"Tool: [yellow]{tool_name}[/yellow]\n"
                f"Reason: {reason}\n"
                f"Arguments:\n{json.dumps(args, indent=2)}",
                border_style="red",
            )
        )
        ans = (await session.prompt_async("Approve? [y]es / [n]o / [a]lways for this tool: ")).strip().lower()
        if ans == "a":
            agent.safety.allow_always(tool_name)
            return True
        return ans in {"y", "yes"}

    while True:
        try:
            user_input = (await session.prompt_async("\nYou > ")).strip()
        except (EOFError, KeyboardInterrupt):
            console.print("\n[dim]Goodbye![/dim]")
            break

        if not user_input:
            continue
        if user_input in {"/exit", "/quit"}:
            console.print("[dim]Goodbye![/dim]")
            break
        if user_input == "/reset":
            agent.reset_history()
            console.print("[green]Conversation history cleared.[/green]")
            continue
        if user_input == "/tools":
            table = Table(title="Registered Automation Tools")
            table.add_column("Tool", style="cyan")
            table.add_column("Description")
            for t in agent.registry.get_ollama_tools():
                fn = t["function"]
                table.add_row(fn["name"], fn["description"])
            console.print(table)
            continue
        if user_input == "/help":
            console.print(
                "Commands:\n"
                "  /tools  - List all automation tools\n"
                "  /reset  - Clear conversation memory\n"
                "  /exit   - Quit the assistant"
            )
            continue

        reply = await agent.run_turn(user_input, on_event=on_event, confirm_cb=confirm_cb)
        console.print(Panel(Markdown(reply), title="Nexus", border_style="green"))


if __name__ == "__main__":
    asyncio.run(main())
