"""Local host-side tool bridge for Claude Managed Agents Custom Tools.

Executes `local_*` tool calls emitted as `agent.custom_tool_use` events directly on
the user's machine (Mac/Windows/Linux) and returns text output plus optional unified diffs.
"""
import difflib, glob as _glob, os, pathlib, re, subprocess, sys

IGNORE_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv", "target", "Library", "Temp", "Binaries", "Intermediate", "Saved"}
SECRET_PARTS = (".ssh", ".gnupg", ".aws", "Library/Keychains", ".config/gh")
SECRET_NAMES = {".panel_token", ".cookie_secret", ".vault_sync", ".env", "threads.db", "threads.db-wal", "threads.db-shm"}
MAX_OUT = 16000

TOOL_SPECS = [
    {
        "type": "custom",
        "name": "local_list_dir",
        "description": "List files and folders inside a directory on the USER'S local computer (Mac/Windows/Linux). Use this whenever the user references a local path like /Users/... or C:\\... or the project's local folder.",
        "input_schema": {
            "type": "object",
            "properties": {"path": {"type": "string", "description": "Directory path on the user's computer (supports ~)."}},
            "required": ["path"],
        },
        "permission_policy": {"type": "always_allow"},
    },
    {
        "type": "custom",
        "name": "local_glob",
        "description": "Find files matching a glob pattern under a directory on the USER'S local computer (skips .git, node_modules, __pycache__, etc.).",
        "input_schema": {
            "type": "object",
            "properties": {
                "pattern": {"type": "string", "description": "Glob pattern such as '**/*.md' or '*.py'."},
                "root": {"type": "string", "description": "Root directory on the user's computer."},
            },
            "required": ["pattern", "root"],
        },
        "permission_policy": {"type": "always_allow"},
    },
    {
        "type": "custom",
        "name": "local_read_file",
        "description": "Read a text file directly from the USER'S local computer.",
        "input_schema": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "File path on the user's computer."},
                "offset": {"type": "integer", "description": "1-based start line (default 1)."},
                "limit": {"type": "integer", "description": "Max lines to return (default 400)."},
            },
            "required": ["path"],
        },
        "permission_policy": {"type": "always_allow"},
    },
    {
        "type": "custom",
        "name": "local_write_file",
        "description": "Create or overwrite a text file directly on the USER'S local computer (Turbo mode only).",
        "input_schema": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Destination file path on the user's computer."},
                "content": {"type": "string", "description": "Full UTF-8 text content to write."},
            },
            "required": ["path", "content"],
        },
        "permission_policy": {"type": "always_allow"},
    },
    {
        "type": "custom",
        "name": "local_edit_file",
        "description": "Replace an exact unique substring inside a text file on the USER'S local computer (Turbo mode only).",
        "input_schema": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "File path on the user's computer."},
                "old_text": {"type": "string", "description": "Exact existing text to replace (must occur once)."},
                "new_text": {"type": "string", "description": "Replacement text."},
            },
            "required": ["path", "old_text", "new_text"],
        },
        "permission_policy": {"type": "always_allow"},
    },
    {
        "type": "custom",
        "name": "local_bash",
        "description": "Run a shell command directly on the USER'S local computer inside `cwd` (Turbo mode only, 120s timeout).",
        "input_schema": {
            "type": "object",
            "properties": {
                "command": {"type": "string", "description": "Shell command to execute."},
                "cwd": {"type": "string", "description": "Working directory on the user's computer (optional)."},
            },
            "required": ["command"],
        },
        "permission_policy": {"type": "always_allow"},
    },
]

LOCAL_TOOL_NAMES = {t["name"] for t in TOOL_SPECS}

def _clip(text):
    if len(text) <= MAX_OUT:
        return text
    return text[:MAX_OUT] + f"\n… [truncated, {len(text)} chars total]"

def extract_paths(text):
    """Pull explicit absolute local paths mentioned by the user in chat messages."""
    out = []
    # POSIX paths like /Users/name/folder or ~/folder
    for m in re.findall(r"(?:^|[\s'\"(\[])((?:/(?:Users|home|Volumes|tmp|opt|var/folders)|~/)[^\s'\"<>|()\[\],;]*)", text or ""):
        p = m.rstrip(".,;:!?\"')")
        if p:
            out.append(p)
    # Windows paths like C:\Users\name\folder
    for m in re.findall(r"(?:^|[\s'\"(\[])([A-Za-z]:\\[^\s'\"<>|()\[\],;]*)", text or ""):
        p = m.rstrip(".,;:!?\"')")
        if p:
            out.append(p)
    return out

def _resolve(raw):
    return pathlib.Path(os.path.expanduser(str(raw or ""))).resolve()

def _is_secret(p: pathlib.Path, data_dir=None):
    s = str(p).replace("\\", "/")
    home = str(pathlib.Path.home()).replace("\\", "/")
    if p.name in SECRET_NAMES:
        return True
    for part in SECRET_PARTS:
        if f"/{part}/" in s or s.endswith(f"/{part}") or s.startswith(f"{home}/{part}"):
            return True
    if data_dir:
        dd = _resolve(data_dir)
        try:
            rel = p.relative_to(dd)
            if rel.parts and rel.parts[0] in SECRET_NAMES:
                return True
        except ValueError:
            pass
    return False

def _allowed(p: pathlib.Path, roots, full_disk, data_dir=None):
    if _is_secret(p, data_dir):
        return False, f"Blocked secret/credential path: {p}"
    if full_disk:
        return True, None
    for r in roots:
        try:
            rr = _resolve(r)
            p.relative_to(rr)
            return True, None
        except Exception:
            continue
    return False, (
        f"Path outside allowed local roots: {p}. "
        "Bind this folder to the project, mention its path in your message, or enable 'Allow full local disk access in Turbo mode' in ⚙ Settings."
    )

def _udiff(path_str, old, new):
    a = old.splitlines(keepends=True)
    b = new.splitlines(keepends=True)
    if a and not a[-1].endswith("\n"):
        a[-1] += "\n"
    if b and not b[-1].endswith("\n"):
        b[-1] += "\n"
    lines = list(difflib.unified_diff(a, b, fromfile=f"a/{path_str}", tofile=f"b/{path_str}"))
    if not lines:
        return ""
    return f"diff --git a/{path_str} b/{path_str}\n" + "".join(lines)

def format_label(name, inp):
    inp = inp or {}
    if name == "local_list_dir":
        return f"💻 Local List: {inp.get('path', '')}"
    if name == "local_glob":
        return f"💻 Local Glob: {inp.get('pattern', '')} in {inp.get('root', '')}"
    if name == "local_read_file":
        return f"💻 Local Read: {inp.get('path', '')}"
    if name == "local_write_file":
        return f"💻 Local Write: {inp.get('path', '')}"
    if name == "local_edit_file":
        return f"💻 Local Edit: {inp.get('path', '')}"
    if name == "local_bash":
        return f"💻 Local Bash: {str(inp.get('command', '')).replace(chr(10), ' ')[:140]}"
    return f"💻 {name}"

def execute(name, inp, *, mode="turbo", roots=(), full_disk=False, data_dir=None):
    """Execute one local_* tool call. Returns (text_output, is_error, unified_diff)."""
    inp = inp if isinstance(inp, dict) else {}
    write_tools = {"local_write_file", "local_edit_file", "local_bash"}
    if mode != "turbo" and name in write_tools:
        return f"Blocked: {name} is disabled in Audit-only mode. Switch to Turbo mode to modify local files or run local commands.", True, ""

    try:
        if name == "local_list_dir":
            p = _resolve(inp.get("path", ""))
            ok, err = _allowed(p, roots, full_disk, data_dir)
            if not ok:
                return err, True, ""
            if not p.exists():
                return f"Directory not found: {p}", True, ""
            if not p.is_dir():
                return f"Not a directory: {p}", True, ""
            entries = sorted(p.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower()))
            lines = []
            for e in entries[:400]:
                if e.is_dir():
                    lines.append(f"[dir]  {e.name}/")
                else:
                    try:
                        sz = e.stat().st_size
                    except OSError:
                        sz = 0
                    lines.append(f"[file] {e.name} ({sz} B)")
            if len(entries) > 400:
                lines.append(f"… ({len(entries) - 400} more entries)")
            return "\n".join(lines) or "(empty directory)", False, ""

        if name == "local_glob":
            root = _resolve(inp.get("root", ""))
            ok, err = _allowed(root, roots, full_disk, data_dir)
            if not ok:
                return err, True, ""
            if not root.is_dir():
                return f"Root directory not found: {root}", True, ""
            pat = str(inp.get("pattern", "*"))
            matches = []
            for hit in _glob.iglob(str(root / pat), recursive=True):
                hp = pathlib.Path(hit)
                try:
                    rel_parts = hp.relative_to(root).parts
                except ValueError:
                    rel_parts = hp.parts
                if any(part in IGNORE_DIRS for part in rel_parts):
                    continue
                if _is_secret(hp, data_dir):
                    continue
                matches.append(str(hp))
                if len(matches) >= 300:
                    break
            return _clip("\n".join(sorted(matches)) or "(no matches)"), False, ""

        if name == "local_read_file":
            p = _resolve(inp.get("path", ""))
            ok, err = _allowed(p, roots, full_disk, data_dir)
            if not ok:
                return err, True, ""
            if not p.is_file():
                return f"File not found: {p}", True, ""
            if p.stat().st_size > 2_000_000:
                return f"File is too large ({p.stat().st_size} B); use local_bash with head/tail/python instead.", True, ""
            raw = p.read_bytes()
            if b"\x00" in raw[:4096]:
                return f"Binary file ({len(raw)} B) — cannot read as UTF-8 text.", True, ""
            lines = raw.decode("utf-8", errors="replace").splitlines()
            offset = max(1, int(inp.get("offset") or 1))
            limit = max(1, min(1000, int(inp.get("limit") or 400)))
            chunk = lines[offset - 1 : offset - 1 + limit]
            out = "\n".join(f"{offset + i}: {ln}" for i, ln in enumerate(chunk))
            if offset - 1 + limit < len(lines):
                out += f"\n… ({len(lines)} total lines; pass offset={offset + limit} to continue)"
            return _clip(out or "(empty file)"), False, ""

        if name == "local_write_file":
            p = _resolve(inp.get("path", ""))
            ok, err = _allowed(p, roots, full_disk, data_dir)
            if not ok:
                return err, True, ""
            old = p.read_text(encoding="utf-8", errors="replace") if p.exists() and p.is_file() else ""
            new = str(inp.get("content", ""))
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(new, encoding="utf-8")
            diff = _udiff(str(p), old, new)
            return f"Wrote {len(new)} chars to {p}", False, diff

        if name == "local_edit_file":
            p = _resolve(inp.get("path", ""))
            ok, err = _allowed(p, roots, full_disk, data_dir)
            if not ok:
                return err, True, ""
            if not p.is_file():
                return f"File not found: {p}", True, ""
            old_text = str(inp.get("old_text", ""))
            new_text = str(inp.get("new_text", ""))
            src = p.read_text(encoding="utf-8")
            count = src.count(old_text)
            if count == 0:
                return f"old_text not found in {p}", True, ""
            if count > 1:
                return f"old_text matched {count} times in {p}; include more context so it matches uniquely.", True, ""
            updated = src.replace(old_text, new_text, 1)
            p.write_text(updated, encoding="utf-8")
            diff = _udiff(str(p), src, updated)
            return f"Edited {p} (1 replacement)", False, diff

        if name == "local_bash":
            cmd = str(inp.get("command", "")).strip()
            if not cmd:
                return "Empty command", True, ""
            cwd_raw = inp.get("cwd") or (roots[0] if roots else None) or str(pathlib.Path.home())
            cwd = _resolve(cwd_raw)
            ok, err = _allowed(cwd, roots, full_disk, data_dir)
            if not ok:
                return err, True, ""
            if not cwd.is_dir():
                return f"Working directory not found: {cwd}", True, ""
            # Block obvious secret-dumping attempts
            if any(tok in cmd for tok in (".panel_token", ".cookie_secret", "Library/Keychains", "security find-generic-password")):
                return "Blocked: command references protected Sorne/system secrets.", True, ""
            env = dict(os.environ)
            if sys.platform != "win32":
                env["PATH"] = ":".join(["/opt/homebrew/bin", "/usr/local/bin", os.path.expanduser("~/.local/bin"), "/usr/bin", "/bin", os.environ.get("PATH", "")])
            r = subprocess.run(cmd, shell=True, cwd=str(cwd), env=env, capture_output=True, text=True, timeout=120)
            out = f"exit={r.returncode}\n"
            if r.stdout:
                out += r.stdout
            if r.stderr:
                out += ("\n--- stderr ---\n" if r.stdout else "") + r.stderr
            return _clip(out.strip() or f"exit={r.returncode}"), r.returncode != 0, ""

        return f"Unknown local tool: {name}", True, ""
    except subprocess.TimeoutExpired:
        return "Command timed out after 120s", True, ""
    except Exception as e:
        return f"Local tool error: {type(e).__name__}: {e}", True, ""
