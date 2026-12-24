"""OpenCode — AGENTS.md, agents, commands, MCP in opencode.json."""
from pathlib import Path

from ..plan import BlockOp, FileOp, JsonOp
from .base import Target, shared_context


class OpenCode(Target):
    name, title = "opencode", "OpenCode"
    native_agents = native_commands = True

    def ops(self, vault, scope, root):
        base = Path.home() / ".config" / "opencode" if scope == "global" else root / ".opencode"
        ctx = base / "AGENTS.md" if scope == "global" else root / "AGENTS.md"
        cfg = base / "opencode.json" if scope == "global" else root / "opencode.json"
        ops = [BlockOp(ctx, self.context(vault) if scope == "global" else shared_context(vault))]
        for a in vault.agents:
            ops.append(FileOp(base / "agent" / f"{a.name}.md",
                              self.agent_md(a, ("description", "model", "temperature"), {"mode": "subagent"},
                                            tools=self.map_tools(a.tools, "opencode"), tools_as="map")))
        for c in vault.commands:
            ops.append(FileOp(base / "command" / f"{c.name}.md", self.command_md(c, ("description", "agent", "model"))))
        servers = {}
        for s in vault.for_target(self.name):
            if s.remote:
                d = {"type": "remote", "url": self.env_refs(s.url, "{{env:{var}}}"), "enabled": True}
                if s.headers:
                    d["headers"] = {k: self.env_refs(v, "{{env:{var}}}") for k, v in s.headers.items()}
            else:
                d = {"type": "local", "command": [s.command, *[self.env_refs(a, "{{env:{var}}}") for a in s.args]], "enabled": True}
                if s.env:
                    d["environment"] = {k: self.env_refs(v, "{{env:{var}}}") for k, v in s.env.items()}
            servers[s.name] = d
        if servers:
            ops.append(JsonOp(cfg, "mcp", servers))
        return ops, []
