#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Restore stock Mint 22.3 Nemo. Run as your normal user, never with sudo."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess as sp
import sys
import tempfile

VERSION = "6.6.3+zena"
CACHE = Path.home() / "nemo-recovery"
# Exact SHA256 fields from Mint zena/backport APT metadata, amd64/all.
HASHES = {
    "nemo": "c9a9d73494e181859543211e4e2f6dacf575e7fd6b324d511a4a9c39e164b0cf",
    "nemo-data": "fd81221660613e4c59711eb8fe462a379b6812bdd68834ae9f49cc802f3b916a",
    "libnemo-extension1": "39703aa0c119d29a5ad96215d666a843a1755930d4b58a1770473fc8833848bc",
    "nemo-dbg": "e1eb15e338cf9b0487bbdb41a2446f2cc6c84e89736b2bd05f79473a98d3a56c",
    "gir1.2-nemo-3.0": "7640a6f2695837287eab287535d18e24c736e091c355e34cb76e539dd1b6a5c1",
    "libnemo-extension-dev": "de4239e5d93426da1c23930ad181e6bad2b6ee07649168e461da19e8bf3cf8f9",
}

def output(*args):
    return sp.check_output(args, text=True).strip()

def installed():
    rows = output("dpkg-query", "-W", "-f=${Package} ${Architecture} ${db:Status-Status} ${Version}\\n")
    versions = {}
    for row in rows.splitlines():
        name, arch, state, *version = row.split()
        if name not in HASHES or state in ("config-files", "not-installed"):
            continue
        if state != "installed" or arch != ("all" if name == "nemo-data" else "amd64"):
            sys.exit("Unsupported package state. Stopping safely. " + row)
        versions[name] = version[0]
    if not {"nemo", "nemo-data", "libnemo-extension1"} <= versions.keys():
        sys.exit("Missing core Nemo package. Manual recovery required.")
    return versions

def targets(versions):
    for name, v in versions.items():
        if v not in (VERSION, VERSION + "+transfergraph3"):
            sys.exit(f"Unrecognized version {name} {v}. Refusing to downgrade.")
    return {n for n, v in versions.items() if v != VERSION}

def verify(path, name):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != HASHES[name]:
            sys.exit(f"Checksum mismatch for {path}. Stopping.")

def archive(name):
    CACHE.mkdir(mode=0o700, exist_ok=True)
    arch = "all" if name == "nemo-data" else "amd64"
    path = CACHE / f"{name}_{VERSION}_{arch}.deb"
    if not path.exists():
        print("Downloading original", name, flush=True)
        with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
            sp.run(["apt-get", "download", name + "=" + VERSION], cwd=tmp, check=True)
            candidate, = Path(tmp).glob("*.deb")
            verify(candidate, name)
            candidate.replace(path)
    verify(path, name)
    return path

def check_plan(plan, wanted, version=VERSION):
    changes = set()
    for line in plan.splitlines():
        if line.startswith(("Remv ", "Purg ")):
            sys.exit("APT proposed a removal. Stopping.")
        if line.startswith(("Inst ", "Conf ")):
            action, package, rest = line.split(maxsplit=2)
            name = package.split(":")[0]
            if name not in wanted or "(" + version + " " not in rest:
                sys.exit("Unexpected package change. Stopping. " + line)
            if action == "Inst":
                changes.add(name)
    if changes != wanted:
        sys.exit("APT plan does not match the requested restoration.")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepare", action="store_true", help="save official offline backups only")
    args = parser.parse_args()
    os.environ.update(LC_ALL="C", PATH="/usr/sbin:/usr/bin:/sbin:/bin")
    if os.geteuid() == 0:
        sys.exit("Run python3 ~/restore-nemo.py as your normal user.")
    if "RELEASE=22.3" not in Path("/etc/linuxmint/info").read_text().splitlines() or output("dpkg", "--print-architecture") != "amd64":
        sys.exit("Only Linux Mint 22.3 amd64 is supported.")
    versions = installed()
    wanted = targets(versions)
    if args.prepare:
        for name in sorted(versions):
            archive(name)
        print("Verified offline originals saved in", CACHE)
        return
    if not wanted:
        if output("dpkg", "--verify", *versions):
            sys.exit("Stock versions installed but package verification reported differences. Inspect dpkg -V nemo.")
        print("Stock Nemo", VERSION, "is already installed. No changes needed.")
        return
    files = {n: archive(n) for n in sorted(wanted)}
    cmd = ["apt-get", "--no-remove", "--allow-downgrades", "install",
           *map(str, files.values())]
    plan = output(cmd[0], "-s", *cmd[1:])
    print(plan)
    check_plan(plan, wanted)
    print("Finish all file transfers and save your work. This restores stock Nemo packages.")
    if input("Type RESTORE to proceed or press Enter to cancel: ") != "RESTORE":
        print("Cancelled.")
        return
    if installed() != versions:
        sys.exit("Package versions changed. Run again.")
    for name, path in files.items():
        verify(path, name)
    sp.run(["sudo", *cmd], check=True)
    if installed() != dict.fromkeys(versions, VERSION) or output("dpkg", "--verify", *versions):
        sys.exit("Restoration could not be verified. Check package status.")
    print("Stock Nemo restored. Log out and back in when ready.")

if __name__ == "__main__":
    try:
        main()
    except (OSError, sp.CalledProcessError, ValueError, EOFError, KeyboardInterrupt) as error:
        sys.exit(f"Stopped. Restoration not confirmed. {error}")
