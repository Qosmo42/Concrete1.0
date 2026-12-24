"""Validate a vault: structure, names, frontmatter, MCP specs, and leaked secrets."""
from __future__ import annotations

import os
import re
import shutil

from .redact import RULES
from .targets import TARGETS
from .targets.base import ENV_REF
from .vault import NAME_OK, Vault


def check(v: Vault) -> tuple[list[str], list[str]]:
    errors, warnings = [], []
    for t in v.targets:
        if t not in TARGETS:
            errors.append(f"brain.yaml: unknown target '{t}' (available: {', '.join(TARGETS)})")
    if not v.identity:
        warnings.append("identity.md is empty: tell your AI who you are")
    for kind, items in (("skill", v.skills), ("agent", v.agents), ("command", v.commands)):
        seen = set()
        for it in items:
            if not NAME_OK.match(it.name):
                errors.append(f"{kind} '{it.name}': use lowercase letters, digits and hyphens (max 64)")
            if it.name in seen:
                errors.append(f"{kind} '{it.name}' defined twice")
            seen.add(it.name)
            if not it.description:
                errors.append(f"{kind} '{it.name}': description missing (it is how the AI decides to use it)")
            elif len(it.description) > 1024:
                errors.append(f"{kind} '{it.name}': description longer than 1024 characters")
    for s in v.skills:
        if s.name != s.path.name:
            errors.append(f"skill folder '{s.path.name}' must match its name '{s.name}'")
    needed = set()
    for s in v.mcp:
        if s.command and not shutil.which(s.command) and not os.path.isabs(s.command):
            warnings.append(f"mcp '{s.name}': command '{s.command}' not found on PATH")
        for val in [*s.args, *s.env.values(), *s.headers.values(), s.url or ""]:
            needed.update(ENV_REF.findall(val))
        for k, val in {**s.env, **s.headers}.items():
            if val and not ENV_REF.search(val) and re.search(r"(?i)key|token|secret|password|authorization", k):
                errors.append(f"mcp '{s.name}': {k} holds a literal value; use ${{{k.upper()}}} and export it")
    for var in sorted(needed):
        if var not in os.environ:
            warnings.append(f"environment variable {var} is not set (needed by mcp.yaml)")
    for f in v.root.rglob("*"):
        rel = f.relative_to(v.root)
        if not f.is_file() or rel.parts[0] in (".brainpack", ".git", "history") or f.stat().st_size > 2_000_000:
            continue
        try:
            text = f.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        for rx, _ in RULES[:2]:
            if rx.search(text):
                errors.append(f"{rel}: looks like it contains a secret key")
                break
    return errors, warnings
