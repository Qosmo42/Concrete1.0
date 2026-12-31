"""Optional refresh of official repository tags (not proof of published releases)."""

import hashlib
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


def fetch(line):
    name, repo, *prefix = line.split("|")
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
        raise ValueError(repo)
    link = "https://github.com/" + repo
    try:
        data = subprocess.check_output(
            [
                "git",
                "-c",
                "credential.interactive=false",
                "ls-remote",
                "--refs",
                "--tags",
                link + ".git",
            ],
            env=dict(os.environ, GIT_TERMINAL_PROMPT="0"),
            stderr=subprocess.DEVNULL,
            timeout=36,
        )
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        print("unavailable", name, flush=True)
        return
    tags = []
    for row in data.decode("utf8", "replace").splitlines():
        oid, tag = row.split("\trefs/tags/", 1)
        m = re.fullmatch(
            re.escape(prefix[0] if prefix else "")
            + r"v?(\d{1,4}(?:\.\d{1,5}){1,3})(?:-(?:stable|lts))?",
            tag,
        )
        if m and re.fullmatch("[0-9a-f]{40,64}", oid):
            tags.append([m[1], tag, oid])
    if tags:
        return [name, link, hashlib.sha256(data).hexdigest(), tags]
    print("no matching tags", name, flush=True)


if __name__ == "__main__":
    with ThreadPoolExecutor(4) as pool:
        items = pool.map(
            fetch, Path(__file__).with_name("projects.txt").read_text("utf8").splitlines()
        )
        results = [v for v in items if v]
    Path(sys.argv[1]).write_text(json.dumps(results, ensure_ascii=False), encoding="utf8")
    print(len(results), sum(len(r[3]) for r in results))
