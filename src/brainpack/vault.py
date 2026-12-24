"""Load a brainpack vault from disk.

A vault is a plain folder of Markdown and YAML:

    brain.yaml              name, targets, settings
    identity.md             who you are
    instructions.md         how AI should work with you
    memory/*.md             preferences, decisions, facts (dated bullet lists)
    skills/<name>/SKILL.md  Agent Skills (open SKILL.md format), plus any resources
    agents/<name>.md        sub-agents: frontmatter (name, description, tools, model) + prompt
    commands/<name>.md      slash commands: frontmatter (description, argument-hint) + prompt with $ARGUMENTS
    mcp.yaml                MCP servers; secrets as ${ENV_VAR} references only
    knowledge/**/*.md       reference notes the AI can read on demand
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

FRONTMATTER = re.compile(r"\A---\s*\n(.*?)\n---\s*\n?", re.DOTALL)
NAME_OK = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")


class VaultError(Exception):
    pass


def split_frontmatter(text: str) -> tuple[dict, str]:
    m = FRONTMATTER.match(text)
    if not m:
        return {}, text
    try:
        meta = yaml.safe_load(m.group(1)) or {}
    except yaml.YAMLError as e:
        raise VaultError(f"invalid frontmatter: {e}") from e
    if not isinstance(meta, dict):
        raise VaultError("frontmatter must be a mapping")
    return meta, text[m.end():]


def join_frontmatter(meta: dict, body: str) -> str:
    if not meta:
        return body
    head = yaml.safe_dump(meta, sort_keys=False, allow_unicode=True, width=10_000).strip()
    return f"---\n{head}\n---\n\n{body.lstrip()}"


@dataclass
class Skill:
    name: str
    description: str
    path: Path  # folder containing SKILL.md
    meta: dict
    body: str


@dataclass
class Agent:
    name: str
    description: str
    path: Path
    meta: dict
    body: str

    @property
    def tools(self) -> list[str]:
        t = self.meta.get("tools") or []
        return [x.strip() for x in (t.split(",") if isinstance(t, str) else t) if str(x).strip()]


@dataclass
class Command:
    name: str
    description: str
    path: Path
    meta: dict
    body: str


@dataclass
class McpServer:
    name: str
    command: str | None = None
    args: list[str] = field(default_factory=list)
    env: dict[str, str] = field(default_factory=dict)
    url: str | None = None
    headers: dict[str, str] = field(default_factory=dict)
    targets: list[str] | None = None  # restrict to some targets

    @property
    def remote(self) -> bool:
        return self.url is not None


@dataclass
class Vault:
    root: Path
    config: dict
    identity: str
    instructions: str
    memory: dict[str, str]
    skills: list[Skill]
    agents: list[Agent]
    commands: list[Command]
    mcp: list[McpServer]
    knowledge: list[Path]

    @property
    def name(self) -> str:
        return self.config.get("name") or self.root.name

    @property
    def targets(self) -> list[str]:
        return list(self.config.get("targets") or [])

    def for_target(self, target: str) -> list[McpServer]:
        return [s for s in self.mcp if not s.targets or target in s.targets]


def _read(p: Path) -> str:
    return p.read_text(encoding="utf-8") if p.exists() else ""


def _load_docs(folder: Path, cls):
    items = []
    if not folder.is_dir():
        return items
    for f in sorted(folder.glob("*.md")):
        if f.name.lower() == "readme.md":
            continue
        meta, body = split_frontmatter(f.read_text(encoding="utf-8"))
        name = str(meta.get("name") or f.stem)
        items.append(cls(name=name, description=str(meta.get("description", "")).strip(), path=f, meta=meta, body=body))
    return items


def _load_mcp(path: Path) -> list[McpServer]:
    if not path.exists():
        return []
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    servers = data.get("servers", data) or {}
    out = []
    for name, spec in servers.items():
        spec = spec or {}
        if not ("command" in spec) ^ ("url" in spec):
            raise VaultError(f"mcp.yaml: server '{name}' needs exactly one of 'command' or 'url'")
        out.append(McpServer(
            name=str(name), command=spec.get("command"), args=[str(a) for a in spec.get("args", [])],
            env={str(k): str(v) for k, v in (spec.get("env") or {}).items()}, url=spec.get("url"),
            headers={str(k): str(v) for k, v in (spec.get("headers") or {}).items()}, targets=spec.get("targets"),
        ))
    return out


def find_vault(start: str | Path | None = None) -> Path:
    """Explicit path, $BRAINPACK_HOME, a parent folder with brain.yaml, or ~/.brainpack."""
    import os

    if start:
        p = Path(start).expanduser().resolve()
        if (p / "brain.yaml").exists():
            return p
        raise VaultError(f"no brain.yaml in {p} (run `brainpack init {p}`)")
    if os.environ.get("BRAINPACK_HOME"):
        return find_vault(os.environ["BRAINPACK_HOME"])
    cur = Path.cwd().resolve()
    for d in [cur, *cur.parents]:
        if (d / "brain.yaml").exists():
            return d
    default = Path.home() / ".brainpack"
    if (default / "brain.yaml").exists():
        return default
    raise VaultError("no vault found: run `brainpack init` or pass --vault PATH")


def load_vault(root: str | Path | None = None) -> Vault:
    root = find_vault(root)
    config = yaml.safe_load(_read(root / "brain.yaml")) or {}
    skills = []
    for f in sorted((root / "skills").glob("*/SKILL.md")):
        meta, body = split_frontmatter(f.read_text(encoding="utf-8"))
        skills.append(Skill(name=str(meta.get("name") or f.parent.name), description=str(meta.get("description", "")).strip(),
                            path=f.parent, meta=meta, body=body))
    memory = {f.stem: f.read_text(encoding="utf-8") for f in sorted((root / "memory").glob("*.md"))}
    knowledge = sorted(p for p in (root / "knowledge").rglob("*.md") if p.name.lower() != "readme.md") if (root / "knowledge").is_dir() else []
    return Vault(root=root, config=config, identity=_read(root / "identity.md").strip(),
                 instructions=_read(root / "instructions.md").strip(), memory=memory, skills=skills,
                 agents=_load_docs(root / "agents", Agent), commands=_load_docs(root / "commands", Command),
                 mcp=_load_mcp(root / "mcp.yaml"), knowledge=knowledge)
