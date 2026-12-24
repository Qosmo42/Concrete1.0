"""brainpack command line."""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from importlib import resources
from pathlib import Path

from . import __version__, doctor, importers
from .plan import Engine
from .targets import TARGETS, get
from .vault import VaultError, find_vault, load_vault

TTY = sys.stdout.isatty()


def c(text, code):
    return f"\033[{code}m{text}\033[0m" if TTY else text


SYMBOL = {"create": c("+", 32), "update": c("~", 33), "remove": c("-", 31), "unchanged": c("=", 90), "skip": c("!", 35)}


def _home(p: Path) -> str:
    s, h = str(p), str(Path.home())
    return "~" + s[len(h):] if s.startswith(h) else s


# ---- init ---------------------------------------------------------------------------------
def cmd_init(a):
    dest = Path(a.path).expanduser().resolve()
    if (dest / "brain.yaml").exists():
        print(f"vault already exists at {_home(dest)}")
    else:
        src = resources.files("brainpack") / "starter"
        with resources.as_file(src) as s:
            shutil.copytree(s, dest, dirs_exist_ok=True)
        (dest / "gitignore.txt").rename(dest / ".gitignore")
        if dest != Path.home() / ".brainpack":  # point the bundled MCP server at this vault
            mcp = dest / "mcp.yaml"
            mcp.write_text(mcp.read_text(encoding="utf-8").replace("args: [serve]", "args: [serve, --vault, '" + str(dest).replace("'", "''") + "']"), encoding="utf-8")
        print(f"{c('✓', 32)} created vault at {c(_home(dest), 1)}")
        if shutil.which("git") and not (dest / ".git").exists():
            subprocess.run(["git", "init", "-q", str(dest)], check=False)
    for src_name in a.import_from or []:
        print(f"\nimporting from {src_name}…")
        importers.SOURCES[src_name](dest, with_history=a.history).print()
    print(f"""
Next:
  1. Edit {_home(dest / 'identity.md')} and {_home(dest / 'instructions.md')}
  2. brainpack sync --dry-run      # see exactly what will be written
  3. brainpack sync                # unpack into {', '.join(load_vault(dest).targets)}
""")


# ---- sync / clean -------------------------------------------------------------------------
def _targets_for(a, v, scope):
    names = a.target or v.targets
    if not names:
        raise SystemExit("no targets: add `targets:` to brain.yaml or pass --target")
    out = []
    for n in names:
        t = get(n)
        if scope not in t.scopes:
            if a.target:
                raise SystemExit(f"{t.title} only supports {', '.join(t.scopes)} scope (use --project DIR)")
            print(c(f"  · {t.title}: {scope} scope not supported, skipped (try --project DIR)", 90))
            continue
        out.append(t)
    return out


def _print_result(t, res, verbose):
    counts = {}
    for ch in res.changes:
        counts[ch.action] = counts.get(ch.action, 0) + 1
    summary = ", ".join(f"{n} {k}" for k, n in counts.items()) or "nothing to do"
    print(f"{c(t.title, 1)}  {c(summary, 90)}")
    for ch in res.changes:
        if ch.action != "unchanged" or verbose:
            print(f"  {SYMBOL[ch.action]} {_home(ch.path)}{c('  ' + ch.detail, 90) if ch.detail else ''}")
    for n in res.notes:
        print(c(f"  note: {n.replace(str(Path.home()), '~')}", 36))


def cmd_sync(a, clean=False):
    v = load_vault(a.vault)
    errors, _ = doctor.check(v)
    if errors and not clean:
        print("\n".join(c("✗ ", 31) + e for e in errors))
        raise SystemExit("fix these first (`brainpack doctor`)")
    scope = "project" if a.project else "global"
    root = Path(a.project).expanduser().resolve() if a.project else Path.home()
    eng = Engine(v.root, dry_run=a.dry_run, force=getattr(a, "force", False))
    if a.dry_run:
        print(c("dry run — nothing will be written\n", 33))
    if clean and not a.target:  # every tool brainpack has written to in this scope
        targets = [get(k.split(":", 2)[0]) for k in eng.state_keys() if k.split(":", 2)[1:] == [scope, str(root)]]
        if not targets:
            print("nothing to clean here")
    else:
        targets = _targets_for(a, v, scope)
    for t in targets:
        ops, notes = ([], []) if clean else t.ops(v, scope, root)
        res = eng.run(f"{t.name}:{scope}:{root}", ops, notes, root=root)
        _print_result(t, res, a.verbose)
    if not a.dry_run and not clean:
        print(f"\n{c('✓', 32)} synced. Restart open sessions to pick up changes.")


# ---- other commands -----------------------------------------------------------------------
def cmd_import(a):
    v = Path(find_vault(a.vault))
    if a.source in importers.SOURCES:
        importers.SOURCES[a.source](v, with_history=a.history).print()
    elif a.source in importers.EXPORTS:
        if not a.path:
            raise SystemExit(f"usage: brainpack import {a.source} <export.zip or folder>")
        importers.import_export(v, a.source, Path(a.path).expanduser()).print()
    print("\nNext: review the changes, then ask any assistant to run the brain-curator skill (`/distill`), and `brainpack sync`.")


def cmd_serve(a):
    from .mcp_server import Server

    find_vault(a.vault)  # fail fast with a clear message
    Server(a.vault, read_only=a.read_only).run()


def cmd_status(a):
    v = load_vault(a.vault)
    print(f"{c(v.name, 1)}  {_home(v.root)}")
    rows = [("identity", "✓" if v.identity else "empty"), ("instructions", f"{len(v.instructions.splitlines())} lines"),
            ("memory", ", ".join(f"{k} ({sum(1 for line in t.splitlines() if line.startswith('- '))})" for k, t in v.memory.items()) or "—"),
            ("skills", ", ".join(s.name for s in v.skills) or "—"), ("agents", ", ".join(x.name for x in v.agents) or "—"),
            ("commands", ", ".join("/" + x.name for x in v.commands) or "—"), ("mcp servers", ", ".join(s.name for s in v.mcp) or "—"),
            ("knowledge", f"{len(v.knowledge)} notes"),
            ("history", ", ".join(p.name for p in sorted((v.root / "history").glob("*/"))) or "—"),
            ("targets", ", ".join(v.targets) or "—")]
    for k, val in rows:
        print(f"  {k:<13}{val}")


def cmd_doctor(a):
    v = load_vault(a.vault)
    errors, warnings = doctor.check(v)
    for e in errors:
        print(c("✗ ", 31) + e)
    for w in warnings:
        print(c("! ", 33) + w)
    if not errors:
        print(f"{c('✓', 32)} vault OK — {len(v.skills)} skills, {len(v.agents)} agents, {len(v.commands)} commands, {len(v.mcp)} MCP servers")
    return 1 if errors else 0


def cmd_show(a):
    v = load_vault(a.vault)
    t = get(a.target)
    if a.what == "context":
        print(t.context(v))
        return
    scope = "project" if a.project or "global" not in t.scopes else "global"
    root = Path(a.project or ".").resolve()
    ops, _ = t.ops(v, scope, root)
    for op in ops:
        if a.what == "files":
            print(_home(op.path))
        elif a.what == "mcp" and type(op).__name__ in ("JsonOp", "BlockOp") and ("mcp" in str(op.path) or op.path.suffix in (".json", ".toml")):
            import json as _j
            print(f"# {_home(op.path)}")
            print(_j.dumps({op.key: op.entries}, indent=2) if hasattr(op, "entries") else op.content)


def cmd_targets(a):
    print(f"{'target':<11}{'tool':<27}{'scopes':<17}native")
    for n, cls in TARGETS.items():
        t = cls()
        native = [k for k, on in (("skills", t.native_skills), ("agents", t.native_agents), ("commands", t.native_commands)) if on]
        print(f"{n:<11}{t.title:<27}{', '.join(t.scopes):<17}{', '.join(native) or 'context only'}")
    print("\nEverything not native is still delivered: listed in the tool's context file with a path to read.")


# ---- parser -------------------------------------------------------------------------------
def build_parser():
    p = argparse.ArgumentParser(prog="brainpack", description="Own your AI context. Pack it once, unpack it into every AI tool.")
    p.add_argument("-V", "--version", action="version", version=f"brainpack {__version__}")
    p.add_argument("--vault", help="vault folder (default: $BRAINPACK_HOME, a parent with brain.yaml, or ~/.brainpack)")
    sub = p.add_subparsers(dest="cmd", required=True)

    from . import devices, pack

    devices.register(sub)
    pack.register(sub)
    s = sub.add_parser("init", help="create a vault (optionally importing your current setup)")
    s.add_argument("path", nargs="?", default="~/.brainpack")
    s.add_argument("--from", dest="import_from", action="append", choices=list(importers.SOURCES), help="import from a tool (repeatable)")
    s.add_argument("--history", action="store_true", help="with --from claude-code: also import local session history (redacted)")
    s.set_defaults(func=cmd_init)

    for name, fn, hlp in (("sync", cmd_sync, "unpack the vault into your AI tools"),
                          ("clean", lambda a: cmd_sync(a, clean=True), "remove everything brainpack wrote to your tools")):
        s = sub.add_parser(name, help=hlp)
        s.add_argument("-t", "--target", action="append", choices=list(TARGETS), help="only these tools (repeatable)")
        s.add_argument("-p", "--project", metavar="DIR", help="write project-level files into DIR instead of your home config")
        s.add_argument("-n", "--dry-run", action="store_true", help="show the plan, write nothing")
        s.add_argument("-v", "--verbose", action="store_true", help="also list unchanged files")
        if name == "sync":
            s.add_argument("--force", action="store_true", help="overwrite files brainpack did not create (backed up first)")
        s.set_defaults(func=fn)

    s = sub.add_parser("import", help="import from a tool or a chat export")
    s.add_argument("source", choices=[*importers.SOURCES, *importers.EXPORTS])
    s.add_argument("path", nargs="?", help="export .zip or folder (chatgpt, claude-ai)")
    s.add_argument("--history", action="store_true", help="also import local session history (claude-code)")
    s.set_defaults(func=cmd_import)

    s = sub.add_parser("serve", help="run the MCP server (stdio) over your vault")
    s.add_argument("--read-only", action="store_true", help="disable the remember tool")
    s.add_argument("--vault", default=argparse.SUPPRESS)
    s.set_defaults(func=cmd_serve)

    sub.add_parser("status", help="summarise the vault").set_defaults(func=cmd_status)
    sub.add_parser("doctor", help="validate the vault and scan for secrets").set_defaults(func=cmd_doctor)
    sub.add_parser("targets", help="list supported tools").set_defaults(func=cmd_targets)

    s = sub.add_parser("show", help="print what a tool would receive")
    s.add_argument("what", choices=["context", "files", "mcp"])
    s.add_argument("-t", "--target", default="claude", choices=list(TARGETS))
    s.add_argument("-p", "--project", metavar="DIR")
    s.set_defaults(func=cmd_show)
    return p


def _safe_console():
    """Legacy consoles and pipes on Windows use cp1252: never crash on ✓ or non-Latin text."""
    for stream in (sys.stdout, sys.stderr):
        enc = (getattr(stream, "encoding", None) or "ascii").lower()
        if "utf" not in enc and hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")


def main(argv=None) -> int:
    _safe_console()
    args = build_parser().parse_args(argv)
    try:
        return args.func(args) or 0
    except VaultError as e:
        print(c("✗ ", 31) + str(e), file=sys.stderr)
        return 2
