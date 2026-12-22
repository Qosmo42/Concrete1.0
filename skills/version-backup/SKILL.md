---
name: backup-your-data-to-github
description: Archive numbered versions of a report or build (vN) into a zip and push it to a GitHub storage repo with "<file>.zip [n]" commits, then ask before deleting the previous version. Use when asked to back up, archive, or push data or reports to GitHub storage.
---

# Backup Your Data to GitHub

Keep every version of a deliverable safe: zip the previous version, push it to a GitHub storage repo with a numbered commit, delete the local copy only after a successful push.

## When to use
- "back up the previous version", "archive vN", "push the report to GitHub storage"
- A build produced a new version; preserve the old one remotely before cleanup
- Asked to share a backup workflow

## One-time setup (human)
1. Install + authenticate GitHub CLI: `gh auth login`.
2. Create (or fork) your own storage repo.
3. Copy `spec.example.toml` to `spec.toml` in the project; fill `repo`, `zip_name`, `version_glob`.

Never put a token in this skill or `spec.toml`: `gh` stores credentials itself; a skill may be shared.

## Configuration (`spec.toml`)
- `repo` (required): GitHub repo (`owner/name`) holding zips.
- `zip_name` (required): zip filename; also commit-message prefix.
- `version_glob` (required): pattern matching versioned files.
- `keep_files` (default `["*.pdf"]`): globs for same-numbered companion files to zip (`[]` = main file only).
- `keep_pdf` (legacy): old boolean key, still honoured when `keep_files` absent.
- `delete_previous` (default `ask`): `ask` prompt, `never` keep, `always` delete without prompting.
- `cache_dir` (default `.cache/storage`): local clone cache of storage repo.

Nothing tied to one person/report: each user chooses repo, zip name, file pattern.

## Procedure
1. **Find versions:** files matching `version_glob`; parse `v<N>` suffix; take newest `N` + previous `N-1`; no previous → stop, nothing to archive.
2. **Zip previous:** add `v(N-1)` main file + every same-numbered file matching `keep_files` (e.g. `.pdf`, `.md`) to `zip_name` in temp dir using `zipfile.ZIP_DEFLATED`.
3. **Update clone cache:** if `cache_dir` lacks `.git`, `git clone --depth 1 https://github.com/<repo>`; else `git pull --ff-only`. Never force-push or rewrite history.
4. **Sequence number:** query exact zip history via `gh api "repos/<repo>/commits?path=<zip_name>&per_page=100"`; read `<zip_name> [k]` messages, max `k` → use `k+1`; no history → `1`. Counter per filename, not per repo.
5. **Commit + push:** copy zip into cache, `git add <zip_name>`, `git commit -m "<zip_name> [<k>]"`, `git push`.
6. **Only after successful push**, apply `delete_previous`: `ask` → print `Pushed v(N-1) to <repo>. Delete v(N-1)? (y/N)`, delete only on `y`/`Y` (empty/Enter/EOF keeps files); `always` → delete without prompt; `never` → keep everything. Delete removes main file + companions matching `keep_files`.

## Run it
`archive.py` implements this: `python3 archive.py [project-dir]` (reads `spec.toml` in project-dir; default `.`). Build scripts can call it at build end so each new version archives the previous one automatically.

## Safety rules
- Never delete a local version before its zip pushes successfully.
- Push fails (offline, no permission, merge conflict): stop, print error, delete nothing.
- Build fails halfway: remove only the half-written output being created; never touch older versions.
- Never rewrite storage history, force-push, or embed credentials anywhere.

## Sharing
Send whole skill dir (`SKILL.md`, `spec.example.toml`, `archive.py`). Recipient runs `gh auth login`, creates own storage repo, edits `repo` in `spec.toml`. Nothing tied to one person's account.
