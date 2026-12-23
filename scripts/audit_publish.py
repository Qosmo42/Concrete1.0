#!/usr/bin/env python
"""Pre-publication audit (READ ONLY). Lists what a Git repo would contain (applying .gitignore) and scans it for
corporate / personal / environment-specific strings.

Usage:  python scripts/audit_publish.py [--denylist work/denylist.txt] [--json out.json]

The denylist is itself sensitive (it names the corporate terms), so keep it OUTSIDE version control (default: work/, which is ignored).
Built-in generic checks always run: Windows user paths, OneDrive, SQL server host names, e-mail addresses, non-synthetic GUIDs.
Exit code: 0 = clean, 1 = findings.
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

GENERIC = [
    ("user-path", re.compile(r"[A-Za-z]:[\\/]+Users[\\/]+(?!<|\{|%|\*)[^\\/\s\"'<>]+", re.I)),
    ("onedrive", re.compile(r"OneDrive", re.I)),
    ("sql-host", re.compile(r"[\w.-]+\.(database\.windows\.net|sql\.azuresynapse\.net|datawarehouse\.fabric\.microsoft\.com)", re.I)),
    ("email", re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)*\.[A-Za-z]{2,}")),
    ("sharepoint-url", re.compile(r"https?://[\w.-]*sharepoint\.com[^\s\"')]*", re.I)),
]
GUID = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I)
SYNTHETIC_GUID = re.compile(r"^(00000000|5b0f6e0a|6f1c2a52)-", re.I)  # fabricated ids: synthetic model + this tool's own uuid5 namespace
TEXT_EXT = {".md", ".py", ".ps1", ".json", ".yml", ".yaml", ".tmdl", ".txt", ".pbism", ".pbip", ".pbir", ".platform", ".gitignore"}


def is_text(rel):
    base = os.path.basename(rel)
    ext = os.path.splitext(base)[1].lower()
    if not ext and base.startswith("."):
        ext = base.lower()          # '.platform' / '.gitignore' have no extension for splitext
    return ext in TEXT_EXT or base in ("LICENSE", "NOTICE", ".pbv-generated")


def load_ignore(root):
    pats = []
    p = os.path.join(root, ".gitignore")
    if os.path.exists(p):
        with open(p, encoding="utf-8") as fh:
            for ln in fh:
                ln = ln.strip()
                if ln and not ln.startswith("#"):
                    pats.append(ln)
    return pats


def ignored(rel, pats):
    rel = rel.replace("\\", "/")
    parts = rel.split("/")
    for p in pats:
        q = p.rstrip("/").lstrip("/")
        if p.endswith("/"):
            if "/" in q:
                if rel == q or rel.startswith(q + "/"):  # multi-component directory rule, e.g. docs/internal/
                    return True
            elif q in parts[:-1]:
                return True
        elif "/" in q.lstrip("*/"):
            if fnmatch.fnmatch(rel, q.lstrip("/")) or fnmatch.fnmatch(rel, q):
                return True
        else:
            if any(fnmatch.fnmatch(x, q) for x in parts):
                return True
    return False


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--denylist", default=os.path.join(ROOT, "work", "denylist.txt"))
    ap.add_argument("--json")
    ap.add_argument("--export", help="copy ONLY the audited publishable files to this NEW or empty folder outside the project (refused if there are findings)")
    ap.add_argument("--exclude-file", default=os.path.join(ROOT, "work", "publish-exclude.txt"),
                    help="local list of paths that must never be exported (one pattern per line, .gitignore syntax). Keep it under work/ so it is not versioned")
    args = ap.parse_args()
    deny = []
    if os.path.exists(args.denylist):
        with open(args.denylist, encoding="utf-8") as fh:
            deny = [l.strip() for l in fh if l.strip() and not l.startswith("#")]
    else:
        print(f"(no denylist at {args.denylist}: only generic checks)", file=sys.stderr)
    deny_re = [(d, re.compile(r"(?<![A-Za-z0-9])" + re.escape(d) + r"(?![A-Za-z0-9])", re.I)) for d in deny]
    pats = load_ignore(ROOT)
    if os.path.exists(args.exclude_file):
        with open(args.exclude_file, encoding="utf-8") as fh:
            pats += [l.strip() for l in fh if l.strip() and not l.startswith("#")]
    files, skipped = [], 0
    for r, ds, fs in os.walk(ROOT):
        ds[:] = [d for d in ds if d not in (".git", "__pycache__")]
        for f in fs:
            rel = os.path.relpath(os.path.join(r, f), ROOT).replace("\\", "/")
            if ignored(rel, pats):
                skipped += 1
                continue
            files.append(rel)
    findings = []
    # Nested .gitignore files: Git applies them too. A rule such as '*' (some tools write one in their data folder) would silently
    # leave files out of the repository even though the root .gitignore lets them through.
    for gi in [f for f in files if os.path.basename(f) == ".gitignore" and "/" in f]:
        base = gi.rsplit("/", 1)[0] + "/"
        with open(os.path.join(ROOT, gi), encoding="utf-8") as fh:
            sub = [x.strip() for x in fh if x.strip() and not x.strip().startswith("#")]
        for f in files:
            if f.startswith(base) and f != gi and ignored(f[len(base):], sub):
                findings.append({"file": f, "line": 0, "kind": "hidden-by-nested-gitignore", "match": gi})
    for rel in sorted(files):
        if rel == "scripts/audit_publish.py":
            continue  # its own patterns (OneDrive, sharepoint...) would flag themselves
        if not is_text(rel):
            continue
        try:
            with open(os.path.join(ROOT, rel), encoding="utf-8") as fh:
                lines = fh.read().split("\n")
        except Exception:
            continue
        for n, ln in enumerate(lines, 1):
            for name, rx in GENERIC:
                for m in rx.finditer(ln):
                    findings.append({"file": rel, "line": n, "kind": name, "match": m.group(0)[:80]})
            for g in GUID.findall(ln):
                if not SYNTHETIC_GUID.match(g):
                    findings.append({"file": rel, "line": n, "kind": "guid", "match": g})
            for d, rx in deny_re:
                if rx.search(ln):
                    findings.append({"file": rel, "line": n, "kind": "denylist", "match": d})
    out = {"publishableFiles": len(files), "ignoredFiles": skipped, "findings": findings}
    if args.json:
        with open(args.json, "w", encoding="utf-8", newline="\n") as fh:
            json.dump(out, fh, ensure_ascii=False, indent=1)
    by = {}
    for f in findings:
        by.setdefault(f["file"], []).append(f)
    print(f"Publicables: {len(files)} ficheros (ignorados por .gitignore: {skipped})")
    for rel in sorted(files):
        print(("  ✗ " if rel in by else "  ✓ ") + rel + (f"   [{len(by[rel])} hallazgos]" if rel in by else ""))
    print(f"\nHallazgos: {len(findings)} en {len(by)} ficheros")
    unscanned = [r for r in files if not is_text(r)]
    if unscanned:
        print(f"AVISO: {len(unscanned)} fichero(s) no textuales NO se han auditado (imágenes, binarios): {unscanned[:5]}")
    if args.export:
        if findings:
            print("EXPORT REFUSED: resolve the findings first.", file=sys.stderr)
            return 1
        dest = os.path.abspath(args.export)
        inside = os.path.normcase(dest) == os.path.normcase(ROOT) or os.path.normcase(dest).startswith(os.path.normcase(ROOT) + os.sep)
        if inside:
            print("EXPORT REFUSED: the destination is inside the project folder.", file=sys.stderr)
            return 1
        if os.path.isdir(dest) and os.listdir(dest):
            print(f"EXPORT REFUSED: '{dest}' is not empty.", file=sys.stderr)
            return 1
        import shutil
        for rel in files:
            dst = os.path.join(dest, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(os.path.join(ROOT, rel), dst)
        print(f"Exportados {len(files)} ficheros a {dest}")
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main())
