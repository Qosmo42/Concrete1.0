---
name: project-memory
description: Keep project context across sessions with one AGENTS.md per project pointing to shared WORKSPACE_STANDARD.md at workspace root; use for new project folders, work surviving into a new session, or organizing reports/files by status.
---

# Project Memory

One source of truth for workspace organization + one memory file per project pointing to it: `AGENTS.md` read first → context survives new sessions; rule upgrades reach every project at once since nothing is copied.

## When to use
- New project folder under a workspace (`~/Work/<project>`).
- "Remember this for the next session", "don't lose context".
- Organize folder files by status (`To use` / `In use` / `Used` / `Unused`).
- Share working rules across project folders.

## Files
- `assets/WORKSPACE_STANDARD.md`: shared standard, copied once to workspace root; versioned (see "Changes").
- `assets/AGENTS.template.md`: per-project memory template.
- `init.sh`: creates root standard if missing + `AGENTS.md` in given project folders (or every subfolder with `--all`), skipping existing.

## Procedure
1. **Workspace standard:** missing `<workspace>/WORKSPACE_STANDARD.md` → copy `assets/WORKSPACE_STANDARD.md` there. Never edit project copies; one file at root.
2. **Project memory:** missing `AGENTS.md` → copy `assets/AGENTS.template.md` to `<project>/AGENTS.md`; fill goal, working directory, language, project conventions, file-status table (all known files; initial `To use` except `AGENTS.md`), progress log, open items; pointer = absolute path to root standard.
3. **During work:** update `AGENTS.md` after each meaningful step: status row, progress log line, open items; keep short.
4. **Upgrades:** edit only root `WORKSPACE_STANDARD.md`, bump `Version`, add line under "Changes"; projects inherit; touch project `AGENTS.md` only if change says "migration required".

## Run it
```sh
./init.sh ~/Work                 # standard at root + AGENTS.md in every subfolder
./init.sh ~/Work ~/Work/my-proj  # standard at ~/Work + AGENTS.md only for my-proj
```

## Rules
- One standard file per workspace root; projects only point to it.
- Track status in table; never move files into status folders.
- Never overwrite existing `AGENTS.md` or standard; fill in or ask.
- Keep `AGENTS.md` short; delete what's no longer useful.
