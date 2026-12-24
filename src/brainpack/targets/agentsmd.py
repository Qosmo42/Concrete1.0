"""AGENTS.md — the cross-tool convention read by many coding agents. Project scope only."""
from ..plan import BlockOp
from .base import Target, shared_context


class AgentsMd(Target):
    name, title = "agents-md", "AGENTS.md (any agent)"
    scopes = ("project",)

    def ops(self, vault, scope, root):
        return [BlockOp(root / "AGENTS.md", shared_context(vault))], []
