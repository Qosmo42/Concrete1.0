"""Claude Code — CLAUDE.md, skills, sub-agents, slash commands, MCP (~/.claude.json or .mcp.json)."""
from pathlib import Path

from ..plan import BlockOp, FileOp, JsonOp
from .base import Target


class Claude(Target):
    name, title = "claude", "Claude Code"
    native_skills = native_agents = native_commands = True

    def ops(self, vault, scope, root):
        base = Path.home() / ".claude" if scope == "global" else root / ".claude"
        ctx = Path.home() / ".claude" / "CLAUDE.md" if scope == "global" else root / "CLAUDE.md"
        ops = [BlockOp(ctx, self.context(vault))]
        for s in vault.skills:
            ops += self.skill_files(s, base / "skills" / s.name)
        for a in vault.agents:
            ops.append(FileOp(base / "agents" / f"{a.name}.md",
                              self.agent_md(a, ("name", "description", "model", "color"), tools=self.map_tools(a.tools, "claude"), tools_as="csv")))
        for c in vault.commands:
            ops.append(FileOp(base / "commands" / f"{c.name}.md", self.command_md(c, ("description", "argument-hint", "allowed-tools", "model"))))
        servers = {s.name: self.mcp_json(s, type_field=True) for s in vault.for_target(self.name)}
        if servers:
            mcp = Path.home() / ".claude.json" if scope == "global" else root / ".mcp.json"
            ops.append(JsonOp(mcp, "mcpServers", servers))
        return ops, []
