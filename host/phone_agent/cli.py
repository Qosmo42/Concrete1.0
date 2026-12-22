"""Portal diagnostics, missions, local control daemon and passive MCP adapter."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from time import monotonic
from typing import Annotated, Literal

import typer
from rich.console import Console
from websockets.exceptions import WebSocketException

from .config import Settings
from .device.adb import AdbShell
from .device.controller import Observation, PhoneController
from .device.protocol import PortalRpcError, Posted
from .device.som import format_semantic_tree
from .device.ws_client import PortalClient

app = typer.Typer(no_args_is_help=True, pretty_exceptions_show_locals=False)
console = Console()
SerialOption = Annotated[
    str | None, typer.Option("--serial", "-s", help="ADB device serial.")
]


@asynccontextmanager
async def _device(serial: str | None) -> AsyncIterator[PhoneController]:
    adb = AdbShell(serial=serial)
    try:
        await adb.setup_forward()
        token = await adb.fetch_portal_token()
        async with PortalClient(token) as client:
            yield PhoneController(client, adb)
    except PortalRpcError as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(1) from exc
    except (OSError, WebSocketException, ValueError, RuntimeError) as exc:
        typer.echo(f"{type(exc).__name__}: {exc}", err=True)
        raise typer.Exit(1) from exc


@app.command()
def ping(serial: SerialOption = None):
    """Verify ADB forwarding, authentication and Portal service status."""

    async def run():
        async with _device(serial) as phone:
            status = await phone.ping()
            typer.echo(status.model_dump_json())

    asyncio.run(run())


@app.command()
def inspect(
    out: Annotated[Path, typer.Option(file_okay=False)], serial: SerialOption = None
):
    """Save the original JPEG, numbered JPEG and semantic tree to --out."""

    async def capture() -> Observation:
        async with _device(serial) as phone:
            return await phone.observe()

    start = monotonic()
    observation = asyncio.run(capture())
    tree = format_semantic_tree(observation.result)
    out.mkdir(parents=True, exist_ok=True)
    (out / "raw.jpg").write_bytes(observation.raw_jpeg)
    (out / "som.jpg").write_bytes(observation.som_jpeg)
    (out / "tree.txt").write_text(tree, encoding="utf-8")
    elapsed_ms = (monotonic() - start) * 1000
    estimated_tokens = (len(tree.encode("utf-8")) + 3) // 4
    console.print(
        f"{out} · {elapsed_ms:.0f} ms · {len(observation.result.nodes)} nodes · "
        f"~{estimated_tokens} tree tokens",
        markup=False,
    )


@app.command("watch-notifs")
def watch_notifs(serial: SerialOption = None):
    """Stream posted notifications as one JSON object per line."""

    async def run():
        async with _device(serial) as phone:
            if not (await phone.ping()).notif_connected:
                raise RuntimeError(
                    "Enable Portal notification access in Android settings"
                )
            async for event in phone.client.events():
                if isinstance(event, Posted):
                    typer.echo(event.model_dump_json())

    asyncio.run(run())


@app.command("input")
def input_text(
    text: Annotated[str, typer.Option()],
    node: Annotated[int | None, typer.Option(min=1)] = None,
    clear: Annotated[bool, typer.Option("--clear")] = False,
    serial: SerialOption = None,
):
    """Type into the focused field or a node in a fresh snapshot."""

    async def run():
        async with _device(serial) as phone:
            snapshot_id = None
            if node is not None:
                observation = await phone.observe(include_screenshot=False)
                snapshot_id = observation.result.snapshot_id
            result, idle = await phone.input_text(text, snapshot_id, node, clear=clear)
            typer.echo(
                f"{result.method} · settled={idle.settled} ({idle.elapsed_ms} ms)"
            )

    asyncio.run(run())


@app.command("run")
def run_goal(
    goal: str,
    serial: SerialOption = None,
    max_steps: Annotated[int | None, typer.Option(min=1)] = None,
):
    """Run one foreground mission and stream model output and device steps."""
    from .daemon.errors import DeviceOffline
    from .daemon.runtime import PhoneAgentRuntime

    if not goal.strip():
        raise typer.BadParameter("Goal must not be blank")
    settings = Settings.from_env()
    if serial:
        settings.device_serial = serial

    async def mission():
        runtime = PhoneAgentRuntime(settings)
        try:
            await runtime.start()
            with runtime.bus.subscribe() as queue:
                run = runtime.submit(goal, "cli", max_steps)
                while True:
                    event = await queue.get()
                    data = event["data"]
                    if event["type"] == "run.finished" and data["id"] == run.id:
                        typer.echo(
                            f"\n{run.id} · {data['status']} · {data['final_summary']}"
                        )
                        if data["status"] in {"failed", "cancelled"}:
                            raise typer.Exit(1)
                        return
                    if not data or data.get("run_id") != run.id:
                        continue
                    if event["type"] == "run.reasoning_delta":
                        typer.echo(data["text"], nl=False)
                    elif event["type"] == "run.step":
                        typer.echo(f"\n[{data['step_no']}] {data['tool_calls_json']}")
                    elif event["type"] == "approval.created":
                        typer.echo(f"\n{data['id']} · {data['reason']}")
        except DeviceOffline as exc:
            typer.echo(str(exc), err=True)
            raise typer.Exit(1) from exc
        finally:
            await runtime.close()

    asyncio.run(mission())


@app.command()
def daemon(
    serial: SerialOption = None,
    host: Annotated[str | None, typer.Option()] = None,
    port: Annotated[int | None, typer.Option(min=1, max=65535)] = None,
    no_device: Annotated[bool, typer.Option("--no-device")] = False,
):
    """Serve Mission Control and the local API (default 127.0.0.1:18780)."""
    import uvicorn

    from .daemon.runtime import PhoneAgentRuntime
    from .web.app import create_app

    settings = Settings.from_env()
    if serial:
        settings.device_serial = serial
    if host:
        settings.daemon_host = host
    if port:
        settings.daemon_port = port
    runtime = PhoneAgentRuntime(settings, no_device=no_device)
    uvicorn.run(
        create_app(runtime), host=settings.daemon_host, port=settings.daemon_port
    )


@app.command()
def mcp(
    daemon_url: Annotated[str, typer.Option()] = "http://127.0.0.1:18780",
    transport: Annotated[Literal["stdio", "streamable-http"], typer.Option()] = "stdio",
    host: Annotated[str, typer.Option()] = "127.0.0.1",
    port: Annotated[int, typer.Option(min=1, max=65535)] = 18781,
):
    """Expose the nine passive tools backed by a running local daemon."""
    from .mcp.server import create_server

    create_server(daemon_url, host, port).run(transport=transport)
