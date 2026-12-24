"""Target registry. Adding a tool = one module with a Target subclass, registered here."""
from .agentsmd import AgentsMd
from .claude import Claude
from .codex import Codex
from .copilot import Copilot
from .cursor import Cursor
from .gemini import Gemini
from .opencode import OpenCode
from .windsurf import Windsurf

TARGETS = {t.name: t for t in (Claude, Codex, Gemini, Cursor, Copilot, OpenCode, Windsurf, AgentsMd)}


def get(name: str):
    try:
        return TARGETS[name]()
    except KeyError:
        raise SystemExit(f"unknown target '{name}'. Available: {', '.join(TARGETS)}") from None
