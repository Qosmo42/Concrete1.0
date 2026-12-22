"""Private recovery files, exact comparisons and scoped live activation."""

import json
import os
import shutil
import signal
import subprocess
import tempfile
import time
from pathlib import Path


def identical(left, right):
    with Path(left).open("rb") as a, Path(right).open("rb") as b:
        while True:
            chunk = a.read(1024 * 1024)
            if chunk != b.read(1024 * 1024):
                return False
            if not chunk:
                return True


def backup(root, original, apps, digest):
    if not original["screens"] and not apps:
        return None
    base = root / "backups"
    base.mkdir(mode=0o700, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix=time.strftime("%Y%m%d-%H%M%S-"), dir=base))
    info = {"wallpapers": [], "configs": {}}
    try:
        for screen in original["screens"]:
            src = Path(screen["wallpaper"])
            checksum = digest(src)
            dest = folder / (checksum + src.suffix.lower())
            if not dest.exists():
                shutil.copyfile(src, dest)
                dest.chmod(0o600)
            if not identical(src, dest) or digest(dest) != checksum:
                raise ValueError("Wallpaper backup verification failed")
            info["wallpapers"].append(dict(screen, copy=dest.name, sha256=checksum))
        for app in apps:
            src = Path(app["path"])
            info["configs"][src.name] = None
            if app["before"] is not None:
                dest = folder / src.name
                dest.write_bytes(app["before"].encode("utf-8"))
                dest.chmod(0o600)
                if not identical(src, dest):
                    raise ValueError("App backup verification failed")
                info["configs"][src.name] = digest(dest)
        manifest = folder / "manifest.json"
        manifest.write_text(json.dumps(info, indent=2))
        manifest.chmod(0o600)
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    print("BACKUP", folder)
    return str(folder)


def restore_sources(snapshot, folder, digest):
    """Use a verified private copy if a former background vanished or changed."""
    if not folder or not snapshot["screens"]:
        return
    base = Path(folder)
    info = json.loads((base / "manifest.json").read_text())
    for item in snapshot["screens"]:
        entry = next((e for e in info["wallpapers"] if e["identity"] == item["identity"]), None)
        if not entry or entry["wallpaper"] != item["wallpaper"]:
            raise ValueError("Wallpaper backup mismatch")
        src = Path(item["wallpaper"])
        if src.is_file() and digest(src) == entry["sha256"]:
            continue
        copy = base / entry["copy"]
        if copy.parent != base or copy.is_symlink() or digest(copy) != entry["sha256"]:
            raise ValueError("Damaged wallpaper backup")
        item["wallpaper"] = str(copy)
        print("RESTORE Using private wallpaper copy for display", item["id"])


def processes(app, home):
    paths = {
        "Dock": {"/System/Library/CoreServices/Dock.app/Contents/MacOS/Dock"},
        "Kitty": {
            str(p / "kitty.app/Contents/MacOS/kitty")
            for p in (Path("/Applications"), home / "Applications")
        },
    }
    data = subprocess.check_output(
        ["/bin/ps", "-axww", "-o", "uid=,pid=,comm="], text=True, timeout=4
    )
    result = set()
    for line in data.splitlines():
        fields = line.split(None, 2)
        if len(fields) == 3 and fields[0] == str(os.getuid()) and fields[2] in paths[app]:
            pid = int(fields[1])
            if pid > 1:
                result.add(pid)
    return result


def targets(keys, apps, kitty):
    result = []
    if any(key.startswith("dock") for key in keys):
        result.append("Dock")
    if any(Path(item["path"]) == kitty for item in apps):
        result.append("Kitty")
    return result


def activate(targets, home):
    for app in targets:
        try:
            pids = processes(app, home)
            if not pids:
                print(
                    "REFRESH",
                    app,
                    "not running in a recognized location. Changes load on next start.",
                )
                continue
            if len(pids) != 1 or processes(app, home) != pids:
                print("REFRESH PENDING", app, "ambiguous or changing process. Reload manually.")
                continue
            pid = next(iter(pids))
            if app == "Kitty":
                os.kill(pid, signal.SIGUSR1)
                print("REFRESH Kitty reload requested. Check visible colors.")
            else:
                os.kill(pid, signal.SIGTERM)
                for _ in range(25):
                    time.sleep(0.2)
                    if processes(app, home) - pids:
                        print("REFRESH Dock restarted")
                        break
                else:
                    print("REFRESH PENDING Dock restart unconfirmed")
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            print("REFRESH PENDING", app, str(exc))
