"""Command-line interface for Agentguard."""

from __future__ import annotations

import json
import os
import shlex
import shutil
import subprocess
import sys
from pathlib import Path

import typer
import uvicorn
from rich.console import Console

from agentguard import __version__
from agentguard.checker import CheckResult, check_command
from agentguard.hooks import (
    build_hook_response,
    extract_command_from_payload,
    generate_claude_code_config,
    parse_hook_stdin,
)
from agentguard.logger import AuditLogger
from agentguard.rules import default_rules_path, load_rules

app = typer.Typer(
    name="agentguard",
    help="A small local safety guard and audit log for AI coding agents.",
    no_args_is_help=True,
)
hook_app = typer.Typer(help="Integrate Agentguard with AI coding agent hooks.")
app.add_typer(hook_app, name="hook")

console = Console()
err_console = Console(stderr=True)


def _find_rules_file(rules_path: Path | None) -> Path | None:
    if rules_path is not None:
        return rules_path
    local_rules = Path.cwd() / "agentguard.yaml"
    if local_rules.exists():
        return local_rules
    home_rules = Path.home() / ".agentguard" / "rules.yaml"
    if home_rules.exists():
        return home_rules
    return None


def _print_result(result: CheckResult) -> None:
    if result.decision == "block":
        console.print(f"[bold red]BLOCKED[/bold red] ({result.rule_id}): {result.reason}")
        if result.suggestion:
            console.print(f"[dim]Fix:[/dim] {result.suggestion}")
    elif result.decision == "ask":
        console.print(f"[bold yellow]ASK[/bold yellow] ({result.rule_id}): {result.reason}")
        if result.suggestion:
            console.print(f"[dim]Tip:[/dim] {result.suggestion}")
    else:
        console.print(f"[bold green]ALLOW[/bold green]: {result.reason}")


@app.command()
def version() -> None:
    """Show the Agentguard version."""
    console.print(f"agentguard {__version__}")


@app.command()
def init(
    output: Path = typer.Option(
        Path("agentguard.yaml"),
        "--output",
        "-o",
        help="Where to write the starter rules file.",
    ),
    force: bool = typer.Option(
        False,
        "--force",
        "-f",
        help="Overwrite the rules file if it already exists.",
    ),
) -> None:
    """Create a starter YAML rules file and print agent setup instructions."""
    if output.exists() and not force:
        err_console.print(
            f"[yellow]File already exists:[/yellow] {output} (use --force to overwrite)"
        )
        raise typer.Exit(code=1)

    output.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(default_rules_path(), output)
    console.print(f"[bold green]Created rules file:[/bold green] {output}")
    console.print("\nNext steps:")
    console.print('  1. Dry-run a check:  [cyan]agentguard check "rm -rf ~"[/cyan]')
    console.print("  2. Wrap any agent:   [cyan]agentguard run -- ls -la[/cyan]")
    console.print("  3. Claude Code hook: [cyan]agentguard hook claude-code-config[/cyan]")
    console.print("  4. Replay dashboard: [cyan]agentguard dashboard[/cyan]")


@app.command()
def check(
    command: str = typer.Argument(..., help="Shell command string to check without running it."),
    rules_path: Path | None = typer.Option(
        None,
        "--rules",
        "-r",
        help="Path to a YAML rules file.",
    ),
    log: bool = typer.Option(
        True,
        "--log/--no-log",
        help="Record this dry-run check in the audit log.",
    ),
) -> None:
    """Dry-run a command against Agentguard rules without executing it."""
    selected_rules = _find_rules_file(rules_path)
    rules = load_rules(selected_rules)
    result = check_command(command, rules=rules)

    if log:
        AuditLogger().log(
            command=command,
            decision=result.decision,
            rule_id=result.rule_id,
            rule_name=result.rule_name,
            reason=result.reason,
            cwd=os.getcwd(),
            user_answer="dry-run",
            source="check",
        )

    _print_result(result)
    if result.decision == "block":
        raise typer.Exit(code=2)
    if result.decision == "ask":
        raise typer.Exit(code=3)


@app.command(context_settings={"allow_extra_args": True, "ignore_unknown_options": True})
def run(
    ctx: typer.Context,
    rules_path: Path | None = typer.Option(
        None,
        "--rules",
        "-r",
        help="Path to a YAML rules file.",
    ),
    session: str | None = typer.Option(
        None,
        "--session",
        "-s",
        help="Optional session ID for grouping entries in the dashboard.",
    ),
) -> None:
    """Check and run a command (usage: agentguard run -- <command>)."""
    cmd_parts = ctx.args
    if not cmd_parts:
        err_console.print("[red]Error:[/red] Provide a command after `--`.")
        raise typer.Exit(code=1)

    command_str = " ".join(shlex.quote(part) if " " in part else part for part in cmd_parts)
    selected_rules = _find_rules_file(rules_path)
    rules = load_rules(selected_rules)
    result = check_command(command_str, rules=rules)
    logger = AuditLogger()

    if result.decision == "block":
        _print_result(result)
        logger.log(
            command=command_str,
            decision="block",
            rule_id=result.rule_id,
            rule_name=result.rule_name,
            reason=result.reason,
            cwd=os.getcwd(),
            user_answer="blocked",
            session_id=session,
            source="run",
        )
        raise typer.Exit(code=2)

    user_answer = "auto-allowed"
    if result.decision == "ask":
        _print_result(result)
        approved = typer.confirm("Run this command anyway?", default=False)
        user_answer = "yes" if approved else "no"
        if not approved:
            logger.log(
                command=command_str,
                decision="ask",
                rule_id=result.rule_id,
                rule_name=result.rule_name,
                reason=result.reason,
                cwd=os.getcwd(),
                user_answer="no",
                session_id=session,
                source="run",
            )
            console.print("[yellow]Aborted by user.[/yellow]")
            raise typer.Exit(code=3)

    logger.log(
        command=command_str,
        decision=result.decision,
        rule_id=result.rule_id,
        rule_name=result.rule_name,
        reason=result.reason,
        cwd=os.getcwd(),
        user_answer=user_answer,
        session_id=session,
        source="run",
    )

    completed = subprocess.run(cmd_parts, shell=False)
    raise typer.Exit(code=completed.returncode)


@hook_app.command("claude-code-config")
def claude_code_config(
    command: str = typer.Option(
        "agentguard hook claude-code",
        "--command",
        help="Command invoked by Claude Code's PreToolUse hook.",
    ),
) -> None:
    """Print the JSON hook config for Claude Code (.claude/settings.json)."""
    config = generate_claude_code_config(command=command)
    typer.echo(json.dumps(config, indent=2))


@hook_app.command("claude-code")
def claude_code_hook(
    rules_path: Path | None = typer.Option(
        None,
        "--rules",
        "-r",
        help="Path to a YAML rules file.",
    ),
) -> None:
    """Read a Claude Code PreToolUse JSON payload from stdin and emit a decision."""
    raw = sys.stdin.read()
    try:
        payload = parse_hook_stdin(raw)
    except Exception as exc:
        err_console.print(f"[red]Agentguard hook error:[/red] {exc}")
        raise typer.Exit(code=1)

    command = extract_command_from_payload(payload)
    if not command:
        typer.echo("{}")
        return

    selected_rules = _find_rules_file(rules_path)
    rules = load_rules(selected_rules)
    result = check_command(command, rules=rules)

    AuditLogger().log(
        command=command,
        decision=result.decision,
        rule_id=result.rule_id,
        rule_name=result.rule_name,
        reason=result.reason,
        cwd=payload.get("cwd") or os.getcwd(),
        user_answer=f"hook:{result.decision}",
        session_id=payload.get("session_id"),
        source="claude-code-hook",
    )

    response = build_hook_response(result)
    typer.echo(json.dumps(response))


@app.command()
def dashboard(
    host: str = typer.Option("127.0.0.1", "--host", help="Bind host."),
    port: int = typer.Option(8765, "--port", "-p", help="Bind port."),
) -> None:
    """Start the local read-only replay dashboard."""
    from agentguard.dashboard.server import create_app

    console.print(f"[bold teal]Agentguard dashboard:[/bold teal] http://{host}:{port}")
    console.print("[dim]Press Ctrl+C to stop.[/dim]")
    uvicorn.run(create_app(), host=host, port=port, log_level="warning")


@app.command("export")
def export_logs(
    output: Path = typer.Argument(
        Path("agentguard-audit.jsonl"),
        help="Output JSON Lines (.jsonl) file path.",
    ),
    limit: int = typer.Option(10_000, "--limit", "-n", help="Max entries to export."),
) -> None:
    """Export the SQLite audit log to a JSON Lines (.jsonl) file."""
    count = AuditLogger().export_jsonl(output, limit=limit)
    console.print(f"[bold green]Exported {count} entries[/bold green] to {output}")


@app.command()
def stats() -> None:
    """Print summary counts from the local audit log."""
    counts = AuditLogger().stats()
    console.print(
        f"Total: [bold]{counts['total']}[/bold] | "
        f"[green]Allow: {counts['allow']}[/green] | "
        f"[yellow]Ask: {counts['ask']}[/yellow] | "
        f"[red]Block: {counts['block']}[/red]"
    )
