#!/usr/bin/env python3
"""Reject tracked credential files and common live secret formats."""
import pathlib
import re
import subprocess
import sys

tracked = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"]).split(b"\0")
patterns = [re.compile(p, re.I) for p in (
    rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
    rb"gh[pousr]_[A-Za-z0-9_]{30,}",
    rb"github_pat_[A-Za-z0-9_]{30,}",
    rb"AIza[0-9A-Za-z_-]{35}",
    rb"sk_live_[0-9A-Za-z]{20,}",
)]
bad = []
for raw in tracked:
    if not raw:
        continue
    path = pathlib.Path(raw.decode("utf-8"))
    if path.is_symlink():
        bad.append(str(path))
        continue
    if path.name == ".env" or path.suffix.lower() in {".pem", ".p12", ".pfx", ".key"} or path.name in {"auth.json", "credentials.json"}:
        bad.append(str(path))
        continue
    if path.is_file() and path.stat().st_size <= 5_000_000:
        content = path.read_bytes()
        if any(pattern.search(content) for pattern in patterns):
            bad.append(str(path))
if bad:
    sys.exit("Potential secrets in tracked files: " + ", ".join(bad))
print(f"No matching secrets in {len(tracked) - 1} included source paths (scoped scanner)")
