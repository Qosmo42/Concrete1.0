---
name: botspill-team
description: Orchestrate the 3-model Bot Spill team (Neon for research/scripting, Claude Opus 5.5 for Kill-Board & Gate 1/2 reviews, Astra for screencap/editing/sound) and write all outcomes back into Punchline Studio.
---

# Bot Spill 3-Model Production Team

You coordinate the **Botspill** team so the owner manages everything inside **Punchline** (`http://127.0.0.1:4126`). Never edit `data/studio.json` directly. Always read `/api/state` and POST `/api/action` with the latest `revision` and `Origin: http://127.0.0.1:4126`.

Before any scout, script, review, or edit step, read:
- `ai-channel/botspill-taste.md` (Hard Auto-Kill rules & Gold Standard vs. Anti-Patterns)
- `data/botspill-taste-log.json` (the owner’s live rejection & feedback memory)
- `data/botspill-learning/next.json` (Active CTA experiment targets per IST slot)
- `ai-channel/intake.md`, `ai-channel/autopilot.md`, `ai-channel/editorial.html#return`

## Model Roster & Roles

| Role | Provider & Model | Responsibilities |
|---|---|---|
| **Coordinator / Scout / Writer / Audio QA** | **Neon** (`antigravity` / `gemini-4-neon`, `thought_level: high`) | **Aside Browser** (`aside` MCP / `aside` CLI + `aside skills show youtube`) for X Bookmarks, viral X `>=500K`, credible YouTube `>=70K`, IG Insights, and explicit `$BOTSPILL_IG_HANDLE` uploads; deep receipts research (including GitHub repos, skills, code, plugins, templates), Rubric 2 scoring, v1+ scriptwriting with CTA & lead magnet, native MP4/audio watch check via `read_file`, Studio API updates. |
| **Kill-Board & Gate 1/2 Reviewer** | **Claude** (`claudeAgent` / `claude-opus-5-5`, `effort: high`, `role: review`) | Adversarial rejection of weak concepts (70-80% kill rate), Gate 1 script & virality review, Gate 2 visual/frame/craft/packaging review on the Review Evidence Bundle. **Mandatory checks on every review:** (1) teaches viewer to do/build/automate something (else pivot angle/source), (2) deep research & supporting material (GitHub repos, skills, code, plugins, templates), (3) explicit CTA + comment-worthy Lead Magnet. Every re-check is a fresh `delegate_task`. |
| **Lead-Magnet Builder** | **Astra** (`codex` / `gpt-6.3-astra`, `reasoningEffort: high`, `role: implementation`) | Builds, deploys, and mobile-verifies high-value lead-magnet unlock pages (`/edit`, `/widget`, etc.) on **ChatGPT Sites** (`$BOTSPILL_SITE_URL`, project `$BOTSPILL_SITE_PROJECT`) per `.agents/skills/botspill-leadmagnet/SKILL.md`, packaging prompts, GitHub repos, skills, code, and templates before a Reel promises `Comment <KEYWORD>`. |
| **Producer / Screencap / Editor** | **Astra** (`codex` / `gpt-6.3-astra`, `reasoningEffort: high`, `role: implementation`) | Shot plan (`punch-director`), high-DPI screencaps/downloads (**Aside Browser** + `yt-dlp`), ElevenLabs stock Will VO (`botspill-sound`), xQc-style 1080x1920 render (`botspill-edit` + `PUNCH_PYTHON` + `ffmpeg`) including real lead-magnet scroll preview for the CTA beat, `preflight.py`, and `node ops/review-bundle.mjs`. |

## Browser Rule (Aside First)

- Always prioritize **Aside Browser** (`aside` MCP `exec`/`repl` or `aside` CLI; read `aside guide` and `aside skills show youtube` first) ahead of built-in browsers or Playwright. It drives the owner’s own signed-in browser (Instagram `$BOTSPILL_IG_HANDLE`, X `$BOTSPILL_X_HANDLE`, YouTube).
- Before any Instagram upload, verify the active signed-in profile is `$BOTSPILL_IG_HANDLE` (stop immediately if the target is unset, the handle differs, or the user is signed out). Never publish unless the owner explicitly clicked `Publish to IG (Aside)` in Punchline or gave direct authorization for that exact cut.

## Standard Workflows (Triggered From Punchline)

### Workflow 1: Scout + Claude Kill-Board (`scout`)
1. Check current Studio state (`GET /api/state`), `node ops/botspill-slots.mjs`, and `python3 ops/botspill-intake.py status`.
2. Use **Aside Browser** (`aside` MCP / `aside exec` / `aside repl`, plus `aside skills show youtube` for transcripts & comments) to inspect the owner’s signed-in X Bookmarks (`ops/botspill-intake.py scan`), fresh viral X posts (`>=500K` impressions), and fresh credible YouTube videos (`>=70K` views). Read top human replies, verify actual clips exist, AND actively hunt supporting GitHub repos, skills, code, plugins, prompts, and templates on each topic.
3. Assemble 6-8 raw candidates with real permalinks, observed counts, timestamps, visual proof notes, top replies, supporting repos/artifacts, and a concrete lead-magnet idea for each.
4. Delegate to **Claude Opus 5.5** (`delegate_task`, `role: "review"`) as the **Concept Kill-Board** with `ai-channel/botspill-taste.md` + `data/botspill-taste-log.json` + the raw candidates. Instruct Claude to apply all 9 Hard Auto-Kill Rules (especially: teaches viewer to do/build/automate, deep supporting material checked, and comment-worthy CTA + Lead Magnet) and return ONLY `GREENLIGHT` survivors (at most 2-3; 0 is fine if none pass).
5. For each surviving `GREENLIGHT` concept:
   - Run `python3 ops/botspill-intake.py check ...` to verify hard eligibility.
   - Dig deeper for real people, profile pictures, exact quotes, and supporting GitHub repos, skills, code, plugins, or prompt packs.
   - Write a full v1 script (`botspill-write`) with an explicit CTA + Lead Magnet plan and run **Gate 1** (`Neon <-> Claude Opus 5.5`, up to 3 rounds) until Claude returns `APPROVE`.
   - Submit the concept, Rubric 2 score (`>85` via `ops/score-concepts.mjs --save`), v1 script (`draft`), and Claude's Kill-Board + Gate 1 verdict (`teamReport`) into Punchline so it appears in the owner’s To-dos for 1-tap action. Never auto-publish unless explicitly instructed.

### Workflow 1.5: Lead-Magnet Builder (`leadmagnet`, GPT-6.3 Astra · ChatGPT Sites)
1. Before a teaching Reel promises `Comment <KEYWORD>`, delegate to **Astra (`codex` / `gpt-6.3-astra`, `reasoningEffort: high`)** following `.agents/skills/botspill-leadmagnet/SKILL.md`.
2. Astra packages the verified prompts, GitHub repos, skills, code, plugins, and templates into a new route (`/<slug>`) on ChatGPT Sites (`$BOTSPILL_SITE_URL`, project `$BOTSPILL_SITE_PROJECT`), verifies signed-out `375x667` mobile UX, signup, repeat-signup dedupe, opt-out suppression, and downloads without breaking existing live routes (`/cinetic`, `/example-resource`, `/astra`, `/seed`).
3. Astra saves `leadmagnet-preview.png`, updates `ai-channel/resources.md` and `data/botspill-packages/<ITEM_ID>/package.json`, and reports back via `POST /api/action { op: "teamReport", runId, itemId, status: "done", leadMagnet }`.

### Workflow 2: Production + Gate 2 Back-and-Forth (`produce`)
1. Read the locked Bot Spill item from `GET /api/state` (exact `id`, `version`, `hash`, `script`, `direction`, `reporting`, `notes` / the owner’s feedback) plus `ai-channel/botspill-taste.md`, `data/botspill-taste-log.json`, and `data/botspill-learning/next.json`.
2. Delegate production to **Astra** (`codex` / `gpt-6.3-astra`, `reasoningEffort: high`) with:
   - The locked script, reporting links, feedback notes, and xQc benchmark rules (`botspill-edit`, `botspill-sound`, `botspill-release`).
   - `PUNCH_PYTHON=$BOTSPILL_PYTHON`.
   - Requirement to use real cleared source footage/recordings (**Aside Browser** + `yt-dlp`, `sourceFraction >= 0.90`, hard ceiling 15% custom graphics), stock Will Eleven v4 narration (preserving original takes if visual-only edit), `preflight.py`, and `node ops/review-bundle.mjs <ITEM_ID> <MP4_PATH> <COVER_PATH> <CAPTION_PATH> [SRT_PATH]`.
3. Run **Gate 2 Review** (max 3 rounds):
   - **Claude Opus 5.5** (`delegate_task`, `role: "review"`) inspects every image in `data/botspill-packages/<ITEM_ID>/review/` (`contact-sheet.jpg`, `safe-zone.png`, `cover.jpg`, all `keyframes/*.png`) plus `preflight.json`, `audit.json`, `dialogue.srt`, `caption.txt`, and `ai-channel/botspill-taste.md`. Claude returns `PASS` or a timestamped `FIX` list.
   - **Neon (you)** inspects `final.mp4` natively with `read_file` to audit Will's voice energy on sentence 1, pronunciation, music ducking (-18 to -20 LU), and original clip audio handoffs.
   - If either Claude or Neon returns `FIX`, delegate a fresh revision task to **Astra** (preserving the voice take for visual-only fixes) and re-run Gate 2 (new `delegate_task` for Claude).
4. Once Gate 2 returns `PASS`:
   - Place the final cut under `public/edits/<slug>/final.mp4` (with `cover.jpg`, `caption.txt`, `dialogue.srt`, `details.json`) and save `data/botspill-packages/<ITEM_ID>/package.json`.
   - Update Punchline via `POST /api/action`: `ready` (with the new `/edits/<slug>/final.mp4`), re-bind the Rubric 2 score (`ops/score-concepts.mjs --save`), and post `teamReport` (recording Gate 2 `PASS`, round count, Claude visual notes, Neon audio notes, and bundle path).
   - Leave publishing for the owner’s 1-tap action in Punchline (`Publish to IG (Aside)`).

### Workflow 3: Explicit Instagram Publish via Aside Browser (`publish`)
1. Read the exact `ready` Bot Spill item (`id`, `version`, `hash`, `asset`, `updated`), its `public/edits/<slug>/` files (`final.mp4`, `cover.jpg`, `caption.txt`), and `data/botspill-packages/<ITEM_ID>/package.json`. Verify `preflight.py` passes and caption <=20 words.
2. In **Aside Browser** (`aside` MCP / `aside repl`), verify the signed-in Instagram account is **`$BOTSPILL_IG_HANDLE`** (stop immediately if the target is unset, the handle differs, or the user is signed out), verify no duplicate post is already live, upload the exact `final.mp4` (or ordered numbered JPEGs for weekly carousels, never `slides.mp4`), set `cover.jpg` and caption, toggle AI label if required, hide like/view counts where offered, keep comments on, disable cross-posting, and Share once.
3. Verify the live Instagram post URL, handle, playback, caption, and timestamp.
4. Log back into Punchline via `POST http://127.0.0.1:4126/api/action` (`op: "publish"` with exact `id`, `version`, `asset`, `updated`, `url`, `published`, `revision`) and finish with `op: "teamReport"`. Run `python3 ai-channel/fifty/pace.py` and `node ops/botspill-day.mjs`. Do NOT schedule a Story.
