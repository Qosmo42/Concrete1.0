"""OpenAI Codex CLI — AGENTS.md, skills, custom prompts, MCP in config.toml."""
import tomllib
from pathlib import Path

from ..plan import BlockOp, FileOp, strip_block
from .base import ENV_REF, Target, shared_context


def _toml_str(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _toml_key(k: str) -> str:
    return k if k.replace("_", "").replace("-", "").isalnum() else _toml_str(k)


class Codex(Target):
    name, title = "codex", "OpenAI Codex CLI"
    native_skills = native_commands = True

    def ops(self, vault, scope, root):
        home = Path.home() / ".codex"
        base = home if scope == "global" else root / ".codex"
        ctx = home / "AGENTS.md" if scope == "global" else root / "AGENTS.md"
        ops, notes = [BlockOp(ctx, self.context(vault) if scope == "global" else shared_context(vault))], []
        for s in vault.skills:
            ops += self.skill_files(s, base / "skills" / s.name)
        if scope == "global":  # custom prompts are user-level only
            for c in vault.commands:
                ops.append(FileOp(home / "prompts" / f"{c.name}.md", self.command_md(c)))
        servers = vault.for_target(self.name)
        if servers:
            cfg = base / "config.toml"
            taken = self._user_servers(cfg)
            blocks = []
            for s in servers:
                if s.name in taken:
                    notes.append(f"{cfg}: [mcp_servers.{s.name}] already defined by you — skipped")
                    continue
                blocks.append(self._server_toml(s))
            if blocks:
                ops.append(BlockOp(cfg, "\n\n".join(blocks), comment="hash"))
        return ops, notes

    @staticmethod
    def _user_servers(cfg: Path) -> set:
        if not cfg.exists():
            return set()
        try:
            return set(tomllib.loads(strip_block(cfg.read_text(encoding="utf-8"), "hash")).get("mcp_servers", {}))
        except tomllib.TOMLDecodeError:
            return set()

    def _server_toml(self, s) -> str:
        lines = [f"[mcp_servers.{_toml_key(s.name)}]"]
        if s.remote:
            lines.append(f"url = {_toml_str(s.url)}")
            other = {}
            for k, v in s.headers.items():
                m = ENV_REF.fullmatch(v.replace("Bearer ", "", 1)) if k.lower() == "authorization" else ENV_REF.fullmatch(v)
                if k.lower() == "authorization" and m:
                    lines.append(f"bearer_token_env_var = {_toml_str(m.group(1))}")
                elif m:
                    other[k] = m.group(1)
                else:
                    lines.append(f"# header {k} has a literal value: set it by hand")
            if other:
                lines.append("env_http_headers = { " + ", ".join(f"{_toml_str(k)} = {_toml_str(v)}" for k, v in other.items()) + " }")
            return "\n".join(lines)
        lines.append(f"command = {_toml_str(s.command)}")
        lines.append("args = [" + ", ".join(_toml_str(a) for a in s.args) + "]")
        passthrough, literal = [], {}
        for k, v in s.env.items():
            m = ENV_REF.fullmatch(v)
            if m and m.group(1) == k:
                passthrough.append(k)
            elif not ENV_REF.search(v):
                literal[k] = v
            else:
                lines.append(f"# env {k} references ${{{ENV_REF.search(v).group(1)}}}: export {k} in your shell instead")
                passthrough.append(k)
        if passthrough:
            lines.append("env_vars = [" + ", ".join(_toml_str(k) for k in passthrough) + "]")
        if literal:
            lines.append("env = { " + ", ".join(f"{_toml_key(k)} = {_toml_str(v)}" for k, v in literal.items()) + " }")
        return "\n".join(lines)
