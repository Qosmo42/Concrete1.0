"""Turn chat history from different tools into one redacted, searchable archive inside the vault.

history/<source>/INDEX.md                    one row per conversation
history/<source>/<YYYY>/<date>-<slug>.md     your messages + the assistant's replies (text only), redacted
"""
from __future__ import annotations

import hashlib
import json
import re
import zipfile
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from .redact import redact


@dataclass
class Conversation:
    id: str
    title: str
    date: str  # YYYY-MM-DD
    project: str = ""
    turns: list[tuple[str, str]] = field(default_factory=list)  # (role, text)
    tools: dict[str, int] = field(default_factory=dict)


def slug(s: str, n: int = 50) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:n] or "untitled"


def _date(v) -> str:
    if v in (None, ""):
        return "0000-00-00"
    if isinstance(v, (int, float)):
        return datetime.fromtimestamp(v, tz=UTC).strftime("%Y-%m-%d")
    return str(v)[:10]


def write_archive(convs: list[Conversation], out: Path, max_chars: int | None = None) -> int:
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for c in sorted(convs, key=lambda c: c.date, reverse=True):
        if not c.turns:
            continue
        title = redact(c.title or next((t for r, t in c.turns if r == "user"), "")[:80]).replace("\n", " ")
        date = c.date if re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", c.date) else "0000-00-00"
        key = hashlib.sha256(c.id.encode()).hexdigest()[:20]
        path = out / date[:4] / f"{date}-{slug(title)}-{key}.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        md = [f"# {title}", "", f"- date: {c.date}", f"- id: `{c.id}`"]
        if c.project:
            md.append(f"- project: `{redact(c.project)}`")
        if c.tools:
            md.append(f"- tools: {', '.join(f'{k}×{v}' for k, v in sorted(c.tools.items(), key=lambda x: -x[1])[:8])}")
        md.append("")
        for role, text in c.turns:
            text = redact(text.strip())
            if max_chars is not None and len(text) > max_chars:
                text = text[:max_chars] + " …[truncated]"
            md += [f"## {'You' if role == 'user' else 'Assistant'}", "", text, ""]
        path.write_text("\n".join(md), encoding="utf-8")
        users = sum(1 for r, _ in c.turns if r == "user")
        rows.append(f"| {c.date} | {title.replace('|', '/')} | {users} | [{path.name}]({path.relative_to(out).as_posix()}) |")
    (out / "INDEX.md").write_text("# Conversation index\n\n| Date | Title | Your messages | File |\n|---|---|---:|---|\n"
                                  + "\n".join(rows) + "\n", encoding="utf-8")
    return len(rows)


def _load_json_from(path: Path, name: str):
    if path.is_file() and path.suffix == ".zip":
        with zipfile.ZipFile(path) as z:
            member = next((m for m in z.namelist() if m.endswith(name)), None)
            if not member:
                raise FileNotFoundError(f"{name} not found in {path}")
            return json.loads(z.read(member))
    f = path if path.is_file() else next(path.rglob(name), None)
    if not f:
        raise FileNotFoundError(f"{name} not found under {path}")
    return json.loads(Path(f).read_text(encoding="utf-8"))


# ---- ChatGPT data export ------------------------------------------------------------------
def parse_chatgpt(path: Path) -> list[Conversation]:
    out = []
    for conv in _load_json_from(path, "conversations.json"):
        mapping = conv.get("mapping") or {}
        node = conv.get("current_node")
        chain = []
        while node and node in mapping:  # follow the visible branch back to the root
            chain.append(mapping[node])
            node = mapping[node].get("parent")
        c = Conversation(id=str(conv.get("id") or conv.get("conversation_id") or len(out)),
                         title=conv.get("title") or "", date=_date(conv.get("create_time")))
        for n in reversed(chain):
            m = n.get("message") or {}
            role = (m.get("author") or {}).get("role")
            content = m.get("content") or {}
            if role not in ("user", "assistant") or content.get("content_type") not in ("text", "multimodal_text"):
                continue
            if (m.get("metadata") or {}).get("is_visually_hidden_from_conversation"):
                continue
            text = "\n".join(p for p in content.get("parts", []) if isinstance(p, str)).strip()
            if text:
                c.turns.append((role, text))
        out.append(c)
    return out


# ---- Claude.ai data export ----------------------------------------------------------------
def parse_claude_export(path: Path) -> list[Conversation]:
    return claude_records(_load_json_from(path, "conversations.json"))


def claude_records(records):
    out = []
    for conv in records:
        c = Conversation(id=str(conv.get("uuid", len(out))), title=conv.get("name") or "", date=_date(conv.get("created_at")))
        project = conv.get("project_uuid") or conv.get("project_id") or conv.get("project") or ""
        if isinstance(project, dict):
            project = project.get("uuid") or project.get("id") or project.get("name") or ""
        c.project = str(project)
        for m in conv.get("chat_messages", []):
            role = "user" if m.get("sender") == "human" else "assistant"
            text = m.get("text") or "\n".join(b.get("text", "") for b in _blocks(m.get("content")) if isinstance(b, dict) and b.get("type") == "text")
            if text.strip():
                c.turns.append((role, text))
        out.append(c)
    return out


# ---- Claude Code local sessions (~/.claude/projects/*/*.jsonl) ------------------------------
_NOISE = ("<command-", "<local-command", "<system-reminder", "Caveat:", "[Request interrupted")


def _blocks(content):
    if isinstance(content, str):
        return [{"type": "text", "text": content}]
    return content if isinstance(content, list) else []


def parse_claude_code(projects_dir: Path) -> list[Conversation]:
    out = []
    for f in sorted(projects_dir.glob("*/*.jsonl")):
        c = Conversation(id=f.stem, title="", date="")
        for line in f.open(encoding="utf-8", errors="ignore"):
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            t = r.get("type")
            if t == "ai-title":
                c.title = r.get("aiTitle", "")
            elif t == "summary" and not c.title:
                c.title = r.get("summary", "")
            if t not in ("user", "assistant") or "message" not in r or r.get("isSidechain"):
                continue
            c.date = c.date or _date(r.get("timestamp"))
            c.project = c.project or r.get("cwd", "")
            blocks = _blocks(r["message"].get("content"))
            if t == "user":
                if r.get("isMeta") or (r.get("origin") or {}).get("kind", "human") != "human":
                    continue
                texts = [b.get("text", "") for b in blocks if b.get("type") == "text"]
                if texts and not texts[0].lstrip().startswith(_NOISE):
                    c.turns.append(("user", "\n".join(texts)))
                continue
            for b in blocks:
                if b.get("type") == "text" and b.get("text", "").strip():
                    c.turns.append(("assistant", b["text"]))
                elif b.get("type") == "tool_use":
                    c.tools[b.get("name", "?")] = c.tools.get(b.get("name", "?"), 0) + 1
        if c.turns:
            c.date = c.date or "0000-00-00"
            out.append(c)
    return out
