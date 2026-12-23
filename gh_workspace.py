#!/usr/bin/env python3
"""Minimal workspace CLI for managing multiple git/GitHub repos in one folder."""

from __future__ import annotations

import curses
import json
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = (
    Path(os.environ["GH_WORKSPACE_DIR"]).expanduser().resolve()
    if os.environ.get("GH_WORKSPACE_DIR")
    else Path.cwd().resolve()
)
CMD_NAME = os.environ.get("GH_WORKSPACE_CMD") or Path(sys.argv[0]).name
USE_COLOR = sys.stdout.isatty() and os.environ.get("NO_COLOR") is None


def color(text: str, code: str) -> str:
    return f"\033[{code}m{text}\033[0m" if USE_COLOR else text


def run(cmd: list[str], cwd: Path | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)


def local_repos() -> list[Path]:
    return sorted(
        p for p in ROOT.iterdir()
        if p.is_dir() and not p.name.startswith(".") and (p / ".git").exists()
    )


def remote_slug(repo: Path) -> str | None:
    res = run(["git", "-C", str(repo), "remote", "get-url", "origin"])
    if res.returncode != 0:
        return None
    url = res.stdout.strip()
    m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(?:\.git)?$", url, re.IGNORECASE)
    return m.group(1).lower() if m else None


def plural_commits(n: int) -> str:
    return "1 commit" if n == 1 else f"{n} commits"


def branch_diff_text(branch: str, upstream: str | None, ahead: int, behind: int) -> str:
    if upstream:
        if ahead and behind:
            return f"{branch}: {plural_commits(ahead)} ahead, {plural_commits(behind)} behind {upstream}"
        if ahead:
            return f"{branch}: {plural_commits(ahead)} ahead of {upstream}"
        if behind:
            return f"{branch}: {plural_commits(behind)} behind {upstream}"
        return f"{branch}: up to date with {upstream}"
    return f"{branch}: {plural_commits(ahead)} ahead (no upstream)"


def pick_items_curses(
    items: list[tuple[str, str]],
    title: str,
    action: str,
    preselect_all: bool = False,
) -> list[int]:
    selected: set[int] = set(range(len(items))) if preselect_all else set()

    def _ui(stdscr: curses.window) -> list[int]:
        curses.curs_set(0)
        stdscr.keypad(True)
        idx = 0
        offset = 0

        while True:
            stdscr.erase()
            h, w = stdscr.getmaxyx()
            max_w = max(1, w - 1)
            header = f"{title} (↑/↓ move, Space toggle, a all, Enter {action}, q quit)"
            stdscr.addnstr(0, 0, header, max_w, curses.A_BOLD)
            if h > 1:
                stdscr.addnstr(1, 0, f"{len(selected)}/{len(items)} selected", max_w, curses.A_DIM)

            visible = max(1, (h - 3) // 2)
            if idx < offset:
                offset = idx
            elif idx >= offset + visible:
                offset = idx - visible + 1

            for row in range(visible):
                item_i = offset + row
                if item_i >= len(items):
                    break
                name, subtitle = items[item_i]
                mark = "[x]" if item_i in selected else "[ ]"
                y = 3 + row * 2
                if y >= h:
                    break
                is_cur = item_i == idx
                title_attr = (curses.A_REVERSE | curses.A_BOLD) if is_cur else curses.A_BOLD
                sub_attr = curses.A_REVERSE if is_cur else curses.A_DIM
                stdscr.addnstr(y, 0, f"{mark} {name}", max_w, title_attr)
                if y + 1 < h and subtitle:
                    stdscr.addnstr(y + 1, 0, f"    {subtitle}", max_w, sub_attr)

            stdscr.refresh()
            key = stdscr.getch()

            if key in (ord("q"), 27):
                return []
            if key in (curses.KEY_UP, ord("k")):
                idx = (idx - 1) % len(items)
            elif key in (curses.KEY_DOWN, ord("j")):
                idx = (idx + 1) % len(items)
            elif key == ord(" "):
                if idx in selected:
                    selected.remove(idx)
                else:
                    selected.add(idx)
            elif key == ord("a"):
                if len(selected) == len(items):
                    selected.clear()
                else:
                    selected.update(range(len(items)))
            elif key in (curses.KEY_ENTER, 10, 13):
                return sorted(selected)

    return curses.wrapper(_ui)


def pick_items_fallback(
    items: list[tuple[str, str]],
    title: str,
    action: str,
    preselect_all: bool = False,
) -> list[int]:
    print(f"{title}:")
    mark = "[x]" if preselect_all else "[ ]"
    for i, (name, subtitle) in enumerate(items, 1):
        print(f"  {i:>2}. {mark} {color(name, '1')}")
        if subtitle:
            print(f"          {color(subtitle, '2')}")

    if preselect_all:
        prompt = f"\nPress Enter to {action} all, enter numbers to pick specific ones, or 'q' to cancel: "
    else:
        prompt = f"\nEnter numbers to {action} (e.g. 1 3), 'a' for all, or Enter to cancel: "

    raw = input(prompt).strip()
    if not raw:
        return list(range(len(items))) if preselect_all else []
    if raw.lower() in ("q", "quit", "n", "none"):
        return []
    if raw.lower() == "a":
        return list(range(len(items)))

    chosen: list[int] = []
    seen: set[int] = set()
    for token in re.split(r"[\s,]+", raw):
        if token.isdigit():
            n = int(token)
            if 1 <= n <= len(items) and n not in seen:
                seen.add(n)
                chosen.append(n - 1)
    return chosen


def pick_items(
    items: list[tuple[str, str]],
    title: str,
    action: str,
    preselect_all: bool = False,
) -> list[int] | None:
    try:
        if sys.stdin.isatty() and sys.stdout.isatty():
            return pick_items_curses(items, title, action, preselect_all=preselect_all)
        return pick_items_fallback(items, title, action, preselect_all=preselect_all)
    except KeyboardInterrupt:
        print("\nCancelled.")
        return None
    except curses.error:
        return pick_items_fallback(items, title, action, preselect_all=preselect_all)


def inspect_pullable(repo: Path) -> tuple[Path, str, str | None, int, int, int, str | None]:
    fetch = run(["git", "-C", str(repo), "fetch", "--quiet"])
    fetch_err = (fetch.stderr or fetch.stdout).strip() if fetch.returncode != 0 else None

    branch = run(["git", "-C", str(repo), "rev-parse", "--abbrev-ref", "HEAD"]).stdout.strip() or "HEAD"
    up_res = run(["git", "-C", str(repo), "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
    upstream = up_res.stdout.strip() if up_res.returncode == 0 else None

    behind = ahead = 0
    if upstream:
        cnt = run(["git", "-C", str(repo), "rev-list", "--left-right", "--count", f"{upstream}...HEAD"])
        if cnt.returncode == 0:
            parts = cnt.stdout.strip().split()
            if len(parts) == 2:
                behind, ahead = int(parts[0]), int(parts[1])

    dirty = len(check_uncommitted(repo))
    return repo, branch, upstream, behind, ahead, dirty, fetch_err


def cmd_pull(preselect_all: bool = False) -> int:
    repos = local_repos()
    if not repos:
        print(f"No git repositories found in {ROOT}")
        return 0

    with ThreadPoolExecutor(max_workers=min(8, len(repos))) as pool:
        results = list(pool.map(inspect_pullable, repos))

    fetch_errors: list[tuple[Path, str]] = []
    pullable: list[tuple[Path, tuple[str, str]]] = []

    for repo, branch, upstream, behind, ahead, dirty, fetch_err in results:
        if fetch_err:
            fetch_errors.append((repo, fetch_err))
        if behind > 0 and upstream:
            subtitle = branch_diff_text(branch, upstream, ahead, behind)
            if dirty > 0:
                subtitle += f" · {dirty} uncommitted"
            pullable.append((repo, (repo.name, subtitle)))

    for repo, err in fetch_errors:
        first_line = err.splitlines()[0]
        print(f"{color('⚠', '33')} {color(repo.name, '1')}: fetch failed ({first_line})", file=sys.stderr)

    if not pullable:
        if fetch_errors:
            return 1
        print(f"{color('✓', '32')} All {len(repos)} repo(s) are already up to date.")
        return 0

    indices = pick_items(
        [item for _, item in pullable],
        title="Select repos to pull",
        action="pull",
        preselect_all=preselect_all,
    )
    if indices is None:
        return 130
    if not indices:
        print("Nothing selected.")
        return 0

    chosen = [pullable[i][0] for i in indices]
    failed = 0
    for repo in chosen:
        res = run(["git", "-C", str(repo), "pull"])
        out = (res.stdout + res.stderr).strip()
        if res.returncode == 0:
            print(f"{color('✓', '32')} {color(repo.name, '1')}")
            for line in out.splitlines():
                print(f"  {line}")
        else:
            failed += 1
            print(f"{color('✗', '31')} {color(repo.name, '1')}")
            for line in out.splitlines():
                print(f"  {color(line, '31')}")

    if failed:
        print(f"\n{color(f'{failed}/{len(chosen)} repo(s) failed to pull.', '31')}")
        return 1
    print(f"\n{color(f'Pulled {len(chosen)} repo(s).', '32')}")
    return 0


def cmd_clone(owner: str | None = None) -> int:
    if not shutil.which("gh"):
        print("Error: GitHub CLI ('gh') is not installed.", file=sys.stderr)
        return 1

    cmd = ["gh", "repo", "list"]
    if owner:
        cmd.append(owner)
    cmd += ["--limit", "1000", "--json", "name,nameWithOwner,description,isPrivate"]

    res = run(cmd)
    if res.returncode != 0:
        print(res.stderr.strip() or "Failed to list GitHub repositories.", file=sys.stderr)
        return res.returncode

    all_repos: list[dict] = json.loads(res.stdout or "[]")
    local_names = {p.name.lower() for p in ROOT.iterdir() if p.is_dir()}
    local_slugs = {s for r in local_repos() if (s := remote_slug(r))}

    missing = [
        r for r in all_repos
        if r["name"].lower() not in local_names
        and r["nameWithOwner"].lower() not in local_slugs
    ]

    if not missing:
        print("All GitHub repos are already in this folder.")
        return 0

    items: list[tuple[str, str]] = []
    for r in missing:
        vis = "private" if r.get("isPrivate") else "public"
        desc_text = " ".join((r.get("description") or "").split())
        subtitle = f"{vis} — {desc_text}" if desc_text else vis
        items.append((r["nameWithOwner"], subtitle))

    indices = pick_items(items, title="Select repos to clone", action="clone", preselect_all=False)
    if indices is None:
        return 130
    if not indices:
        print("Nothing selected.")
        return 0

    chosen = [missing[i] for i in indices]
    failed = 0
    for r in chosen:
        dest = ROOT / r["name"]
        print(f"\n{color('Cloning', '36')} {color(r['nameWithOwner'], '1')} -> {dest.name}")
        proc = subprocess.run(["gh", "repo", "clone", r["nameWithOwner"], str(dest)])
        if proc.returncode != 0:
            failed += 1

    if failed:
        print(f"\n{color(f'{failed}/{len(chosen)} repo(s) failed to clone.', '31')}")
        return 1
    print(f"\n{color(f'Cloned {len(chosen)} repo(s).', '32')}")
    return 0


def unpushed_branches(repo: Path) -> list[tuple[str, str | None, int, int]]:
    """Return list of (branch, upstream_or_None, ahead, behind) for branches with unpushed commits."""
    found: list[tuple[str, str | None, int, int]] = []
    refs = run([
        "git", "-C", str(repo), "for-each-ref",
        "--format=%(refname:short)\t%(upstream:short)",
        "refs/heads",
    ])
    for line in refs.stdout.splitlines():
        if not line:
            continue
        branch, _, upstream = line.partition("\t")
        if upstream:
            cnt = run(["git", "-C", str(repo), "rev-list", "--left-right", "--count", f"{upstream}...{branch}"])
            if cnt.returncode == 0:
                parts = cnt.stdout.strip().split()
                if len(parts) == 2:
                    behind, ahead = int(parts[0]), int(parts[1])
                    if ahead > 0:
                        found.append((branch, upstream, ahead, behind))
            else:
                fb = run(["git", "-C", str(repo), "rev-list", "--count", branch, "--not", "--remotes"])
                n = int(fb.stdout.strip() or "0") if fb.returncode == 0 else 0
                if n > 0:
                    found.append((branch, None, n, 0))
        else:
            fb = run(["git", "-C", str(repo), "rev-list", "--count", branch, "--not", "--remotes"])
            n = int(fb.stdout.strip() or "0") if fb.returncode == 0 else 0
            if n > 0:
                found.append((branch, None, n, 0))
    return found


def check_uncommitted(repo: Path) -> list[str]:
    res = run(["git", "-C", str(repo), "status", "--porcelain"])
    if res.returncode != 0:
        return []
    return [line for line in res.stdout.splitlines() if line]


def cmd_push(preselect_all: bool = False) -> int:
    repos = local_repos()
    if not repos:
        print(f"No git repositories found in {ROOT}")
        return 0

    pushable: list[tuple[Path, list[tuple[str, str | None, int, int]], tuple[str, str]]] = []
    uncommitted_only: list[tuple[Path, str, list[str]]] = []

    for repo in repos:
        current = run(["git", "-C", str(repo), "rev-parse", "--abbrev-ref", "HEAD"]).stdout.strip() or "HEAD"
        branches = unpushed_branches(repo)
        dirty = check_uncommitted(repo)

        if branches:
            parts = [
                branch_diff_text(b, up, ahead, behind)
                for b, up, ahead, behind in branches
            ]
            if dirty:
                parts.append(f"{len(dirty)} uncommitted")
            pushable.append((repo, branches, (repo.name, " · ".join(parts))))
        elif dirty:
            uncommitted_only.append((repo, current, dirty))

    if not pushable:
        if uncommitted_only:
            print(color("Uncommitted changes (commit before pushing):", "33"))
            for repo, current, dirty in uncommitted_only:
                print(f"  {color(repo.name, '1')} {color(f'({current})', '36')} — {len(dirty)} file(s)")
                for item in dirty:
                    print(f"    {item}")
            print("\nNo repos have unpushed commits to push.")
        else:
            print(f"{color('✓', '32')} All {len(repos)} repo(s) are clean and pushed.")
        return 0

    indices = pick_items(
        [item for _, _, item in pushable],
        title="Select repos to push",
        action="push",
        preselect_all=preselect_all,
    )
    if indices is None:
        return 130
    if not indices:
        if uncommitted_only:
            print(color("Uncommitted changes (commit before pushing):", "33"))
            for repo, current, dirty in uncommitted_only:
                print(f"  {color(repo.name, '1')} {color(f'({current})', '36')} — {len(dirty)} file(s)")
        print("Nothing selected.")
        return 0

    chosen = [pushable[i] for i in indices]
    failed = 0
    for repo, branches, _ in chosen:
        repo_failed = False
        outputs: list[str] = []
        for branch, upstream, _, _ in branches:
            if upstream and "/" in upstream:
                remote, remote_branch = upstream.split("/", 1)
                res = run(["git", "-C", str(repo), "push", remote, f"{branch}:{remote_branch}"])
            else:
                res = run(["git", "-C", str(repo), "push", "-u", "origin", branch])
            out = (res.stdout + res.stderr).strip()
            if out:
                outputs.extend(out.splitlines())
            if res.returncode != 0:
                repo_failed = True

        if repo_failed:
            failed += 1
            print(f"{color('✗', '31')} {color(repo.name, '1')}")
            for line in outputs:
                print(f"  {color(line, '31')}")
        else:
            print(f"{color('✓', '32')} {color(repo.name, '1')}")
            for line in outputs:
                print(f"  {line}")

    if uncommitted_only:
        print(f"\n{color('Uncommitted changes (commit before pushing):', '33')}")
        for repo, current, dirty in uncommitted_only:
            print(f"  {color(repo.name, '1')} {color(f'({current})', '36')} — {len(dirty)} file(s)")
            for item in dirty:
                print(f"    {item}")

    if failed:
        print(f"\n{color(f'{failed}/{len(chosen)} repo(s) failed to push.', '31')}")
        return 1
    print(f"\n{color(f'Pushed {len(chosen)} repo(s).', '32')}")
    return 0


def default_remote_ref(repo: Path) -> str | None:
    ref = run(["git", "-C", str(repo), "symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD"])
    if ref.returncode == 0 and ref.stdout.strip():
        return ref.stdout.strip()
    for candidate in ("origin/main", "origin/master"):
        if run(["git", "-C", str(repo), "rev-parse", "--verify", "--quiet", candidate]).returncode == 0:
            return candidate
    return None


def format_divergence(branch: str, target: str, ahead: int, behind: int) -> str | None:
    if ahead and behind:
        return (
            f"{branch}: {color(f'↑{ahead} ahead', '33')}, "
            f"{color(f'↓{behind} behind', '31')} ({target})"
        )
    if ahead:
        return f"{branch}: {color(f'↑{ahead} ahead', '33')} ({target})"
    if behind:
        return f"{branch}: {color(f'↓{behind} behind', '31')} ({target})"
    return None


def check_remote_status(repo: Path) -> tuple[Path, str, list[str], str | None]:
    fetch = run(["git", "-C", str(repo), "fetch", "--quiet"])
    fetch_err = (fetch.stderr or fetch.stdout).strip() if fetch.returncode != 0 else None

    branch_res = run(["git", "-C", str(repo), "rev-parse", "--abbrev-ref", "HEAD"])
    current = branch_res.stdout.strip() or "unknown"

    diffs: list[str] = []
    upstreams: dict[str, str] = {}
    refs = run([
        "git", "-C", str(repo), "for-each-ref",
        "--format=%(refname:short)\t%(upstream:short)",
        "refs/heads",
    ])
    for line in refs.stdout.splitlines():
        if not line:
            continue
        branch, _, upstream = line.partition("\t")
        upstreams[branch] = upstream
        if upstream:
            cnt = run(["git", "-C", str(repo), "rev-list", "--left-right", "--count", f"{upstream}...{branch}"])
            if cnt.returncode == 0:
                parts = cnt.stdout.strip().split()
                if len(parts) == 2:
                    msg = format_divergence(branch, upstream, int(parts[1]), int(parts[0]))
                    if msg:
                        diffs.append(msg)
            else:
                fb = run(["git", "-C", str(repo), "rev-list", "--count", branch, "--not", "--remotes"])
                n = int(fb.stdout.strip() or "0") if fb.returncode == 0 else 0
                if n > 0:
                    diffs.append(f"{branch}: {color(f'↑{n} ahead', '33')} (upstream {upstream} gone)")
        else:
            fb = run(["git", "-C", str(repo), "rev-list", "--count", branch, "--not", "--remotes"])
            n = int(fb.stdout.strip() or "0") if fb.returncode == 0 else 0
            if n > 0:
                diffs.append(f"{branch}: {color(f'↑{n} ahead', '33')} (no upstream)")

    default_ref = default_remote_ref(repo)
    if default_ref and current not in ("HEAD", "unknown") and upstreams.get(current) != default_ref:
        cnt = run(["git", "-C", str(repo), "rev-list", "--left-right", "--count", f"{default_ref}...{current}"])
        if cnt.returncode == 0:
            parts = cnt.stdout.strip().split()
            if len(parts) == 2:
                msg = format_divergence(current, default_ref, int(parts[1]), int(parts[0]))
                if msg:
                    diffs.append(msg)

    return repo, current, diffs, fetch_err


def cmd_status() -> int:
    repos = local_repos()
    if not repos:
        print(f"No git repositories found in {ROOT}")
        return 0

    with ThreadPoolExecutor(max_workers=min(8, len(repos))) as pool:
        results = list(pool.map(check_remote_status, repos))

    out_of_sync = 0
    fetch_failed = 0
    for repo, current, diffs, fetch_err in results:
        if not diffs and not fetch_err:
            continue
        if diffs:
            out_of_sync += 1
        if fetch_err:
            fetch_failed += 1

        print(f"{color(repo.name, '1')} {color(f'({current})', '36')}")
        if fetch_err:
            first_line = fetch_err.splitlines()[0]
            print(f"  {color(f'⚠ fetch failed: {first_line}', '31')}")
        for item in diffs:
            print(f"  • {item}")

    if out_of_sync == 0 and fetch_failed == 0:
        print(f"{color('✓', '32')} All {len(repos)} repo(s) are up to date with remote.")
    else:
        summary: list[str] = []
        if out_of_sync:
            summary.append(f"{out_of_sync}/{len(repos)} repo(s) ahead or behind remote")
        if fetch_failed:
            summary.append(f"{fetch_failed} failed to fetch")
        print(f"\n{', '.join(summary)}.")
    return 1 if fetch_failed else 0


def usage(code: int = 1) -> int:
    print(
        f"Usage: {CMD_NAME} <command>\n\n"
        "Commands:\n"
        "  gh:pull [all]     Select and pull repos behind remote ('all' preselects all)\n"
        "  gh:clone [owner]  Select and clone GitHub repos not in this workspace\n"
        "  gh:push [all]     Select and push repos with unpushed commits ('all' preselects all)\n"
        "  gh:status         List repos that are ahead or behind remote"
    )
    return code


def main(argv: list[str]) -> int:
    if not argv:
        return usage(1)
    if argv[0] in ("-h", "--help"):
        return usage(0)

    cmd = argv[0]
    if cmd == "gh:pull" and (len(argv) == 1 or (len(argv) == 2 and argv[1] == "all")):
        return cmd_pull(preselect_all=len(argv) == 2)
    if cmd == "gh:clone" and len(argv) <= 2:
        return cmd_clone(argv[1] if len(argv) == 2 else None)
    if cmd == "gh:push" and (len(argv) == 1 or (len(argv) == 2 and argv[1] == "all")):
        return cmd_push(preselect_all=len(argv) == 2)
    if cmd == "gh:status" and len(argv) == 1:
        return cmd_status()

    print(f"Unknown command or invalid arguments: {' '.join(argv)}\n", file=sys.stderr)
    return usage()


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
