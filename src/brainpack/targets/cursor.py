"""Cursor — project rules (.mdc; skills become agent-requested rules), commands, MCP."""
from pathlib import Path

from ..plan import FileOp, JsonOp
from ..vault import join_frontmatter
from .base import Target


class Cursor(Target):
    name, title = "cursor", "Cursor"
    native_skills = native_commands = True  # skills → agent-requested rules

    def ops(self, vault, scope, root):
        ops, notes = [], []
        servers = {s.name: self.mcp_json(s, fmt="${{env:{var}}}") for s in vault.for_target(self.name)}
        if scope == "global":
            if servers:
                ops.append(JsonOp(Path.home() / ".cursor" / "mcp.json", "mcpServers", servers))
            notes.append("Cursor keeps global rules in Settings → Rules; run `brainpack sync --project <repo>` for rules, "
                         "or paste the output of `brainpack show context --target cursor`.")
            return ops, notes
        rules = root / ".cursor" / "rules"
        ops.append(FileOp(rules / "brainpack.mdc", join_frontmatter(
            {"description": "Who I am and how to work with me (brainpack)", "alwaysApply": True}, self.context(vault))))
        for s in vault.skills:
            body = s.body + f"\n\nSupporting files for this skill: `{s.path}`\n"
            ops.append(FileOp(rules / f"skill-{s.name}.mdc", join_frontmatter({"description": s.description, "alwaysApply": False}, body)))
        for c in vault.commands:
            ops.append(FileOp(root / ".cursor" / "commands" / f"{c.name}.md", c.body.lstrip()))
        if servers:
            ops.append(JsonOp(root / ".cursor" / "mcp.json", "mcpServers", servers))
        return ops, notes
