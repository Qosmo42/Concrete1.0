# Workspace organization standard (shared)

> Version: 1.1
> One shared standard at workspace root (e.g. `~/Work/WORKSPACE_STANDARD.md`); project `AGENTS.md` points here, never copies; upgrades reach every project immediately. Log changes under "Changes" below.

## 1. Inheritance
- Each project (workspace subdirectory) has exactly one `AGENTS.md`:
  1. Pointer: `Follow <absolute path to WORKSPACE_STANDARD.md>`.
  2. Project-specific: goal, file inventory + status table, progress log, open items.
- Absolute paths so pointers work at any depth.
- Project layout: `input/documents/` (source material, read-only), `input/images/` (input or reference images), `output/` (drafts and deliverables). `AGENTS.md` stays at the project root so it loads each session.
- Status-table paths are relative to the project root and include `input/` or `output/`.
- Status subdirectories (`done/`, `writing/`) are forbidden: `input/` and `output/` are layout, not status.
- Never copy shared rules into project `AGENTS.md`; copies drift.

## 2. File status
Every project file tracked in one `AGENTS.md` table:

| Status | Meaning |
|---|---|
| `To use` | Known, not read/used yet |
| `In use` | Currently read/written |
| `Used` | Done, still useful for reference |
| `Unused` | No longer useful; one-line reason, keep file |

Example: `file-name.docx` | short role | `To use`.

- Change status by editing one row; never status subdirectories or move files (recorded paths break).
- Don't edit/overwrite originals without asking; drafts = new files.
- Read binaries (.doc/.docx/.pdf...) via converter into temp dir; originals untouched.

## 3. Session memory
- `AGENTS.md` = project memory; read first each new session.
- After each meaningful step (work done, decision, new open item): immediately update progress log, status table, open items.
- Keep only useful info; remove finished items that no longer matter.

## 4. Upgrading
- Edit this file, bump `Version`, add a line under "Changes".
- Projects inherit automatically; no action.
- Major changes needing project `AGENTS.md` edits: state "migration required" + instructions.

## Changes
- 1.0: initial version, shared by all projects.
- 1.1: document the input/output project layout; clarify it against the no-file-moving rule.
