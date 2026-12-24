"""Google Gemini CLI — GEMINI.md, custom commands (TOML), MCP in settings.json."""
from pathlib import Path

from ..plan import BlockOp, FileOp, JsonOp
from .base import Target


def _toml_multiline(s: str) -> str:
    return '"""\n' + s.replace("\\", "\\\\").replace('"""', '\\"\\"\\"') + '\n"""'


class Gemini(Target):
    name, title = "gemini", "Gemini CLI"
    native_commands = True

    def ops(self, vault, scope, root):
        base = Path.home() / ".gemini" if scope == "global" else root / ".gemini"
        ctx = base / "GEMINI.md" if scope == "global" else root / "GEMINI.md"
        ops = [BlockOp(ctx, self.context(vault))]
        for c in vault.commands:
            desc = c.description.replace('"', "'")
            body = c.body.strip().replace("$ARGUMENTS", "{{args}}")
            ops.append(FileOp(base / "commands" / f"{c.name}.toml", f'description = "{desc}"\nprompt = {_toml_multiline(body)}\n'))
        servers = {s.name: self.mcp_json(s, remote_key="httpUrl") for s in vault.for_target(self.name)}
        if servers:
            ops.append(JsonOp(base / "settings.json", "mcpServers", servers))
        return ops, []
