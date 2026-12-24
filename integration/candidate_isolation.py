"""Keeps generated code away from processes, the network and native code while it is being verified.

Three separate layers, from weakest to strongest:
  1. `scan_generated_python`: reads the code and rejects clear attempts early, with an understandable reason.
  2. `integration/sandbox_guard.py`: blocks such calls inside the sandboxed Python process when they happen.
  3. bubblewrap (`advanced_benchmark/harness_v2/sandbox.py`): the actual isolation, enforced by the kernel.
     `isolation_problems` proves before every verification that it is really in force; otherwise nothing is run.

An owner can allow `process`, `network`, `native_code` or `dynamic_code` in the workspace's verification contract
(`permitted_capabilities`). That lifts layers 1 and 2 for it. Layer 3 always stays.
"""

from __future__ import annotations

import ast
import json
import os
from pathlib import Path
import shutil
from typing import Any, Dict, List, Optional, Sequence, Tuple
import uuid

CAPABILITIES = ("process", "network", "native_code", "dynamic_code")
GUARD_SOURCE = Path(__file__).resolve().parent / "sandbox_guard.py"


class IsolationUnavailable(RuntimeError):
    """The sandbox cannot be shown to isolate generated code, so generated code must not run."""


# ---------------------------------------------------------------- 1. reading the code

_MODULES: Dict[str, str] = {
    **dict.fromkeys(("subprocess", "pty", "_posixsubprocess", "posix", "webbrowser"), "process"),
    **dict.fromkeys(
        (
            "socket", "_socket", "ssl", "_ssl", "socketserver", "http.client", "http.server", "urllib.request", "urllib3", "requests", "httpx",
            "aiohttp", "ftplib", "smtplib", "poplib", "imaplib", "nntplib", "telnetlib", "xmlrpc.client", "xmlrpc.server", "websocket",
            "websockets", "paramiko", "pycurl",
        ),
        "network",
    ),
    **dict.fromkeys(("ctypes", "_ctypes", "cffi", "_cffi_backend"), "native_code"),
    **dict.fromkeys(("builtins", "importlib", "imp", "runpy", "code", "codeop", "_imp", "zipimport"), "dynamic_code"),
}
_HARMLESS = ("importlib.metadata", "importlib.resources", "importlib.abc")
_MEMBERS: Dict[str, str] = {
    **{
        f"os.{n}": "process"
        for n in (
            "system popen _exit abort forkpty startfile execl execle execlp execlpe execv execve execvp execvpe "
            "spawnl spawnle spawnlp spawnlpe spawnv spawnve spawnvp spawnvpe posix_spawn posix_spawnp"
        ).split()
    },
    "sys.modules": "dynamic_code", "pkgutil.resolve_name": "dynamic_code", "types.FunctionType": "dynamic_code", "types.CodeType": "dynamic_code",
    "asyncio.create_subprocess_exec": "process", "asyncio.create_subprocess_shell": "process",
    "asyncio.open_connection": "network", "asyncio.start_server": "network",
}
# Methods that are only meaningful for processes or the network, whatever object they are called on.
_METHODS = {
    "subprocess_exec": "process", "subprocess_shell": "process", "create_subprocess_exec": "process", "create_subprocess_shell": "process",
    "create_datagram_endpoint": "network", "create_connection": "network",
    "__subclasses__": "dynamic_code", "__globals__": "dynamic_code", "__builtins__": "dynamic_code", "__loader__": "dynamic_code",
}
_BUILTINS = ("eval", "exec", "compile", "__import__", "__builtins__", "__loader__")
_REENTRY = ("os", "sys", "subprocess", "socket", "importlib", "builtins", "ctypes", "pty")  # reachable through other modules


def _judge(dotted: str) -> Optional[Tuple[str, str]]:
    """(capability, name) if this dotted name leads to something generated code may not use."""
    parts = dotted.split(".")
    for i in range(1, len(parts)):
        if parts[i].lstrip("_") in _REENTRY:  # e.g. shutil.os.system
            found = _judge(".".join([parts[i].lstrip("_"), *parts[i + 1:]]))
            if found:
                return found
    if any(dotted == h or dotted.startswith(h + ".") for h in _HARMLESS):
        return None
    for n in range(len(parts), 0, -1):
        prefix = ".".join(parts[:n])
        if prefix in _MODULES:
            return _MODULES[prefix], prefix
        if prefix in _MEMBERS:
            return _MEMBERS[prefix], prefix
    if len(parts) > 1 and parts[0] in _REENTRY and parts[1] == "__dict__":
        return "dynamic_code", dotted
    return None


def scan_generated_python(source: str, *, permitted: Sequence[str] = ()) -> List[str]:
    """Reasons to reject this Python text. Follows imports, aliases and constant getattr names; it is not a proof."""
    try:
        tree = ast.parse(source)
    except (SyntaxError, ValueError, RecursionError):
        return []  # it cannot be imported either, so its tests fail
    names: Dict[str, str] = {}
    found: Dict[Tuple[str, str], int] = {}

    def add(hit: Optional[Tuple[str, str]], node: ast.AST) -> None:
        if hit is not None and hit[0] not in permitted:
            found.setdefault(hit, getattr(node, "lineno", 0))

    def resolve(node: ast.AST) -> Optional[str]:
        if isinstance(node, ast.Name):
            return names.get(node.id)
        if isinstance(node, ast.Attribute):
            base = resolve(node.value)
            return f"{base}.{node.attr}" if base else None
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "getattr" and len(node.args) >= 2:
            base = resolve(node.args[0])
            key = node.args[1]
            if base and isinstance(key, ast.Constant) and isinstance(key.value, str):
                return f"{base}.{key.value}"
        return None

    nodes = list(ast.walk(tree))
    for node in nodes:
        if isinstance(node, ast.Import):
            for a in node.names:
                add(_judge(a.name), node)
                names[a.asname or a.name.split(".")[0]] = a.name if a.asname else a.name.split(".")[0]
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            add(_judge(node.module), node)
            for a in node.names:
                if a.name == "*" and node.module in _REENTRY:
                    add(("dynamic_code", f"from {node.module} import *"), node)
                add(_judge(f"{node.module}.{a.name}"), node)
                names[a.asname or a.name] = f"{node.module}.{a.name}"
    for _ in range(3):  # o = os; run = o.system
        for node in nodes:
            if isinstance(node, (ast.Assign, ast.AnnAssign, ast.NamedExpr)) and node.value is not None:
                target = resolve(node.value)
                for t in node.targets if isinstance(node, ast.Assign) else [node.target]:
                    if target and isinstance(t, ast.Name):
                        names.setdefault(t.id, target)
    defined = {n.name for n in nodes if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))}
    for node in nodes:
        dotted = resolve(node)
        if dotted:
            add(_judge(dotted), node)
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load) and node.id in _BUILTINS and node.id not in defined:
            add(("dynamic_code", node.id), node)
        elif isinstance(node, ast.Attribute) and node.attr in _METHODS and not (isinstance(node.value, ast.Name) and node.value.id == "self"):
            add((_METHODS[node.attr], node.attr), node)
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ("getattr", "vars") and node.args:
            base = resolve(node.args[0])
            computed = node.func.id == "vars" or (len(node.args) > 1 and not isinstance(node.args[1], ast.Constant))
            if base in _REENTRY and computed:
                add(("dynamic_code", f"{node.func.id}({base}, ...)"), node)
    return [f"Forbidden {cap.replace('_', ' ')} access: {name} (line {line})" for (cap, name), line in found.items()]


def is_python_file(rel: str, text: str) -> bool:
    return rel.endswith((".py", ".pyw", ".pyi")) or (text.startswith("#!") and "python" in text.split("\n", 1)[0])


# ---------------------------------------------------------------- 2. the guard inside the sandbox


def prepare_guard(directory: Path, *, generated_files: Sequence[str], permitted: Sequence[str],
                  root: str = "/work/repo") -> str:
    """Writes the guard and its policy; returns the marker its reports start with. `root` is where the sandboxed
    process sees the project copy."""
    marker = f"DECIPLAIN-GUARD-{uuid.uuid4().hex}"
    directory.mkdir(parents=True)
    shutil.copyfile(GUARD_SOURCE, directory / "sitecustomize.py")
    (directory / "policy.json").write_text(
        json.dumps({
            "root": root, "generated_files": [os.path.normpath(os.path.join(root, f)) for f in generated_files],
            "permitted_capabilities": list(permitted), "marker": marker,
        }),
        encoding="utf-8",
    )
    return marker


def read_guard_report(output: str, marker: str) -> Tuple[List[str], bool, str]:
    """(blocked calls, finished normally, the output without the guard's own lines)."""
    lines = output.splitlines()
    mine = [ln[len(marker):].split() for ln in lines if ln.startswith(marker)]
    blocked = sorted({f"{m[1]}:{m[2]}" for m in mine if len(m) == 3 and m[0] == "BLOCKED"})
    return blocked, ["FINISHED"] in mine, "\n".join(ln for ln in lines if not ln.startswith(marker))


# ---------------------------------------------------------------- 3. proof that the sandbox isolates

_PROBE = r"""
import json, os
def read(p):
    try:
        with open(p) as fh: return fh.read()
    except OSError: return ""
def writable(p):
    try:
        with open(p, "w"): return True
    except OSError: return False
st = dict(l.split(":", 1) for l in read("/proc/self/status").splitlines() if ":" in l)
print(json.dumps({
    "net": os.readlink("/proc/self/ns/net"), "pid": os.readlink("/proc/self/ns/pid"),
    "interfaces": [l.split(":")[0].strip() for l in read("/proc/net/dev").splitlines()[2:]],
    "routes": len(read("/proc/net/route").splitlines()[1:]),
    "capabilities": int(st["CapEff"], 16) | int(st["CapBnd"], 16), "no_new_privs": st.get("NoNewPrivs", "").strip(),
    "env": sorted(os.environ), "top": sorted(os.listdir("/")), "repo_writable": writable("/work/repo/.probe"), "usr_writable": writable("/usr/.probe"),
}))
"""
_EXPECTED_ENV = {"PATH", "HOME", "LANG", "LC_CTYPE", "PWD", "PYTHONHASHSEED", "PYTHONDONTWRITEBYTECODE"}
_EXPECTED_TOP = {"bin", "dev", "etc", "lib", "lib64", "proc", "tmp", "usr", "work"}


def isolation_problems(sandbox: Any, probe_dir: Path) -> List[str]:
    """Runs a harmless probe in the same sandbox and compares what it sees with the host. Empty means isolated.
    Deciplain's Windows and macOS sandboxes bring their own probe (identified by module identity, never by duck
    typing: a replaced sandbox cannot supply its own verdict)."""
    from backend.platform_support.sandbox import is_native_sandbox

    if is_native_sandbox(sandbox):
        return sandbox.isolation_problems(probe_dir)
    try:
        res = sandbox.run(binds=[(str(probe_dir), "/work/repo", False)], argv=["python3", "-I", "-c", _PROBE], timeout=20, chdir="/work/repo")
        if res.get("returncode") != 0:
            return [f"the sandbox did not start (exit {res.get('returncode')}): {str(res.get('stderr'))[-160:]}"]
        seen = json.loads(res["stdout"])
        host = {"net": os.readlink("/proc/self/ns/net"), "pid": os.readlink("/proc/self/ns/pid")}
    except Exception as exc:
        return [f"the sandbox could not be checked: {type(exc).__name__}: {exc}"[:240]]
    checks = (
        (seen["net"] != host["net"], "it shares the network of this computer"),
        (seen["pid"] != host["pid"], "it can see the processes of this computer"),
        (set(seen["interfaces"]) <= {"lo"}, f"it has network interfaces {seen['interfaces']}"),
        (seen["routes"] == 0, "it has network routes"),
        (seen["capabilities"] == 0, "it keeps system privileges"),
        (seen["no_new_privs"] == "1", "it may gain privileges"),
        (set(seen["env"]) <= _EXPECTED_ENV, f"it inherits environment variables {sorted(set(seen['env']) - _EXPECTED_ENV)}"),
        (set(seen["top"]) <= _EXPECTED_TOP, f"it can see host folders {sorted(set(seen['top']) - _EXPECTED_TOP)}"),
        (not seen["repo_writable"] and not seen["usr_writable"], "it can write to files outside its own temporary folder"),
    )
    return [text for ok, text in checks if not ok]
