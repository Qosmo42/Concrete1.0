"""GitHub Copilot in VS Code — copilot-instructions.md, skills, custom agents, prompt files, .vscode/mcp.json."""
from ..plan import BlockOp, FileOp, JsonOp
from .base import Target


class Copilot(Target):
    name, title = "copilot", "GitHub Copilot (VS Code)"
    scopes = ("project",)
    native_skills = native_agents = native_commands = True

    def ops(self, vault, scope, root):
        gh = root / ".github"
        ops = [BlockOp(gh / "copilot-instructions.md", self.context(vault))]
        for s in vault.skills:
            ops += self.skill_files(s, gh / "skills" / s.name)
        for a in vault.agents:
            ops.append(FileOp(gh / "agents" / f"{a.name}.agent.md",
                              self.agent_md(a, ("description",), tools=self.map_tools(a.tools, "copilot"))))
        for c in vault.commands:
            ops.append(FileOp(gh / "prompts" / f"{c.name}.prompt.md",
                              self.command_md(c, ("description",), {"mode": "agent"}, args_token="${input:args}")))
        servers = {s.name: self.mcp_json(s, fmt="${{env:{var}}}", type_field=True) for s in vault.for_target(self.name)}
        if servers:
            ops.append(JsonOp(root / ".vscode" / "mcp.json", "servers", servers))
        return ops, []
