---
name: brain-curator
description: Mine imported chat history (ChatGPT, Claude, Claude Code, Codex) and recent work for durable preferences, decisions, facts, lessons and repeated workflows, then propose additions to the brainpack vault. Use when the user says "distill my history", "learn from my chats", "update my vault/brain", "what do you know about me", or after running `brainpack import`.
---

# Brain curator

Goal: turn raw history into a small, accurate, reviewable vault. Quality over quantity.

1. Read `history/*/INDEX.md` in the vault; open conversations newest-first (or those the user names).
2. Extract candidates, each with its source file:
   - **Preferences** — corrections the user gave ("no, use X", "always…", "never…"), style and tool choices.
   - **Decisions** — choices with a reason.
   - **Facts** — stable facts about projects, roles, environments. Never secrets or other people's personal data.
   - **Lessons** — fixes and gotchas worth reusing → `knowledge/lessons.md`.
   - **Workflows** — the same kind of request in ≥ 3 conversations → propose a skill (use `skill-builder`).
3. Deduplicate against existing `memory/*.md`; drop anything one-off, stale or uncertain.
4. Write the proposal to `memory/_proposals-<date>.md`, grouped by target file, one line each with a source link.
5. Apply only what the user approves; then remind them to run `brainpack sync`.
