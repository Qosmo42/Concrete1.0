#!/usr/bin/env python3
"""Read-only Mac/Windows path check for audio libraries (Python 3.9+)."""
import argparse
import json
import os
from pathlib import Path
import re
import sys
import unicodedata as ud
from collections import defaultdict

AUDIO = {".wav", ".wave", ".aif", ".aiff", ".aifc", ".flac", ".mp3",
         ".ogg", ".opus", ".m4a", ".aac", ".caf", ".wma", ".bwf", ".rf64"}
ILLEGAL = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
DEVICE = re.compile(r"(?i)^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|"
                    r"(?:COM|LPT)[1-9¹²³])$")


def portable_key(part):
    return ud.normalize("NFC", ud.normalize("NFC", part).casefold()).rstrip(" .")


def has_audio_suffix(name):
    # Ignore trailing dots/spaces only for classification. Report the real name.
    return Path(name.rstrip(" .")).suffix.lower() in AUDIO


def inspect_paths(paths):
    issues = []
    components = set()
    for parts in paths:
        components.update(parts[:i] for i in range(1, len(parts)+1))
    groups = defaultdict(list)
    for parts in sorted(components):
        part = parts[-1]
        path = "/".join(parts)
        groups[tuple(map(portable_key, parts))].append(path)
        if ILLEGAL.search(part):
            issues.append({"code": "windows-character", "paths": [path]})
        if part.endswith((" ", ".")):
            issues.append({"code": "windows-trailing", "paths": [path]})
        if DEVICE.fullmatch(part.split(".", 1)[0].rstrip(" ")):
            issues.append({"code": "windows-device", "paths": [path]})
    for aliases in groups.values():
        if len(aliases) > 1:
            issues.append({"code": "portable-name-collision", "paths": aliases})
    return sorted(issues, key=lambda issue: (issue["paths"], issue["code"]))


def relative_budget_issues(paths, budget):
    """Find audio paths above a user-supplied relative UTF-16 unit budget."""
    if budget is None:
        return []
    issues = []
    for segs in paths:
        rel = '/'.join(segs) if segs else ''
        units = len(rel.encode('utf-16-le', errors='surrogatepass')) // 2
        if units > budget:
            issues.append({
                'code': 'relative-path-budget',
                'paths': [rel],
                'units': units,
                'budget': budget,
            })
    issues.sort(key=lambda d: d['paths'][0])
    return issues


def is_link(path):
    if path.is_symlink():
        return True
    # Windows junctions (including non-symlink reparse points) aren't scanned.
    attrs = getattr(path.lstat(), "st_file_attributes", 0)
    return os.name == "nt" and bool(attrs & 0x400)


def scan(root, relative_budget=None):
    if is_link(root) or not root.is_dir():
        raise OSError("Choose an existing folder that is not a symbolic link or junction.")
    files, errors = [], []
    skipped_links = 0

    def record(error):
        directory = Path(error.filename).relative_to(root).as_posix() if error.filename else "."
        errors.append({"path": directory, "error": error.strerror or "Cannot read path"})

    for folder, dirs, names in os.walk(root, followlinks=False, onerror=record):
        folder = Path(folder)
        for name in dirs[:]:
            try:
                if is_link(folder / name):
                    dirs.remove(name)
                    skipped_links += 1
            except OSError as e:
                dirs.remove(name)
                record(e)
        for name in names:
            path = folder / name
            if not has_audio_suffix(name):
                continue
            try:
                if is_link(path):
                    skipped_links += 1
                elif path.is_file():
                    files.append(path.relative_to(root).parts)
            except OSError as e:
                record(e)
    return {"audio_files": len(files), "skipped_links": skipped_links,
            "issues": sorted(inspect_paths(files) + relative_budget_issues(files, relative_budget),
                             key=lambda issue: (issue["paths"], issue["code"])),
            "scan_errors": sorted(errors, key=lambda e: e["path"])}


def render_text(result):
    def show(value):
        return json.dumps(value, ensure_ascii=True)
    print(f"Audio files: {result['audio_files']} | Findings: {len(result['issues'])}"
          f" | Skipped links: {result['skipped_links']}")
    for issue in result["issues"]:
        detail = "  <->  ".join(map(show, issue["paths"]))
        if issue["code"] == "relative-path-budget":
            detail += f" ({issue['units']} > {issue['budget']} UTF-16 units)"
        print(f"{issue['code']}: {detail}")
    for error in result["scan_errors"]:
        print(f"scan-error: {show(error['path'])}: {show(error['error'])}")
    if result["audio_files"] == 0:
        print("No audio files found by extension.")
    elif not result["issues"] and not result["scan_errors"]:
        print("No naming issues found by these checks.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Audio-library folder (only read)")
    parser.add_argument("--json", action="store_true", help="Print a machine-readable report")
    parser.add_argument("--relative-budget", metavar="N", type=int,
                        help="warn above N UTF-16 units in the relative path; not Windows MAX_PATH")
    args = parser.parse_args()
    if args.relative_budget is not None and args.relative_budget <= 0:
        parser.error("--relative-budget must be a positive integer")
    try:
        result = scan(args.folder, args.relative_budget)
    except OSError as error:
        if not args.json:
            print(f"Cannot scan: {ascii(str(error))}", file=sys.stderr)
            return 2
        result = {"audio_files": 0, "skipped_links": 0, "issues": [],
                  "scan_errors": [{"path": ".", "error": error.strerror or str(error)}]}
    if args.json:
        print(json.dumps(result, indent=2, ensure_ascii=True))
    else:
        render_text(result)
    return 2 if result["scan_errors"] else int(bool(result["issues"]))


if __name__ == "__main__":
    sys.exit(main())
