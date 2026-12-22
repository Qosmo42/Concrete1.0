# version-backup

Archive numbered versions of a deliverable (`vN`) into a zip and push them to a GitHub storage repo, one numbered commit per version: `<zip> [1]`, `<zip> [2]`, ...

Extracted from a report workflow keeping every DOCX/PDF thesis draft on a private storage repo. Nothing tied to one person/document: choose repo, zip name, file pattern in `spec.toml`.

## What it does
After producing a new version:
1. Finds files matching `version_glob` (`report_v*.docx` → `report_v1.docx`, `v2`, ...).
2. Zips the **second newest** version (newest still in progress) + same-numbered companions matching `keep_files` (`v2.pdf`, `v2.md`, ...).
3. Pushes zip as `<zip> [n]`, next number in that zip's commit history (via `gh api`; other zips keep independent counters).
4. After successful push, asks what to do with local archived copy (`delete_previous = "ask"|"never"|"always"`).

Always the version *before* newest: interrupted push keeps previous version and retries next time.

## Requirements
- Python 3.11+ (`tomllib` reads `spec.toml`)
- `git`
- GitHub CLI `gh`, authenticated (`gh auth login`), with access to storage repo
- A storage repo (private fine), ideally created once and shared by projects

## Setup
```sh
cp archive.py spec.example.toml /path/to/project/
cd /path/to/project
mv spec.example.toml spec.toml
$EDITOR spec.toml        # repo, zip_name, version_glob (keep_files optional)
```
Never put a token in `spec.toml`: `gh` stores credentials itself. `.cache/storage` clones on first run.

## Configuration (`spec.toml`)
- `repo` (required): GitHub repo (`owner/name`) holding zips.
- `zip_name` (required): zip filename; also commit-message prefix.
- `version_glob` (required): pattern for versioned files; `v<N>` parsed per name.
- `keep_files` (default `["*.pdf"]`): globs for same-numbered companions (`[]` = main file only).
- `keep_pdf` (legacy): old boolean key, still honoured when `keep_files` absent.
- `delete_previous` (default `ask`): `ask` prompt, `never` keep, `always` delete without prompt.
- `cache_dir` (default `.cache/storage`): local clone cache.

## Usage
```sh
# after a build produced report_v8.docx
python3 archive.py            # or: python3 archive.py /path/to/project
```
Output:
```
pushed report.zip [8] (v8) to tpc-pascal/storage
Delete v8? (y/N)
```

## Reusing the storage repo
Several projects can share one storage repo: each has its own `zip_name`, and `[n]` counts per zip file. This folder itself lives in `tpc-pascal/storage` next to report zips extracted from it.
