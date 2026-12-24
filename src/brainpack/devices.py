"""Per-file revision graph. Unrelated edits commute; competing heads require review."""
import json
import os
import re
import shutil
import subprocess
import time
import uuid
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

from .redact import RULES
from .storage import KEY, MAX_BYTES, atomic, check_path, digest, encoded, open_store, storage_exists
from .vault import VaultError, find_vault

AREAS = ("memory", "knowledge", "skills", "commands", "agents")
SINGLE = ("identity.md", "instructions.md")


def allowed(name):
    parts = name.split("/")
    return (name in SINGLE or (len(parts) > 1 and parts[0] in AREAS and name.endswith(".md"))) and all(
        part and not part.startswith(".") and not part.endswith((" ", "."))
        and not re.search(r'[\\:*?"<>|\x00-\x1f]', part) and not re.fullmatch(r"(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?", part)
        for part in parts
    )


def scan(root):
    paths = [root / n for n in SINGLE]
    for area in AREAS:
        directory = root / area
        check_path(directory)
        if directory.is_dir():
            paths.extend(directory.rglob("*.md"))
    result = {}
    for path in paths:
        check_path(path)
        name = path.relative_to(root).as_posix()
        if path.is_file() and allowed(name):
            if path.stat().st_size > MAX_BYTES:
                raise VaultError(f"File too large for exchange: {name}")
            result[name] = path.read_bytes().decode("utf-8")
    return result


def validate(event, store):
    if event["store"] != store or not re.fullmatch("[0-9a-f]{32}", event["device"]):
        raise VaultError("Foreign device record")
    if not re.fullmatch(r"[\w .-]{1,48}", event["label"]):
        raise VaultError("Invalid device name")
    for name, change in event["changes"].items():
        if not allowed(name) or not isinstance(change["parents"], list) or not all(KEY.fullmatch(k) for k in change["parents"]):
            raise VaultError("Invalid revision path or parents")
        text = change["text"]
        if text is not None and (not isinstance(text, str) or any(rx.search(text) for rx, _ in RULES[:5])):
            raise VaultError(f"Check {name} for sensitive credentials before exchange")


def graph(events):
    revisions = defaultdict(dict)
    parents = defaultdict(set)
    for key, event in events.items():
        for name, change in event["changes"].items():
            revisions[name][key] = change["text"]
            parents[name].update(change["parents"])
    if len({n.casefold() for n in revisions}) != len(revisions):
        raise VaultError("File names differing only in case are unsupported")
    heads = {}
    for name, versions in revisions.items():
        if not parents[name].issubset(versions):
            raise VaultError("Missing earlier revision. Wait for the folder to finish syncing.")
        heads[name] = {k: versions[k] for k in sorted(versions.keys() - parents[name])}
    return heads


def exchange(root, resolution=None):
    state = root / ".brainpack" / "devices"
    check_path(state)
    lock = state / "busy"
    try:
        lock.mkdir()
    except FileExistsError as exc:
        raise VaultError("Exchange already running. Stop watch before resolving.") from exc
    try:
        return reconcile(root, state, resolution)
    finally:
        lock.rmdir()


def reconcile(root, state, resolution):
    config = json.loads((state / "device.json").read_bytes())
    store = open_store(config)
    cache = state / "records"
    current = scan(root)
    keys = set(store.keys())
    if not set(config["seen"]).issubset(keys):
        raise VaultError("Previously seen revisions missing. Wait for storage to finish syncing.")
    events = {}
    for key in sorted(keys):
        path = cache / key
        check_path(path)
        raw = path.read_bytes() if path.exists() else store.read(key + ".json")
        if digest(raw) != key:
            raise VaultError("Corrupt device record")
        event = json.loads(raw)
        validate(event, config["store"])
        events[key] = event
        if not path.exists():
            atomic(path, raw)
    heads = graph(events)
    changes = {}
    base = config["base"]
    for name in sorted(set(current) | set(base)):
        previous = base.get(name, [])
        text = current.get(name)
        old = events[previous[0]]["changes"][name]["text"] if previous else None
        if text != old and text not in heads.get(name, {}).values():
            changes[name] = {"text": text, "parents": previous}
    if resolution:
        name, choice = resolution
        versions = heads.get(name, {})
        if len(set(versions.values())) < 2:
            raise VaultError("Choose a file with unresolved revisions")
        if choice == "local":
            if name not in current:
                raise VaultError("Local file absent. Choose a revision instead.")
            text = current[name]
        else:
            matches = [k for k in versions if k.startswith(choice)]
            if len(matches) != 1 or len(choice) < 8:
                raise VaultError("Specify a unique revision prefix of at least eight characters")
            if name in changes:
                raise VaultError("Unsaved local edit. Run exchange before choosing a revision.")
            text = versions[matches[0]]
        changes[name] = {"text": text, "parents": sorted(versions)}
    registered = any(e["device"] == config["device"] for e in events.values())
    if changes or not registered:
        event = {k: config[k] for k in ("store", "device", "label")}
        event.update(changes=changes, time=datetime.now(UTC).isoformat())
        validate(event, config["store"])
        raw = encoded(event)
        if len(raw) > MAX_BYTES:
            raise VaultError("Change batch exceeds 950000 bytes. Exchange smaller batches.")
        key = digest(raw)
        events[key] = event
        heads = graph(events)
        store.put(key + ".json", raw)
        atomic(cache / key, raw)
    conflicts = applied = 0
    for name, versions in heads.items():
        if len(set(versions.values())) != 1:
            # Remember the local branch so a resolution on another device
            # supersedes it instead of resubmitting the same edit forever.
            matches = [key for key, text in versions.items() if text == current.get(name)]
            if matches:
                base[name] = matches
            conflicts += 1
            print(f"Conflict: {name}")
            for key, value in versions.items():
                suffix = "deleted" if value is None else f"{len(value)} characters"
                print(f"  {key[:12]}  {events[key]['label']}  {suffix}")
                if value is not None:
                    atomic(state / "review" / key[:12] / (name + ".txt"), value.encode())
            continue
        text = next(iter(versions.values()))
        path = root / name
        check_path(path)
        if text != current.get(name):
            actual = path.read_bytes().decode() if path.exists() else None
            if actual != current.get(name):
                raise VaultError("Local file changed during exchange. Run again.")
            if text is None:
                path.unlink(missing_ok=True)
            else:
                atomic(path, text.encode())
            applied += 1
        base[name] = sorted(versions)
    config["seen"] = sorted(events)
    config["devices"] = {e["device"]: e["label"] for e in events.values()}
    atomic(state / "device.json", encoded(config))
    print(f"{len(changes)} sent, {applied} applied, {conflicts} conflicts, {len(config['devices'])} devices")
    return 1 if conflicts else 0


def setup(args):
    root = Path(args.vault or os.getenv("BRAINPACK_HOME") or "~/.brainpack").expanduser().absolute()
    check_path(root)
    state = root / ".brainpack" / "devices"
    check_path(state)
    if state.exists():
        if args.cmd != "setup":
            raise VaultError("Device already registered. Use brainpack exchange.")
        existing = json.loads((state / "device.json").read_bytes())
        if ((args.github and args.github != existing.get("github"))
                or (args.folder and str(Path(args.folder).expanduser().resolve()) != existing.get("folder"))
                or (args.device and args.device != existing.get("label"))):
            raise VaultError("This device is paired with another profile. Use a separate --vault.")
        print("Already registered. Refreshing this vault.")
        return exchange(root)
    fresh = not (root / "brain.yaml").is_file()
    if fresh and root.exists() and any(root.iterdir()):
        raise VaultError("Choose an empty directory or an existing BrainPack vault")
    if not args.folder and not args.github:
        mode = input("Storage [folder/github]: ").strip()
        if mode == "github":
            args.github = input("Personal private repository name: ").strip()
        elif mode == "folder":
            args.folder = input("Dedicated storage folder: ").strip()
        else:
            raise VaultError("Choose folder or github")
    label = args.device or input("Device name: ").strip()
    if not re.fullmatch(r"[\w .-]{1,48}", label):
        raise VaultError("Choose a device name of 1 to 48 letters, digits, spaces, dots or underscores")
    config = dict(device=uuid.uuid4().hex, label=label, base={}, seen=[])
    if args.folder:
        folder = Path(args.folder).expanduser().absolute()
        check_path(folder)
        folder = folder.resolve()
        if folder.is_relative_to(root.resolve()) or root.resolve().is_relative_to(folder):
            raise VaultError("Keep the exchange folder separate from the local vault")
        if any((p / ".git").exists() or (p / "brain.yaml").exists() for p in (folder, *folder.parents)):
            raise VaultError("Choose storage outside Git repositories and vaults")
        config["folder"] = str(folder)
    elif args.github:
        config["github"] = args.github
    else:
        raise VaultError("Missing storage destination")
    create = args.cmd == "setup" and not storage_exists(config)
    print("Creating a new store." if create else "Joining existing storage and downloading shared files.")
    print(f"Vault {root} | Storage {args.github or args.folder} | Device {label}")
    print("Unencrypted. Shares identity.md, instructions.md and Markdown in " + ", ".join(AREAS))
    print("Earlier versions, including deletions, remain in storage. Only use trusted private storage.")
    if not fresh:
        print("\n".join(scan(root)))
    if not args.yes and input("Continue and exchange these files? [y/N] ").strip().lower() not in ("y", "yes"):
        return 0
    open_store(config, create)
    if fresh:
        starter = Path(__file__).parent / "starter"
        root.mkdir(parents=True, exist_ok=True)
        for name in ("brain.yaml", "mcp.yaml"):
            shutil.copyfile(starter / name, root / name)
        shutil.copyfile(starter / "gitignore.txt", root / ".gitignore")
        if root != Path.home() / ".brainpack":
            mcp = root / "mcp.yaml"
            args_line = "args: [serve, --vault, '" + str(root).replace("'", "''") + "']"
            atomic(mcp, mcp.read_text("utf-8").replace("args: [serve]", args_line).encode())
        if create:
            for name, text in scan(starter).items():
                atomic(root / name, text.encode())
    atomic(state / "device.json", encoded(config))
    return exchange(root)


def run(args):
    try:
        if args.cmd in ("setup", "connect"):
            return setup(args)
        root = find_vault(args.vault)
        if not (root / ".brainpack/devices/device.json").is_file():
            raise VaultError("Run setup or connect first")
        if args.cmd == "devices":
            config = json.loads((root / ".brainpack/devices/device.json").read_bytes())
            for key, label in config.get("devices", {}).items():
                print(key[:12], label, "(this device)" if key == config["device"] else "")
            return 0
        if args.cmd == "watch":
            if args.interval < 10:
                raise VaultError("Minimum interval is 10 seconds")
            while True:
                try:
                    if exchange(root):
                        return 1
                except (VaultError, OSError, subprocess.TimeoutExpired) as exc:
                    print(f"Exchange paused: {exc}")
                time.sleep(args.interval)
        return exchange(root, (args.path, args.use) if args.cmd == "resolve" else None)
    except KeyboardInterrupt:
        return 130
    except (OSError, ValueError, TypeError, KeyError, AttributeError, subprocess.TimeoutExpired) as exc:
        raise VaultError(f"Exchange failed: {exc}") from exc


def register(sub):
    for name, help_text in (("setup", "create storage or join an existing BrainPack store"), ("connect", "join existing storage")):
        parser = sub.add_parser(name, help=help_text)
        group = parser.add_mutually_exclusive_group()
        group.add_argument("--folder")
        group.add_argument("--github", metavar="REPO")
        parser.add_argument("--device")
        parser.add_argument("--yes", action="store_true", help="confirm plaintext exchange without a prompt")
        parser.set_defaults(func=run)
    for name, help_text in (("exchange", "exchange revisions with other devices"), ("devices", "list registered devices"),
                            ("watch", "exchange periodically until interrupted"), ("resolve", "resolve a file conflict")):
        parser = sub.add_parser(name, help=help_text)
        if name == "watch":
            parser.add_argument("--interval", type=int, default=60)
        if name == "resolve":
            parser.add_argument("path")
            parser.add_argument("--use", required=True, help="local or a revision prefix")
        parser.set_defaults(func=run)
