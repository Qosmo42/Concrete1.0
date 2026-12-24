"""Zero-dependency MCP server (stdio, JSON-RPC 2.0) that gives any MCP client access to your vault.

    brainpack serve [--vault PATH] [--read-only]

Tools: get_context, search, read, list, get_skill, remember
Resources: brainpack://context, brainpack://identity, brainpack://instructions
"""
from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

from . import __version__
from .redact import RULES
from .targets.base import Target
from .vault import load_vault

PROTOCOL_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")
TEXT_EXT = {".md", ".yaml", ".yml", ".txt", ".toml", ".json"}
MEMORY_FILES = {"preference": "memory/preferences.md", "decision": "memory/decisions.md", "fact": "memory/facts.md",
                "idea": "memory/ideas.md", "lesson": "knowledge/lessons.md"}

TOOLS = [
    {"name": "get_context", "description": "Who the user is, how they want AI to work with them, their memory, and an index of their skills, roles, workflows and notes. Call this first in a new conversation.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "search", "description": "Full-text search across the user's vault (memory, knowledge, skills, agents, commands, history). All words must match.",
     "inputSchema": {"type": "object", "properties": {"query": {"type": "string"}, "limit": {"type": "integer", "default": 20}}, "required": ["query"]}},
    {"name": "read", "description": "Read a file from the vault by its path relative to the vault root (as returned by search or list).",
     "inputSchema": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]}},
    {"name": "list", "description": "List vault items of a kind: skills, agents, commands, knowledge, memory, history.",
     "inputSchema": {"type": "object", "properties": {"kind": {"type": "string", "enum": ["skills", "agents", "commands", "knowledge", "memory", "history"]}}, "required": ["kind"]}},
    {"name": "get_skill", "description": "Full instructions of one skill by name, plus the list of its supporting files.",
     "inputSchema": {"type": "object", "properties": {"name": {"type": "string"}}, "required": ["name"]}},
    {"name": "remember", "description": "Save a durable fact about the user to their vault: a preference, decision (include the reason), fact, idea or lesson. Only for things the user would want remembered across tools; never secrets.",
     "inputSchema": {"type": "object", "properties": {"kind": {"type": "string", "enum": list(MEMORY_FILES)}, "text": {"type": "string"}}, "required": ["kind", "text"]}},
]


class Server:
    def __init__(self, vault_path=None, read_only: bool = False):
        self.vault_path, self.read_only = vault_path, read_only

    @property
    def vault(self):
        return load_vault(self.vault_path)  # reload each call: edits show up immediately

    def _safe(self, rel: str) -> Path:
        root = self.vault.root
        p = (root / rel).resolve()
        if root != p and root not in p.parents:
            raise ValueError("path is outside the vault")
        if any(part.startswith(".") for part in p.relative_to(root).parts):
            raise ValueError("hidden paths are not served")
        return p

    # ---- tools ------------------------------------------------------------------------------
    def get_context(self):
        return Target().context(self.vault)

    def search(self, query: str, limit: int = 20):
        root, terms = self.vault.root, [t for t in query.lower().split() if t]
        hits = []
        for f in sorted(root.rglob("*")):
            rel = f.relative_to(root)
            if not f.is_file() or f.suffix not in TEXT_EXT or any(p.startswith(".") for p in rel.parts):
                continue
            for i, line in enumerate(f.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
                if all(t in line.lower() for t in terms):
                    hits.append(f"{rel.as_posix()}:{i}: {line.strip()[:240]}")
                    if len(hits) >= limit:
                        return "\n".join(hits)
        return "\n".join(hits) or "no matches"

    def read(self, path: str):
        p = self._safe(path)
        if not p.is_file():
            raise ValueError(f"not a file: {path}")
        return p.read_text(encoding="utf-8", errors="replace")[:200_000]

    def list(self, kind: str):
        v, root = self.vault, self.vault.root
        def rel(p):
            return p.relative_to(root).as_posix()
        if kind == "skills":
            return "\n".join(f"- {s.name}: {s.description} ({rel(s.path)}/SKILL.md)" for s in v.skills) or "none"
        if kind == "agents":
            return "\n".join(f"- {a.name}: {a.description} ({rel(a.path)})" for a in v.agents) or "none"
        if kind == "commands":
            return "\n".join(f"- /{c.name}: {c.description} ({rel(c.path)})" for c in v.commands) or "none"
        if kind == "knowledge":
            return "\n".join(f"- {rel(p)}" for p in v.knowledge) or "none"
        if kind == "memory":
            return "\n".join(f"- memory/{k}.md" for k in v.memory) or "none"
        if kind == "history":
            return "\n".join(f"- {rel(p)}" for p in sorted((root / "history").glob("*/INDEX.md"))) or "none"
        raise ValueError(f"unknown kind {kind}")

    def get_skill(self, name: str):
        for s in self.vault.skills:
            if s.name == name:
                files = [p.relative_to(s.path).as_posix() for p in sorted(s.path.rglob("*")) if p.is_file() and p.name != "SKILL.md"]
                extra = ("\n\nSupporting files (read with `read`): " + ", ".join(
                    f"{s.path.relative_to(self.vault.root).as_posix()}/{f}" for f in files)) if files else ""
                return (s.path / "SKILL.md").read_text(encoding="utf-8") + extra
        raise ValueError(f"no skill named {name}")

    def remember(self, kind: str, text: str):
        if self.read_only:
            raise ValueError("server is read-only")
        if kind not in MEMORY_FILES:
            raise ValueError(f"kind must be one of {', '.join(MEMORY_FILES)}")
        text = " ".join(text.split())
        if any(rx.search(text) for rx, _ in RULES[:5]):
            raise ValueError("that looks like a secret; not stored")
        f = self.vault.root / MEMORY_FILES[kind]
        f.parent.mkdir(parents=True, exist_ok=True)
        if not f.exists():
            f.write_text(f"# {kind.title()}s\n\n", encoding="utf-8")
        with f.open("a", encoding="utf-8") as fh:
            fh.write(f"- {date.today()}: {text}\n")
        return f"saved to {MEMORY_FILES[kind]}. Run `brainpack sync` to push it to your other tools."

    # ---- protocol ---------------------------------------------------------------------------
    def handle(self, msg: dict):
        method, mid, params = msg.get("method"), msg.get("id"), msg.get("params") or {}
        if mid is None:
            return None  # notification
        try:
            if method == "initialize":
                asked = params.get("protocolVersion")
                return _ok(mid, {"protocolVersion": asked if asked in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0],
                                 "capabilities": {"tools": {}, "resources": {}},
                                 "serverInfo": {"name": "brainpack", "version": __version__},
                                 "instructions": "This server holds the user's personal AI vault. Call get_context at the start of a conversation."})
            if method == "ping":
                return _ok(mid, {})
            if method == "tools/list":
                tools = [t for t in TOOLS if not (self.read_only and t["name"] == "remember")]
                return _ok(mid, {"tools": tools})
            if method == "tools/call":
                name, args = params.get("name"), params.get("arguments") or {}
                if name not in {t["name"] for t in TOOLS}:
                    return _err(mid, -32602, f"unknown tool {name}")
                try:
                    text = getattr(self, name)(**args)
                    return _ok(mid, {"content": [{"type": "text", "text": text}], "isError": False})
                except Exception as e:  # noqa: BLE001 — tool errors are results, not protocol errors
                    return _ok(mid, {"content": [{"type": "text", "text": f"error: {e}"}], "isError": True})
            if method == "resources/list":
                return _ok(mid, {"resources": [
                    {"uri": f"brainpack://{n}", "name": n, "mimeType": "text/markdown"} for n in ("context", "identity", "instructions")]})
            if method == "resources/read":
                uri = params.get("uri", "")
                n = uri.removeprefix("brainpack://")
                v = self.vault
                text = {"context": lambda: self.get_context(), "identity": lambda: v.identity,
                        "instructions": lambda: v.instructions}.get(n)
                if not text:
                    return _err(mid, -32602, f"unknown resource {uri}")
                return _ok(mid, {"contents": [{"uri": uri, "mimeType": "text/markdown", "text": text()}]})
            if method in ("prompts/list", "resources/templates/list"):
                return _ok(mid, {method.split("/")[0] if method == "prompts/list" else "resourceTemplates": []})
            return _err(mid, -32601, f"method not found: {method}")
        except Exception as e:  # noqa: BLE001 — never crash the server
            return _err(mid, -32603, str(e))

    def run(self, stdin=None, stdout=None):
        if stdin is None:  # MCP is UTF-8 on every OS (Windows pipes default to cp1252)
            stdin, stdout = sys.stdin, sys.stdout
            for s in (stdin, stdout):
                if hasattr(s, "reconfigure"):
                    s.reconfigure(encoding="utf-8", newline="\n" if s is stdout else None)
        for line in stdin:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError:
                _send(stdout, _err(None, -32700, "parse error"))
                continue
            batch = msg if isinstance(msg, list) else [msg]
            for m in batch:
                resp = self.handle(m)
                if resp is not None:
                    _send(stdout, resp)


def _ok(mid, result):
    return {"jsonrpc": "2.0", "id": mid, "result": result}


def _err(mid, code, message):
    return {"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}


def _send(out, obj):
    out.write(json.dumps(obj, ensure_ascii=False) + "\n")
    out.flush()

