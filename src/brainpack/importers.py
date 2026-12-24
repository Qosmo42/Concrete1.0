"""Import an existing AI setup into the vault: instructions, skills, agents, commands, MCP servers and history.

Never overwrites a vault file: existing names are skipped and reported. Secrets found in MCP configs are
replaced by ${ENV_VAR} references; the variable names you need to export are printed.
"""
from __future__ import annotations

import json
import re
import shutil
import tomllib
from datetime import date
from pathlib import Path

import yaml

from . import history
from .plan import strip_block
from .redact import looks_secret
from .vault import join_frontmatter, split_frontmatter

CLAUDE_TO_GENERIC = {"read": "read", "grep": "read", "glob": "read", "ls": "read", "write": "write", "edit": "edit",
                     "multiedit": "edit", "bash": "shell", "websearch": "web", "webfetch": "web", "todowrite": "todo"}


class Report:
    def __init__(self):
        self.added: list[str] = []
        self.skipped: list[str] = []
        self.env: set[str] = set()

    def print(self):
        for a in self.added:
            print(f"  + {a}")
        for s in self.skipped:
            print(f"  = {s} (already in vault, skipped)")
        if self.env:
            print("\nSecrets were replaced by references. Export these in your shell profile (or a password manager):")
            for e in sorted(self.env):
                print(f"  export {e}=...")
        if not self.added and not self.skipped:
            print("  nothing found to import")


def _append_instructions(vault: Path, text: str, source: str, rep: Report):
    text = strip_block(text, "html").strip()
    if not text:
        return
    f = vault / "instructions.md"
    cur = f.read_text(encoding="utf-8") if f.exists() else ""
    if text[:200] in cur:
        rep.skipped.append(f"instructions from {source}")
        return
    f.write_text(cur.rstrip() + f"\n\n## Imported from {source} ({date.today()})\n\n{_demote(text)}\n", encoding="utf-8")
    rep.added.append(f"instructions.md ← {source}")


def _demote(text: str) -> str:
    return re.sub(r"^(#{1,4}) ", lambda m: "#" * (len(m.group(1)) + 2) + " ", text, flags=re.MULTILINE)


def _copy_skill(src: Path, vault: Path, rep: Report):
    dest = vault / "skills" / src.name
    if dest.exists():
        rep.skipped.append(f"skill {src.name}")
        return
    shutil.copytree(src, dest, symlinks=False, ignore=shutil.ignore_patterns(".*", "__pycache__"))
    rep.added.append(f"skills/{src.name}")


def _write_doc(dest: Path, text: str, rep: Report, label: str):
    if dest.exists():
        rep.skipped.append(label)
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(text, encoding="utf-8")
    rep.added.append(str(dest.relative_to(dest.parents[1])))


def _generic_agent(text: str) -> str:
    meta, body = split_frontmatter(text)
    tools = meta.get("tools")
    if tools:
        names = [t.strip() for t in (tools.split(",") if isinstance(tools, str) else tools)]
        generic = []
        for t in names:
            g = CLAUDE_TO_GENERIC.get(t.lower(), t)
            if g not in generic:
                generic.append(g)
        meta["tools"] = generic
    return join_frontmatter(meta, body)


def _secretize(name: str, env: dict, rep: Report) -> dict:
    out = {}
    for k, v in (env or {}).items():
        v = str(v)
        if looks_secret(k, v):
            out[k] = "${" + k + "}"
            rep.env.add(k)
        else:
            out[k] = v
    return out


def _headers(server: str, headers: dict, rep: Report) -> dict:
    out = {}
    for k, v in (headers or {}).items():
        v = str(v)
        if k.lower() == "authorization" or looks_secret(k, v):
            var = re.sub(r"[^A-Z0-9]", "_", server.upper()) + "_TOKEN"
            out[k] = ("Bearer " if v.lower().startswith("bearer ") else "") + "${" + var + "}"
            rep.env.add(var)
        else:
            out[k] = v
    return out


def _merge_mcp(vault: Path, servers: dict, rep: Report):
    """Append new servers to mcp.yaml as text, so the user's comments and layout survive."""
    f = vault / "mcp.yaml"
    text = f.read_text(encoding="utf-8") if f.exists() else ""
    data = (yaml.safe_load(text) or {}) if text else {}
    existing = data.get("servers") or {}
    new = {}
    for name, spec in servers.items():
        if name in existing:
            rep.skipped.append(f"mcp server {name}")
            continue
        new[name] = spec
        rep.added.append(f"mcp.yaml: {name}")
    if not new:
        return
    if "servers" not in data:
        text = text.rstrip() + ("\n" if text.strip() else "") + "servers:\n"
    dumped = yaml.safe_dump(new, sort_keys=False, allow_unicode=True, default_flow_style=None)
    text = text.rstrip() + "\n" + "".join("  " + line + "\n" for line in dumped.splitlines())
    yaml.safe_load(text)  # must still parse
    f.write_text(text, encoding="utf-8")


def _mcp_from_json(entries: dict, rep: Report, url_keys=("url", "httpUrl", "serverUrl")) -> dict:
    out = {}
    for name, s in (entries or {}).items():
        if name == "brainpack":
            continue
        url = next((s[k] for k in url_keys if k in s), None)
        if url:
            spec = {"url": url}
            if s.get("headers"):
                spec["headers"] = _headers(name, s["headers"], rep)
        elif "command" in s:
            cmd = s["command"]
            args = list(s.get("args", []))
            if isinstance(cmd, list):  # opencode style
                cmd, args = cmd[0], cmd[1:] + args
            spec = {"command": cmd, "args": args}
            env = s.get("env") or s.get("environment")
            if env:
                spec["env"] = _secretize(name, env, rep)
        else:
            continue
        out[name] = spec
    return out


# ---- sources --------------------------------------------------------------------------------
def import_claude_code(vault: Path, with_history: bool = False) -> Report:
    rep, home = Report(), Path.home() / ".claude"
    if (home / "CLAUDE.md").exists():
        _append_instructions(vault, (home / "CLAUDE.md").read_text(encoding="utf-8"), "Claude Code", rep)
    for d in sorted((home / "skills").glob("*/")) if (home / "skills").is_dir() else []:
        if (d / "SKILL.md").exists() and not d.is_symlink():
            _copy_skill(d, vault, rep)
    for f in sorted((home / "agents").glob("*.md")) if (home / "agents").is_dir() else []:
        _write_doc(vault / "agents" / f.name, _generic_agent(f.read_text(encoding="utf-8")), rep, f"agent {f.stem}")
    for f in sorted((home / "commands").glob("*.md")) if (home / "commands").is_dir() else []:
        _write_doc(vault / "commands" / f.name, f.read_text(encoding="utf-8"), rep, f"command {f.stem}")
    cfg = Path.home() / ".claude.json"
    if cfg.exists():
        try:
            _merge_mcp(vault, _mcp_from_json(json.loads(cfg.read_text(encoding="utf-8")).get("mcpServers", {}), rep), rep)
        except json.JSONDecodeError:
            pass
    if with_history and (home / "projects").is_dir():
        n = history.write_archive(history.parse_claude_code(home / "projects"), vault / "history" / "claude-code")
        rep.added.append(f"history/claude-code ({n} sessions, redacted)")
    return rep


def import_codex(vault: Path, with_history: bool = False) -> Report:
    rep, home = Report(), Path.home() / ".codex"
    if (home / "AGENTS.md").exists():
        _append_instructions(vault, (home / "AGENTS.md").read_text(encoding="utf-8"), "Codex", rep)
    for d in sorted((home / "skills").glob("*/")) if (home / "skills").is_dir() else []:
        if (d / "SKILL.md").exists() and not d.name.startswith("."):
            _copy_skill(d, vault, rep)
    for f in sorted((home / "prompts").glob("*.md")) if (home / "prompts").is_dir() else []:
        _write_doc(vault / "commands" / f.name, f.read_text(encoding="utf-8"), rep, f"command {f.stem}")
    cfg = home / "config.toml"
    if cfg.exists():
        data = tomllib.loads(strip_block(cfg.read_text(encoding="utf-8"), "hash"))
        servers = {}
        for name, s in data.get("mcp_servers", {}).items():
            if "url" in s:
                spec = {"url": s["url"]}
                if s.get("bearer_token_env_var"):
                    spec["headers"] = {"Authorization": "Bearer ${" + s["bearer_token_env_var"] + "}"}
            else:
                spec = {"command": s.get("command"), "args": s.get("args", [])}
                env = _secretize(name, s.get("env", {}), rep)
                env.update({k: "${" + k + "}" for k in s.get("env_vars", [])})
                if env:
                    spec["env"] = env
            servers[name] = spec
        _merge_mcp(vault, servers, rep)
    return rep


def import_gemini(vault: Path, with_history: bool = False) -> Report:
    rep, home = Report(), Path.home() / ".gemini"
    if (home / "GEMINI.md").exists():
        _append_instructions(vault, (home / "GEMINI.md").read_text(encoding="utf-8"), "Gemini CLI", rep)
    for f in sorted((home / "commands").rglob("*.toml")) if (home / "commands").is_dir() else []:
        d = tomllib.loads(f.read_text(encoding="utf-8"))
        name = "-".join(f.relative_to(home / "commands").with_suffix("").parts)
        body = str(d.get("prompt", "")).replace("{{args}}", "$ARGUMENTS")
        _write_doc(vault / "commands" / f"{name}.md", join_frontmatter({"description": d.get("description", "")}, body), rep,
                   f"command {name}")
    cfg = home / "settings.json"
    if cfg.exists():
        try:
            _merge_mcp(vault, _mcp_from_json(json.loads(cfg.read_text(encoding="utf-8")).get("mcpServers", {}), rep), rep)
        except json.JSONDecodeError:
            pass
    return rep


def import_export(vault: Path, kind: str, path: Path) -> Report:
    rep = Report()
    parse = {"chatgpt": history.parse_chatgpt, "claude-ai": history.parse_claude_export}[kind]
    n = history.write_archive(parse(path), vault / "history" / kind)
    rep.added.append(f"history/{kind} ({n} conversations, redacted)")
    return rep


SOURCES = {"claude-code": import_claude_code, "codex": import_codex, "gemini": import_gemini}
EXPORTS = ("chatgpt", "claude-ai")
