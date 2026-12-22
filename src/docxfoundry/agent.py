"""One stdio tool, with the same contract as docxfoundry call."""

import json
import sys
from pathlib import Path

from .operations import workspace


def configuration(root: Path, allow_conversion: tuple[str, ...]):
    from importlib.util import find_spec

    if not find_spec("mcp"):
        raise RuntimeError("Install the agent extra with uv sync --locked --extra agent")
    args = ["-I", "-m", "docxfoundry", "mcp", "--root", str(root.resolve())]
    for mode in allow_conversion:
        args.extend(["--allow-conversion", mode])
    return dict(mcpServers={"docxfoundry": dict(command=sys.executable, args=args)})


def serve(root: Path, allow_conversion: tuple[str, ...] = ()):
    try:
        import anyio
        from mcp import types
        from mcp.server import Server
        from mcp.server.stdio import stdio_server
    except ImportError as exc:
        raise RuntimeError("Install the agent extra with uv sync --locked --extra agent") from exc
    api = workspace(root, allow_conversion)
    server = Server("DocxFoundry")

    @server.list_tools()
    async def tools() -> list[types.Tool]:
        return [
            types.Tool(
                name="docxfoundry",
                description=(
                    "Read, compare, edit, convert and audit DOCX, Markdown and PDF. Use workspace-relative paths. "
                    'Call {} for actions, {"action":"help","params":{"action":"read"}} for a schema. '
                    "Use batch for linked steps. Preview changes before writing a new file."
                ),
                inputSchema=api.schema(),
            )
        ]

    @server.call_tool(validate_input=False)
    async def call(name: str, arguments: dict):
        if name != "docxfoundry":
            raise ValueError("Use docxfoundry")
        data = await anyio.to_thread.run_sync(api.execute, arguments)
        content: list[types.ContentBlock] = []

        def images(result: dict):
            if result.get("mime") == "image/png" and "image" in result:
                content.append(
                    types.ImageContent(type="image", data=result.pop("image"), mimeType=result["mime"])
                )
                result["image_index"] = len(content) - 1
            for item in result.get("results", []):
                images(item)

        images(data)
        content.insert(
            0,
            types.TextContent(
                type="text", text=json.dumps(data, ensure_ascii=False, separators=(",", ":"))
            ),
        )
        return types.CallToolResult(content=content, structuredContent=data, isError="error" in data)

    async def run():
        async with stdio_server() as (reader, writer):
            await server.run(reader, writer, server.create_initialization_options())

    anyio.run(run)
