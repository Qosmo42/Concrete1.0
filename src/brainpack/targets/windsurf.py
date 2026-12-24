"""Windsurf — global rules / workspace rules, workflows, MCP."""
from pathlib import Path

from ..plan import BlockOp, FileOp, JsonOp
from ..vault import join_frontmatter
from .base import Target


class Windsurf(Target):
    name, title = "windsurf", "Windsurf"
    native_commands = True
    context_limit = 6000  # global_rules.md limit

    def ops(self, vault, scope, root):
        ops, notes = [], []
        if scope == "global":
            ctx = self.context(vault)
            ops.append(BlockOp(Path.home() / ".codeium" / "windsurf" / "memories" / "global_rules.md", ctx))
            if "truncated" in ctx[-200:]:
                notes.append("Windsurf global rules are limited to 6000 characters: context was truncated.")
        else:
            self.context_limit = 12000
            ops.append(FileOp(root / ".windsurf" / "rules" / "brainpack.md",
                              join_frontmatter({"trigger": "always_on"}, self.context(vault))))
            for c in vault.commands:
                ops.append(FileOp(root / ".windsurf" / "workflows" / f"{c.name}.md",
                                  join_frontmatter({"description": c.description}, c.body)))
        servers = {s.name: self.mcp_json(s, fmt="${{env:{var}}}", remote_key="serverUrl") for s in vault.for_target(self.name)}
        if servers:
            ops.append(JsonOp(Path.home() / ".codeium" / "windsurf" / "mcp_config.json", "mcpServers", servers))
        return ops, notes
