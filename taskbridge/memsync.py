"""Copy harness memories from this host into the shared memory MCP inbox (basic-memory `save_memory`).

Incremental: a file is re-read only when its mtime/size changed, and an entry (file or section) is sent only when
its hash changed. A changed entry is a new note whose provenance names the note it supersedes; nothing is
overwritten. Entries that look like they hold a secret are never sent; the ledger records that, never the text.

State (cursor + ledger) lives in <data_root>/memsync/, outside the Vault: it is runtime state.
CLI (hooks): python -m taskbridge.memsync --config ~/.config/taskbridge/node.json [--harness codex] [--dry-run]
"""

from __future__ import annotations

import argparse
import fcntl
import glob
import hashlib
import json
import logging
import os
import re
import socket
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

log = logging.getLogger("taskbridge.memsync")

MAX_CONTENT = 44_000  # gateway limit is 48 KiB of content; leave room for the provenance block
SECRET = re.compile(
    r"sk-[A-Za-z0-9_-]{20,}|gh[p]_[A-Za-z0-9]{20,}|github_pa[t]_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}"
    r"|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}"
    r"|\b\d{8,10}:[A-Za-z0-9_-]{35}\b"  # Telegram bot token
    r"|https?://[^\s/]+/(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{24,}(?![A-Za-z0-9_-])"  # token in URL path
    r"|(?i:(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['\"]?[A-Za-z0-9+/_.-]{16,})")
PERSONAL = re.compile(r"^\s*type:\s*user\s*$", re.M)  # Claude Code memory of type user


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sections(text: str, split: str | None) -> Iterator[tuple[str, str]]:
    """Yield (section title, text). split=None: whole file; else a heading prefix such as '# Task Group'."""
    if not split:
        yield "", text
        return
    starts = [m.start() for m in re.finditer(rf"^{re.escape(split)}", text, re.M)]
    for i, start in enumerate(starts):
        chunk = text[start:starts[i + 1] if i + 1 < len(starts) else len(text)]
        yield chunk.splitlines()[0].lstrip("# ").strip(), chunk


def title_of(path: Path, text: str) -> str:
    match = re.search(r"^name:\s*(.+)$", text, re.M) or re.search(r"^#\s+(.+)$", text, re.M)
    return match.group(1).strip() if match else path.stem


class Inbox:
    """Minimal Streamable HTTP MCP client for the memory gateway."""

    def __init__(self, url: str):
        self.url, self.session, self.ids = url, None, 0

    def _post(self, body: dict[str, Any]) -> dict[str, Any] | None:
        headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
        if self.session:
            headers["Mcp-Session-Id"] = self.session
        with urllib.request.urlopen(urllib.request.Request(self.url, json.dumps(body).encode(), headers), timeout=30) as r:
            self.session = r.headers.get("Mcp-Session-Id") or self.session
            raw = r.read().decode()
        data = [line[5:].strip() for line in raw.splitlines() if line.startswith("data:")]
        text = data[-1] if data else raw
        return json.loads(text) if text.strip() else None

    def call(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        if self.session is None and method != "initialize":
            self.call("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                     "clientInfo": {"name": "taskbridge-memsync", "version": "1"}})
            self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        self.ids += 1
        reply = self._post({"jsonrpc": "2.0", "id": self.ids, "method": method, "params": params}) or {}
        if "error" in reply:
            raise RuntimeError(reply["error"].get("message", "MCP error"))
        return reply.get("result", {})

    def save(self, **arguments: Any) -> dict[str, Any]:
        result = self.call("tools/call", {"name": "save_memory", "arguments": arguments})
        if result.get("isError"):
            raise RuntimeError(" ".join(c.get("text", "") for c in result.get("content", []))[:300])
        return result.get("structuredContent") or {}


class MemSync:
    def __init__(self, config: dict[str, Any], node: str, data_root: Path, inbox: Any = None):
        self.sources = config.get("sources", [])
        self.node = node
        self.dir = data_root / "memsync"
        self.dir.mkdir(parents=True, exist_ok=True)
        self.inbox = inbox or Inbox(config["url"])
        self.host = config.get("host") or node or socket.gethostname()

    def _load(self) -> dict[str, Any]:
        try:
            return json.loads((self.dir / "state.json").read_text())
        except (FileNotFoundError, ValueError):
            return {"files": {}, "entries": {}}

    def _save(self, state: dict[str, Any]) -> None:
        tmp = self.dir / "state.json.tmp"
        tmp.write_text(json.dumps(state, indent=1, sort_keys=True))
        os.replace(tmp, self.dir / "state.json")

    def _event(self, **event: Any) -> None:
        with open(self.dir / "ledger.jsonl", "a", encoding="utf-8") as handle:
            handle.write(json.dumps({"at": now(), "host": self.host, **event}) + "\n")

    def entries(self, harness: str | None, state: dict[str, Any], force: bool) -> Iterator[dict[str, Any]]:
        for source in self.sources:
            if harness and source["harness"] != harness:
                continue
            exclude = set(source.get("exclude", []))
            for pattern in source["paths"]:
                for name in sorted(glob.glob(os.path.expanduser(pattern))):
                    path = Path(name)
                    if path.name in exclude or not path.is_file():
                        continue
                    stat = path.stat()
                    cursor = [stat.st_mtime_ns, stat.st_size]
                    if not force and state["files"].get(name) == cursor:
                        continue
                    text = path.read_text(encoding="utf-8", errors="replace")
                    for heading, chunk in sections(text, source.get("split")):
                        session = re.search(r"thread_id=([0-9a-f-]{36})", chunk)
                        yield {"source": source, "path": name, "cursor": cursor, "text": chunk.strip(),
                               "key": f"{name}#{heading}" if heading else name,
                               "title": heading or title_of(path, text),
                               "session": session.group(1) if session else (path.parent.parent.name
                                                                            if source["harness"] == "claude" else ""),
                               "scope": source.get("scope") or ("personal" if PERSONAL.search(chunk) else "shared")}
                    yield {"path": name, "cursor": cursor, "done": True}

    def run(self, harness: str | None = None, dry_run: bool = False, force: bool = False) -> dict[str, int]:
        counts = {"sent": 0, "unchanged": 0, "blocked": 0, "failed": 0}
        with open(self.dir / "lock", "w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            state = self._load()
            failed_files: set[str] = set()
            for entry in self.entries(harness, state, force):
                if entry.get("done"):
                    if not dry_run and entry["path"] not in failed_files:
                        state["files"][entry["path"]] = entry["cursor"]
                    continue
                digest = hashlib.sha256(entry["text"].encode()).hexdigest()
                previous = state["entries"].get(entry["key"], {})
                if previous.get("hash") == digest or not entry["text"]:
                    counts["unchanged"] += 1
                    continue
                harness_name = entry["source"]["harness"]
                if SECRET.search(entry["text"]):
                    counts["blocked"] += 1
                    if not dry_run:
                        self._event(event="blocked_secret", harness=harness_name, key=entry["key"], sha256=digest)
                        state["entries"][entry["key"]] = {**previous, "hash": digest, "blocked": True}
                    continue
                if dry_run:
                    counts["sent"] += 1
                    continue
                try:
                    notes = self._send(entry, digest, previous.get("note"))
                except Exception as exc:  # keep the cursor so the file is retried next run
                    counts["failed"] += 1
                    failed_files.add(entry["path"])
                    self._event(event="failed", harness=harness_name, key=entry["key"], error=str(exc)[:200])
                    continue
                counts["sent"] += 1
                state["entries"][entry["key"]] = {"hash": digest, "note": notes[-1], "synced_at": now(),
                                                  "scope": entry["scope"]}
                self._event(event="sent", harness=harness_name, key=entry["key"], sha256=digest,
                            scope=entry["scope"], note=notes[-1], supersedes=previous.get("note"))
            if not dry_run:
                self._save(state)
        return counts

    def _send(self, entry: dict[str, Any], digest: str, supersedes: str | None) -> list[str]:
        harness, text = entry["source"]["harness"], entry["text"]
        parts = [text[i:i + MAX_CONTENT] for i in range(0, len(text), MAX_CONTENT)] or [""]
        notes = []
        for number, part in enumerate(parts, 1):
            suffix = f" ({number}/{len(parts)})" if len(parts) > 1 else ""
            provenance = {"source": "taskbridge-memsync", "harness": harness, "host": self.host,
                          "path": entry["key"].replace(os.path.expanduser("~"), "~"), "session": entry["session"],
                          "sha256": digest, "synced_at": now(), "supersedes": supersedes}
            block = "\n".join(f"  {k}: {v}" for k, v in provenance.items() if v)
            title = re.sub(r"\s+", " ", re.sub(r"[/\\\x00]|\.\.", " ", entry["title"])).strip()  # writer rejects paths
            result = self.inbox.save(
                title=(title[:110 - len(suffix)] + suffix).strip() or harness,
                content=f"{part}\n\n---\nprovenance:\n{block}\n",
                scope=entry["scope"], category=f"memsync-{harness}",
                source=f"memsync {harness}@{self.host} sha256:{digest[:12]}"[:160])
            notes.append(str(result.get("path") or result.get("file") or result.get("filename")
                             or result.get("id") or result.get("title") or digest[:12]))
        return notes


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--config", default="~/.config/taskbridge/node.json")
    parser.add_argument("--harness")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true", help="re-read files even if their mtime is unchanged")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    config = json.loads(Path(os.path.expanduser(args.config)).read_text())
    if not config.get("memsync"):
        print("memsync not configured")
        return 0
    data_root = Path(os.path.expanduser(config.get("data_root", "~/.local/share/taskbridge")))
    counts = MemSync(config["memsync"], config["name"], data_root).run(args.harness, args.dry_run, args.force)
    print(json.dumps(counts))
    return 1 if counts["failed"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
