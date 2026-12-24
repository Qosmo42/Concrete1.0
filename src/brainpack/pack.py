"""Immutable private snapshots. Never write into a live vault or follow export links."""
import hashlib
import html
import json
import re
import shutil
import stat
import tempfile
import zipfile
from collections import Counter
from pathlib import Path

from . import history
from .redact import redact
from .vault import VaultError

LIMIT = 512 * 1024**2


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def encode(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, indent=2)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(data, encoding="utf-8", newline="\n")


def files(path):
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError(f"Linked input refused: {path.name}")
    if path.is_file():
        yield path
    elif path.is_dir():
        for child in sorted(path.iterdir()):
            if child.name == ".git":
                raise ValueError("Choose a dedicated export folder outside Git")
            yield from files(child)
    else:
        raise ValueError("Only ordinary files are supported")


def inventory(root):
    return {f.relative_to(root).as_posix(): digest(f) for f in files(root) if f != root / "manifest.json"}


def verify(root):
    manifest = root / "manifest.json"
    if manifest.is_symlink() or not manifest.is_file():
        raise ValueError("Missing or linked manifest")
    data = json.loads(manifest.read_bytes())
    actual = inventory(root)
    if not actual or not isinstance(data, dict) or data.get("format") != 1 or actual != data.get("files"):
        raise ValueError("Snapshot changed or incomplete")
    sources = json.loads((root / "sources.json").read_bytes())
    if not isinstance(sources, dict) or not sources:
        raise ValueError("Missing source records")
    for sha in sources.values():
        if not isinstance(sha, str) or actual.get(f"originals/{sha}") != sha:
            raise ValueError("Original missing or corrupt")
    return digest(manifest)


def documents(name, path):
    """Read only known members. Never use a member name as a filesystem path."""
    pattern = r"(conversations|projects|memories|memory|artifacts|attachments|files)(?:[_-]\d+)?\.json|memory\.md|handoff\.md"

    def kind(label):
        base = label.replace("\\", "/").split("/")[-1].lower()
        return base if re.fullmatch(pattern, base) else None

    if name.lower().endswith(".zip"):
        with zipfile.ZipFile(path) as archive:
            for entry in archive.infolist():
                key = kind(entry.filename)
                if key:
                    with archive.open(entry) as stream:
                        yield key, stream.read(LIMIT + 1), entry.filename
                elif not entry.is_dir():
                    yield None, None, entry.filename
    elif key := kind(name):
        if path.stat().st_size > LIMIT:
            raise ValueError("Metadata file too large")
        yield key, path.read_bytes(), name


def collect(value, source, assets):
    if isinstance(value, list):
        for item in value:
            collect(item, source, assets)
    elif isinstance(value, dict):
        if value.get("type") == "artifact" or value.get("name") == "artifacts":
            assets.append(("artifact", source, value.get("input") or value))
        for key, child in value.items():
            if key in {"attachments", "files", "artifacts", "artifact", "attachment"} and child:
                parts = child if isinstance(child, list) else [child]
                assets.extend((key, source, part) for part in parts)
            elif isinstance(child, dict | list):
                collect(child, source, assets)


def render(root, inputs):
    review = root / "review"
    counts = Counter()
    conversations, projects, memories, assets, members = [], {}, [], [], []
    seen = set()
    budget = LIMIT * 2
    for name, sha in inputs.items():
        path = root / "originals" / sha
        if (root / "profile").exists():
            continue
        for key, raw, member in documents(name, path):
            source = f"{name} :: {member}"
            members.append(source)
            if not key:
                continue
            budget -= len(raw)
            if len(raw) > LIMIT or budget < 0:
                raise ValueError("Metadata limit exceeded. Split the export into smaller snapshots.")
            if key.endswith(".md"):
                memories.append(raw.decode("utf-8-sig"))
                continue
            category = re.split(r"[-_.]", key)[0]
            data = json.loads(raw)
            if isinstance(data, dict) and category in data:
                data = data[category]
            records = data if isinstance(data, list) else [data]
            for record in records:
                fingerprint = hashlib.sha256(encode(record).encode()).hexdigest()
                if (category, fingerprint) in seen:
                    counts["duplicate records"] += 1
                    continue
                seen.add((category, fingerprint))
                if category == "conversations":
                    if not isinstance(record, dict) or not isinstance(record.get("chat_messages"), list):
                        raise ValueError("Expected Claude conversations with chat_messages")
                    [chat] = history.claude_records([record])
                    chat.id = str(record.get("uuid") or "unknown") + ":" + fingerprint
                    conversations.append(chat)
                    counts["source messages"] += len(record["chat_messages"])
                    counts["text messages"] += len(chat.turns)
                    collect(record, chat.id, assets)
                elif category == "projects":
                    if not isinstance(record, dict):
                        raise ValueError("Expected project objects")
                    pid = str(record.get("uuid") or record.get("id") or fingerprint)
                    projects.setdefault(pid, []).append(record)
                    collect(record, pid, assets)
                elif category in {"memory", "memories"}:
                    memories.append(record if isinstance(record, str) else encode(record))
                else:
                    assets.append((category, source, record))

    counts["messages without text"] = counts["source messages"] - counts["text messages"]
    counts["conversations"] = len(conversations)
    counts["indexed chats"] = history.write_archive(conversations, review / "history")
    counts["memory entries"] = len(memories)
    if memories:
        write(review / "memory.md", redact("\n\n".join(memories)))
    groups = {pid: [] for pid in projects}
    research = []
    for memory in memories:
        for line in memory.splitlines():
            if re.match(r"(?i)^(decision|finding):", line):
                research.append(f"[memory] {line}")
    for chat in conversations:
        groups.setdefault(chat.project, []).append(chat)
        for role, message in chat.turns:
            for line in message.splitlines():
                if re.match(r"(?i)^\s*[*# >-]*(decision|hypothesis|method|finding|limitation|next step|open question)s?\s*:", line):
                    research.append(f"[{chat.id} | {role}] {line}")
    write(review / "research.md", "# Candidate excerpts for review\n\n" + redact("\n\n".join(research)))
    counts["research excerpts"] = len(research)
    counts["projects"] = len(groups) - int("" in groups)
    counts["unassigned chats"] = len(groups.get("", []))
    for i, (pid, chats) in enumerate(groups.items()):
        title = pid or "Unassigned"
        metadata = projects.get(pid, [])
        if metadata:
            title = metadata[0].get("name") or title
        content = [f"# {title}", encode(metadata)]
        for chat in chats:
            content.append(f"## {chat.title} ({chat.date})\n\n{chat.id}")
            content.extend(f"### {role}\n\n{text}" for role, text in chat.turns)
        write(review / "projects" / f"{i:04}.md", redact("\n\n".join(content)))
    refs = []
    for i, (kind, source, item) in enumerate(assets):
        body = None
        if isinstance(item, dict):
            body = next((item[k] for k in ("content", "extracted_content", "code", "text")
                         if isinstance(item.get(k), str) and item[k]), None)
        status = "check original"
        if body:
            status = f"embedded/{i}.txt"
            write(root / status, body)
            counts["embedded texts"] += 1
        else:
            counts["unresolved references"] += 1
        refs.append(dict(kind=kind, source=source, status=status, record=item))
    write(root / "assets.json", encode(refs))
    write(root / "members.json", encode(members))
    counts["input files"] = len(inputs)
    counts["duplicate files"] = len(inputs) - len(set(inputs.values()))
    write(root / "report.json", encode(counts))
    cards = "".join(f"<article><b>{v}</b>{html.escape(k)}</article>" for k, v in sorted(counts.items()))
    write(root / "index.html", """<!doctype html><meta charset=utf-8><title>BrainPack | Snapshot</title>
<meta name=viewport content="width=device-width, initial-scale=1">
<style>body{background:#102e33;color:#effaf8;font:17px system-ui;margin:6% auto;width:88%;max-width:980px}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
article{background:#204147;padding:20px;border-radius:12px}b{display:block;font-size:2rem;color:#97f4ce}
a{color:#97f4ce}p{line-height:1.6}</style><small>BRAINPACK / PRIVATE</small><h1>Snapshot review</h1>
<p>Counts cover supplied files only. Check missing originals and messages without text before moving.</p>
<main>""" + cards + """</main><p><a href="review/history/INDEX.md">Chat index</a> &nbsp;
<a href="assets.json">Asset inventory</a> &nbsp; <a href="review/research.md">Research excerpts</a>
&nbsp; <a href="sources.json">Original file map</a></p>Keep this folder private. Review derived files before sharing.""")
    return counts


PROFILES = {
    "claude-code": (".claude", ("CLAUDE.md", "skills", "agents", "commands")),
    "codex": (".codex", ("AGENTS.md", "skills", "prompts")),
    "gemini": (".gemini", ("GEMINI.md", "commands")),
}


def selected(source, profile):
    if not profile:
        yield from files(source)
        return
    if source.is_symlink() or getattr(source.lstat(), "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError("Linked profile refused")
    for name in PROFILES[profile][1]:
        path = source / name
        if path.exists():
            for child in files(path):
                if not any(part.startswith(".") or part == "__pycache__" for part in child.relative_to(source).parts):
                    yield child


def pack(source, destination, profile=None):
    source, destination = source.absolute(), destination.resolve()
    if destination.is_relative_to(source.resolve()):
        raise ValueError("Destination must be outside the input")
    if any((p / "brain.yaml").exists() or (p / ".git").exists() for p in (destination, *destination.parents)):
        raise ValueError("Keep private snapshots outside repositories and live vaults")
    inputs = {f.relative_to(source.parent if source.is_file() else source).as_posix(): (f, digest(f)) for f in selected(source, profile)}
    if not inputs:
        raise ValueError("No inputs")
    mapping = {name: sha for name, (_, sha) in inputs.items()}
    snapshot = destination / hashlib.sha256(encode([profile, mapping]).encode()).hexdigest()[:24]
    if snapshot.exists():
        verify(snapshot)
        if json.loads((snapshot / "sources.json").read_bytes()) != mapping:
            raise ValueError("Snapshot does not match the selected inputs")
        return snapshot
    destination.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination) as tmp:
        root = Path(tmp) / "snapshot"
        (root / "originals").mkdir(parents=True)
        for f, sha in inputs.values():
            target = root / "originals" / sha
            if not target.exists():
                shutil.copyfile(f, target)
                if digest(target) != sha:
                    raise ValueError("Source changed during copy")
        write(root / "sources.json", encode(mapping))
        if profile:
            for name, sha in mapping.items():
                target = root / "profile" / PROFILES[profile][0] / name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(root / "originals" / sha, target)
        render(root, mapping)
        write(root / "manifest.json", encode({"format": 1, "files": inventory(root)}))
        verify(root)
        root.rename(snapshot)
    return snapshot


def restore(root, output):
    """Rebuild the source tree only in a fresh directory, never in place."""
    verify(root)
    mapping = json.loads((root / "sources.json").read_bytes())
    if not isinstance(mapping, dict) or not mapping:
        raise ValueError("Invalid source map")
    output = output.absolute()
    if output.exists() or output.is_symlink() or output.resolve().is_relative_to(root.resolve()):
        raise ValueError("Choose a new directory outside the snapshot")
    if any((p / "brain.yaml").exists() or (p / ".git").exists() for p in output.parents):
        raise ValueError("Restore outside repositories and live vaults")
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp) / "restored"
        for name, sha in mapping.items():
            parts = name.split("/")
            if any(part in {"", ".", ".."} or ":" in part or chr(92) in part or part.lower() == ".git" for part in parts):
                raise ValueError("Unsafe source path")
            if not isinstance(sha, str) or not re.fullmatch("[a-f0-9]{64}", sha):
                raise ValueError("Invalid digest")
            path = stage.joinpath(*parts)
            if not path.resolve().is_relative_to(stage.resolve()) or path.exists():
                raise ValueError("Invalid or colliding path")
            path.parent.mkdir(parents=True, exist_ok=True)
            with (root / "originals" / sha).open("rb") as src, path.open("xb") as dest:
                shutil.copyfileobj(src, dest)
            if digest(path) != sha:
                raise ValueError("Recovered bytes do not match")
        stage.rename(output)


def run(args):
    try:
        if args.cmd == "restore":
            restore(args.snapshot, args.output)
            print(f"Restored and checked {args.output}")
            return
        if args.cmd == "self-pack":
            root = pack(Path.home() / PROFILES[args.profile][0], args.output, args.profile)
        elif args.cmd == "pack":
            root = pack(args.input, args.output)
        else:
            root = args.snapshot
        checksum = verify(root)
        print(f"Verified files in {root}\nManifest SHA256 {checksum}")
        if args.cmd != "verify":
            print((root / "report.json").read_text("utf-8"))
    except (OSError, ValueError, RuntimeError, TypeError, AttributeError, zipfile.BadZipFile) as exc:
        raise VaultError(str(exc)) from exc


def register(sub):
    parser = sub.add_parser("pack", help="preserve a Claude export or selected files in a private snapshot")
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.set_defaults(func=run)
    parser = sub.add_parser("self-pack", help="snapshot one local assistant profile excluding account configuration and session stores")
    parser.add_argument("profile", choices=sorted(PROFILES))
    parser.add_argument("output", type=Path)
    parser.set_defaults(func=run)
    parser = sub.add_parser("restore", help="recover source files into a new private directory")
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("output", type=Path)
    parser.set_defaults(func=run)
    parser = sub.add_parser("verify", help="check all snapshot files against the manifest")
    parser.add_argument("snapshot", type=Path)
    parser.set_defaults(func=run)
