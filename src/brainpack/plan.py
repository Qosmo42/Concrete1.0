"""Plan/apply engine. Targets describe *what* they want; this module decides how to write it safely.

Guarantees
- Files you wrote yourself are never overwritten: brainpack edits only a marked block inside them,
  or JSON keys it created, or files it created itself (tracked by hash in <vault>/.brainpack/state.json).
- Every existing file is backed up before its first modification.
- A file brainpack created is removed on a later sync only if it is unchanged since brainpack wrote it.
- `--dry-run` shows the plan without touching anything.
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import time
from dataclasses import dataclass, field
from pathlib import Path

MARK = "brainpack"


def sha(data: str | bytes) -> str:
    return hashlib.sha256(data.encode() if isinstance(data, str) else data).hexdigest()[:16]


@dataclass
class FileOp:
    """A whole file owned by brainpack (skills, agents, commands, rules)."""
    path: Path
    content: str | bytes


@dataclass
class BlockOp:
    """A marked block inside a file the user may also edit (CLAUDE.md, AGENTS.md, config.toml)."""
    path: Path
    content: str
    comment: str = "html"  # html: <!-- -->   hash: #


@dataclass
class JsonOp:
    """Entries merged into one object key of a JSON file (e.g. mcpServers)."""
    path: Path
    key: str
    entries: dict


@dataclass
class Change:
    action: str  # create | update | remove | unchanged | skip
    path: Path
    detail: str = ""


@dataclass
class Result:
    changes: list[Change] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)


def block_markers(comment: str) -> tuple[str, str]:
    if comment == "hash":
        return f"# >>> {MARK} (managed: edit your vault, not this block) >>>", f"# <<< {MARK} <<<"
    return (f"<!-- >>> {MARK} (managed: edit your vault, not this block) >>> -->", f"<!-- <<< {MARK} <<< -->")


def apply_block(existing: str, content: str, comment: str) -> str:
    start, end = block_markers(comment)
    block = f"{start}\n{content.rstrip()}\n{end}\n"
    pat = re.compile(re.escape(start) + r".*?" + re.escape(end) + r"\n?", re.DOTALL)
    if pat.search(existing):
        return pat.sub(lambda _: block, existing, count=1)
    if not existing.strip():
        return block
    return existing.rstrip() + "\n\n" + block


def strip_block(existing: str, comment: str) -> str:
    start, end = block_markers(comment)
    return re.sub(r"\n*" + re.escape(start) + r".*?" + re.escape(end) + r"\n?", "\n", existing, flags=re.DOTALL).strip() + "\n"


class Engine:
    def __init__(self, vault_root: Path, dry_run: bool = False, force: bool = False):
        self.state_dir = vault_root / ".brainpack"
        self.state_file = self.state_dir / "state.json"
        self.state = json.loads(self.state_file.read_text(encoding="utf-8")) if self.state_file.exists() else {}
        self.dry_run, self.force = dry_run, force
        self.backup_dir = self.state_dir / "backups" / time.strftime("%Y%m%d-%H%M%S")

    # ---- helpers -------------------------------------------------------------------------
    def _backup(self, path: Path):
        if self.dry_run or not path.exists():
            return
        dest = self.backup_dir / str(path.resolve()).lstrip("/").replace(":", "")
        if not dest.exists():
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, dest)

    def _write(self, path: Path, data: str | bytes):
        if self.dry_run:
            return
        path.parent.mkdir(parents=True, exist_ok=True)
        # bytes, never text mode: no newline translation, so hashes match on every OS
        path.write_bytes(data if isinstance(data, bytes) else data.encode("utf-8"))

    # ---- main ----------------------------------------------------------------------------
    def state_keys(self) -> list[str]:
        return list(self.state)

    def run(self, key: str, ops: list, notes: list[str] | None = None, root: Path | None = None) -> Result:
        """key identifies target+scope, e.g. 'claude:global' or 'cursor:/path/to/project'."""
        self.root = root
        res = Result(notes=list(notes or []))
        prev = self.state.get(key, {"files": {}, "json": {}, "blocks": []})
        new = {"files": {}, "json": {}, "blocks": []}

        for op in ops:
            if isinstance(op, FileOp):
                self._file(op, prev, new, res)
            elif isinstance(op, BlockOp):
                self._block(op, new, res)
            elif isinstance(op, JsonOp):
                self._json(op, prev, new, res)

        # remove files we created earlier that are no longer wanted
        for p, h in prev.get("files", {}).items():
            if p in new["files"]:
                continue
            path = Path(p)
            if not path.exists():
                continue
            if sha(path.read_bytes()) != h:
                res.changes.append(Change("skip", path, "no longer in vault, but edited by you: kept"))
                continue
            res.changes.append(Change("remove", path))
            if not self.dry_run:
                path.unlink()
                _prune_empty(path.parent, self.root)
        # release JSON entries we created earlier in files no longer targeted
        for p, keys in prev.get("json", {}).items():
            path = Path(p)
            if p in new["json"] or not path.exists():
                continue
            try:
                data = json.loads(path.read_text(encoding="utf-8") or "{}")
            except json.JSONDecodeError:
                continue
            gone = [n for k, names in keys.items() for n in names if n in data.get(k, {})]
            if not gone:
                continue
            for k, names in keys.items():
                for n in names:
                    data.get(k, {}).pop(n, None)
            res.changes.append(Change("update", path, "removed " + ", ".join(gone)))
            if not self.dry_run:
                self._backup(path)
                if all(k in keys and not v for k, v in data.items()):  # nothing of the user's left
                    path.unlink()
                    _prune_empty(path.parent, self.root)
                else:
                    path.write_bytes((json.dumps(data, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))
        # remove blocks from files no longer targeted
        for p in prev.get("blocks", []):
            if p in new["blocks"] or not Path(p).exists():
                continue
            path = Path(p)
            text = path.read_text(encoding="utf-8")
            for style in ("html", "hash"):
                if block_markers(style)[0] in text:
                    res.changes.append(Change("update", path, "managed block removed"))
                    if not self.dry_run:
                        self._backup(path)
                        rest = strip_block(text, style)
                        if rest.strip():
                            path.write_bytes(rest.encode("utf-8"))
                        else:
                            path.unlink()
                            _prune_empty(path.parent, self.root)

        if not self.dry_run:
            if any(new.values()):
                self.state[key] = new
            else:
                self.state.pop(key, None)
            self.state_dir.mkdir(parents=True, exist_ok=True)
            self.state_file.write_text(json.dumps(self.state, indent=1, sort_keys=True), encoding="utf-8")
        return res

    def _file(self, op: FileOp, prev, new, res: Result):
        p, data = op.path, op.content
        h = sha(data)
        sp = str(p)
        if p.exists():
            cur = p.read_bytes()
            if sha(cur) == h:
                res.changes.append(Change("unchanged", p))
                if sp in prev["files"]:  # never claim a file the user made, even if identical
                    new["files"][sp] = h
                return
            owned = prev["files"].get(sp) == sha(cur)
            if not owned and not self.force:
                res.changes.append(Change("skip", p, "exists and was not created by brainpack (use --force)"))
                return
            self._backup(p)
            res.changes.append(Change("update", p))
        else:
            res.changes.append(Change("create", p))
        self._write(p, data)
        new["files"][sp] = h

    def _block(self, op: BlockOp, new, res: Result):
        p = op.path
        cur = p.read_bytes().decode("utf-8") if p.exists() else ""
        out = apply_block(cur, op.content, op.comment)
        new["blocks"].append(str(p))
        if out == cur:
            res.changes.append(Change("unchanged", p))
            return
        res.changes.append(Change("update" if p.exists() else "create", p, "managed block"))
        self._backup(p)
        self._write(p, out)

    def _json(self, op: JsonOp, prev, new, res: Result):
        p = op.path
        sp = str(p)
        try:
            data = json.loads(p.read_text(encoding="utf-8")) if p.exists() and p.read_text(encoding="utf-8").strip() else {}
        except json.JSONDecodeError:
            res.changes.append(Change("skip", p, "not valid JSON (comments?) — add servers by hand, see `brainpack show mcp`"))
            return
        obj = data.setdefault(op.key, {})
        owned_before = set(prev.get("json", {}).get(sp, {}).get(op.key, []))
        owned_now = []
        for name, spec in op.entries.items():
            if name in obj and name not in owned_before and obj[name] != spec and not self.force:
                res.notes.append(f"{p}: '{name}' already defined by you — left as is")
                continue
            obj[name] = spec
            owned_now.append(name)
        for name in owned_before - set(op.entries):
            obj.pop(name, None)
        new["json"].setdefault(sp, {})[op.key] = owned_now
        out = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
        cur = p.read_text(encoding="utf-8") if p.exists() else None
        if cur is not None and json.loads(cur or "{}") == data:
            res.changes.append(Change("unchanged", p))
            return
        res.changes.append(Change("update" if cur is not None else "create", p, f"{op.key}: {', '.join(owned_now) or '—'}"))
        self._backup(p)
        self._write(p, out)


def _prune_empty(d: Path, root: Path | None = None):
    """Remove empty folders upwards, but never `root`, its direct children (~/.claude, <project>/.github), or above."""
    if root is None:
        return
    root = root.resolve()
    try:
        while d.is_dir() and not any(d.iterdir()) and root in d.resolve().parents and d.resolve().parent != root:
            d.rmdir()
            d = d.parent
    except OSError:
        pass
