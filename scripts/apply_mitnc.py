#!/usr/bin/env python3
"""Batch-apply MITNC-1.0 (https://github.com/the-shop/mitnc) to your GitHub repos.

Uses the GitHub CLI (`gh`) and Git Data API — no local clones required.
Dry-run is the default; pass `--apply` to create commits on remote repositories.

Examples:
    # Preview which repos would be updated
    python scripts/apply_mitnc.py

    # Apply to all non-fork, non-archived public repos owned by the active gh user
    python scripts/apply_mitnc.py --visibility public --exclude repo-a,repo-b --apply

    # Apply and update pyproject.toml / package.json / Cargo.toml license fields
    python scripts/apply_mitnc.py --copyright-holder "Your Name" --update-metadata --apply
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from typing import Any

MITNC_LICENSE_ENDPOINT = "repos/the-shop/mitnc/contents/LICENSE"
MITNC_TEMPLATE_HOLDER = "Copyright (c) 2026 The Shop"
MITNC_SPDX = "LicenseRef-MITNC-1.0"
MITNC_YEAR_PLACEHOLDER = "2026"


def gh_api(endpoint: str, method: str = "GET", payload: dict[str, Any] | None = None) -> Any:
    cmd = ["gh", "api", "-X", method, endpoint]
    inp = None
    if payload is not None:
        cmd += ["--input", "-"]
        inp = json.dumps(payload).encode("utf-8")
    out = subprocess.check_output(cmd, input=inp)
    return json.loads(out.decode("utf-8"))


def gh_raw(endpoint: str) -> str:
    return subprocess.check_output(
        ["gh", "api", endpoint, "-H", "Accept: application/vnd.github.raw"]
    ).decode("utf-8")


def gh_try_raw(endpoint: str) -> str | None:
    proc = subprocess.run(
        ["gh", "api", endpoint, "-H", "Accept: application/vnd.github.raw"],
        capture_output=True,
    )
    if proc.returncode != 0:
        return None
    return proc.stdout.decode("utf-8")


def get_active_login() -> str:
    return gh_api("user")["login"]


def fetch_mitnc_license(holder: str) -> str:
    raw = gh_raw(MITNC_LICENSE_ENDPOINT)
    if MITNC_TEMPLATE_HOLDER not in raw:
        raise RuntimeError(f"Expected template line {MITNC_TEMPLATE_HOLDER!r} not found in upstream LICENSE")
    text = raw.replace(MITNC_TEMPLATE_HOLDER, f"Copyright (c) {MITNC_YEAR_PLACEHOLDER} {holder}", 1)
    if not text.endswith("\n"):
        text += "\n"
    return text


def list_repos(owner: str, limit: int = 200) -> list[dict[str, Any]]:
    out = subprocess.check_output(
        [
            "gh",
            "repo",
            "list",
            owner,
            "--limit",
            str(limit),
            "--json",
            "name,nameWithOwner,isFork,isArchived,visibility,defaultBranchRef,licenseInfo",
        ]
    )
    return json.loads(out.decode("utf-8"))


def detect_existing_copyright_holders(license_text: str) -> list[str]:
    holders: list[str] = []
    for line in license_text.splitlines():
        m = re.search(r"Copyright\s+(?:\(c\)|©)\s*(?:\d{4}(?:\s*[-–,]\s*\d{4})?\s+)?(.+)", line, re.IGNORECASE)
        if m:
            holder = m.group(1).strip()
            if holder and not holder.startswith("["):
                holders.append(holder)
    return holders


def looks_third_party(holders: list[str], allowed_names: set[str]) -> str | None:
    lowered_allowed = {n.lower() for n in allowed_names if n}
    for holder in holders:
        h = holder.lower()
        if any(name in h for name in lowered_allowed):
            continue
        return holder
    return None


def update_pyproject_toml(text: str) -> str:
    lines = text.splitlines(True)
    out: list[str] = []
    in_project = False
    inserted = False
    changed = False

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("[") and stripped.endswith("]"):
            if in_project and not inserted:
                out.append(f'license = "{MITNC_SPDX}"\n')
                out.append('license-files = ["LICENSE"]\n')
                inserted = True
                changed = True
            in_project = stripped == "[project]"
        if in_project and (stripped.startswith("license =") or stripped.startswith("license-files =")):
            changed = True
            continue
        out.append(line)
        if in_project and not inserted and stripped.startswith("requires-python"):
            out.append(f'license = "{MITNC_SPDX}"\n')
            out.append('license-files = ["LICENSE"]\n')
            inserted = True
            changed = True

    if in_project and not inserted:
        out.append(f'license = "{MITNC_SPDX}"\n')
        out.append('license-files = ["LICENSE"]\n')
        inserted = True
        changed = True

    if not inserted:
        return text
    result = "".join(out)
    return result if (changed or result != text) else text


def update_package_json(text: str) -> str:
    data = json.loads(text)
    if data.get("license") == "SEE LICENSE IN LICENSE":
        return text
    new_data: dict[str, Any] = {}
    inserted = False
    for k, v in data.items():
        if k == "license":
            new_data[k] = "SEE LICENSE IN LICENSE"
            inserted = True
        else:
            new_data[k] = v
        if k == "version" and "license" not in data:
            new_data["license"] = "SEE LICENSE IN LICENSE"
            inserted = True
    if not inserted:
        new_data["license"] = "SEE LICENSE IN LICENSE"
    return json.dumps(new_data, indent=2, ensure_ascii=False) + "\n"


def update_cargo_toml(text: str) -> str:
    lines = text.splitlines(True)
    out: list[str] = []
    in_package = False
    inserted = False

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("[") and stripped.endswith("]"):
            if in_package and not inserted:
                out.append('license-file = "LICENSE"\n')
                inserted = True
            in_package = stripped == "[package]"
        if in_package and re.match(r"^license(-file)?\s*=", stripped):
            continue
        out.append(line)

    if in_package and not inserted:
        out.append('license-file = "LICENSE"\n')
        inserted = True

    return "".join(out) if inserted else text


def commit_files(repo: str, branch: str, files: dict[str, str], message: str) -> str:
    ref = gh_api(f"repos/{repo}/git/ref/heads/{branch}")
    head_sha = ref["object"]["sha"]
    head_commit = gh_api(f"repos/{repo}/git/commits/{head_sha}")
    base_tree = head_commit["tree"]["sha"]

    tree_entries = []
    for path, content in files.items():
        blob = gh_api(f"repos/{repo}/git/blobs", "POST", {"content": content, "encoding": "utf-8"})
        tree_entries.append({"path": path, "mode": "100644", "type": "blob", "sha": blob["sha"]})

    new_tree = gh_api(f"repos/{repo}/git/trees", "POST", {"base_tree": base_tree, "tree": tree_entries})
    new_commit = gh_api(
        f"repos/{repo}/git/commits",
        "POST",
        {"message": message, "tree": new_tree["sha"], "parents": [head_sha]},
    )
    gh_api(f"repos/{repo}/git/refs/heads/{branch}", "PATCH", {"sha": new_commit["sha"], "force": False})
    return new_commit["sha"]


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch-apply MITNC-1.0 license to your GitHub repositories.")
    parser.add_argument("--owner", help="GitHub username/org (defaults to currently logged-in gh user).")
    parser.add_argument("--copyright-holder", help="Copyright holder name (defaults to --owner).")
    parser.add_argument("--visibility", choices=["all", "public", "private"], default="public", help="Filter repos by visibility.")
    parser.add_argument("--exclude", default="", help="Comma-separated repo names (with or without owner/) to skip.")
    parser.add_argument("--update-metadata", action="store_true", help="Also update pyproject.toml / package.json / Cargo.toml.")
    parser.add_argument("--force-third-party", action="store_true", help="Do NOT skip repos whose existing LICENSE names another copyright holder.")
    parser.add_argument("--apply", action="store_true", help="Actually commit changes (default is dry-run).")
    parser.add_argument("--limit", type=int, default=200, help="Maximum repositories to fetch.")
    args = parser.parse_args()

    owner = args.owner or get_active_login()
    holder = args.copyright_holder or owner
    excludes = {item.strip().lower() for item in args.exclude.split(",") if item.strip()}
    allowed_holders = {owner, holder}

    mitnc_license = fetch_mitnc_license(holder)
    repos = list_repos(owner, limit=args.limit)

    mode = "APPLY" if args.apply else "DRY-RUN"
    print(f"[{mode}] Owner: {owner} | Copyright: {holder} | Visibility: {args.visibility} | Repos scanned: {len(repos)}\n")

    updated = 0
    skipped = 0

    for repo in repos:
        full_name = repo["nameWithOwner"]
        short_name = repo["name"]
        vis = (repo.get("visibility") or "").lower()
        branch_ref = repo.get("defaultBranchRef")
        branch = branch_ref["name"] if branch_ref else None

        if full_name.lower() in excludes or short_name.lower() in excludes:
            print(f"SKIP  {full_name}: excluded by --exclude")
            skipped += 1
            continue
        if repo.get("isFork"):
            print(f"SKIP  {full_name}: fork (preserve upstream license)")
            skipped += 1
            continue
        if repo.get("isArchived"):
            print(f"SKIP  {full_name}: archived")
            skipped += 1
            continue
        if args.visibility != "all" and vis != args.visibility:
            print(f"SKIP  {full_name}: visibility is {vis}")
            skipped += 1
            continue
        if not branch:
            print(f"SKIP  {full_name}: empty repository (no default branch)")
            skipped += 1
            continue

        existing_lic = gh_try_raw(f"repos/{full_name}/contents/LICENSE")
        if existing_lic and "MITNC-1.0" in existing_lic:
            print(f"OK    {full_name}: already uses MITNC-1.0")
            skipped += 1
            continue

        if existing_lic and not args.force_third_party:
            holders = detect_existing_copyright_holders(existing_lic)
            other = looks_third_party(holders, allowed_holders)
            if other:
                print(f"WARN  {full_name}: skipped — existing LICENSE mentions third-party copyright '{other}'")
                skipped += 1
                continue

        changes: dict[str, str] = {"LICENSE": mitnc_license}

        if args.update_metadata:
            for meta_file, updater in (
                ("pyproject.toml", update_pyproject_toml),
                ("package.json", update_package_json),
                ("Cargo.toml", update_cargo_toml),
            ):
                content = gh_try_raw(f"repos/{full_name}/contents/{meta_file}")
                if content is None:
                    continue
                new_content = updater(content)
                if new_content != content:
                    changes[meta_file] = new_content

        msg = "chore: switch license to MITNC-1.0" if existing_lic else "chore: add MITNC-1.0 license"
        if args.apply:
            sha = commit_files(full_name, branch, changes, msg)
            print(f"DONE  {full_name}: committed {sha[:7]} ({', '.join(changes.keys())})")
        else:
            print(f"PLAN  {full_name} ({branch}): would update {', '.join(changes.keys())} | {msg}")
        updated += 1

    print(f"\nSummary [{mode}]: {updated} repo(s) {'updated' if args.apply else 'planned'}, {skipped} skipped.")
    if not args.apply and updated > 0:
        print("Re-run with --apply to commit these changes.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
