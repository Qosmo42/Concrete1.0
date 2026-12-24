---
name: skill-builder
description: Create or improve a reusable skill in the user's brainpack vault (SKILL.md format that works across Claude Code, Codex, Copilot and others). Use when the user says "make this a skill", "save this workflow", "I keep doing X", or wants to improve how an existing skill triggers.
---

# Skill builder

1. Clarify the workflow from the conversation: trigger situations, inputs, steps, outputs, pitfalls.
2. Create `skills/<name>/SKILL.md` in the vault (`name`: lowercase-hyphenated, matches the folder):
   ```markdown
   ---
   name: <name>
   description: <what it does>. Use when <concrete triggers and phrasings users say>.
   ---
   # <Title>
   <numbered steps, decisions, checks, output format>
   ```
3. The description decides when the skill is used: make it specific, include trigger phrases, ≤ 1024 characters.
4. Put long references or scripts next to SKILL.md (`references/`, `scripts/`) and link them from the steps.
5. Run `brainpack doctor`, then `brainpack sync`.
