# Couples-Relationships site rebuild

Ground-up rebuild on branch `rebuild/site-v2`. One slice at a time; nothing
merges to main until Alex says so. The branch preview —
https://rebuild-site-v2.couples-relationships.pages.dev/ — **is the staging**. There
is no separate staging Pages project.

## Ground rules (every slice)

- Data is read-only in spirit. New code reads and writes the same JSON files,
  D1 tables and Durable Object state, with the same shapes. No migrations, no
  renames, no cleanup passes.
- API contract is frozen. Each `functions/api/*` endpoint keeps its path,
  methods, request shape and response shape. The old client must still work
  against the new function and vice versa.
- One theme, one hub layout. No dark mode, no theme presets (blue / midnight /
  lavender / sage / sunset), no alternate home layouts (doors / calm), no
  accent picker. Anything dark-mode or theme related is deleted as you touch
  it, not preserved.
- The question-room worker is **not** changed unless a fix is truly needed.
  Rebuild the client only; do not change its storage keys or state shape.
- Done, for every slice: (1) each page loads with no console errors, (2) every
  action that writes data was tested and the stored shape is unchanged, (3) old
  and new give the same result for the same input, (4) page weight does not
  grow versus the old one, (5) the slice's parity rows in `parity-sheet.md`
  are ticked.
- Built for easy expansion (Alex, 2026-12-09). Adding a feature later should
  be quick and clean: one clear pattern for a new page (see "How to add a
  feature" below), not a bolt-on. The foundation's job is to keep that pattern
  to one place each — one shell, one stylesheet, one dialog, one fetch cache,
  one last-known helper — so a new feature touches one file per layer and
  nothing else.

## How to add a feature (the one pattern)

Every new feature follows the same six steps. If a step needs a second place,
the foundation is missing something — fix the foundation instead of
duplicating the code.

1. **Route — one page.** Add `<name>.html` at the repo root, with
   `<script src="assets/js/site-shell-guard.js"></script>` in `<head>` like
   every other page. The guard redirects a top-level visit into the app shell
   (`/app-shell?page=<name>`), so never deep-link the page from outside the
   frame; test the tap route from the hub or games page instead.
2. **Script — one file.** Add `assets/js/<name>.js`, one file per feature.
   Load it from the page (`<script src="assets/js/<name>.js?v=1">`) or, for a
   shared helper, from the `avatar.js` injection list. If it uses `export`,
   load it with `type="module"`. Bump the `?v=N` query whenever the file
   changes (`/assets/*` is HTTP-cached for 7 days). Reuse the foundation
   helpers instead of re-implementing them: `window.siteDialog` for prompts,
   `window.ChloeLastKnown` for last-saved values, `window.requestCache`
   for fetches, `formatTime12h`/`formatDateTime12h` for dates.
3. **Data / API — same shapes.** If it stores anything, add
   `functions/api/<name>.js` and, if JSON-backed, `data/<name>.json`. New
   endpoints follow the frozen contract conventions (same path, methods,
   request and response shapes as the existing ones). Never rename or migrate
   an existing store. If the feature is live/shared between the two partners,
   it goes through the question-room Durable Object client-side; the worker
   itself is unchanged unless a fix is truly needed.
4. **Nav entry — one place.** Add a link on the hub (`index.html`) or the
   games page (`games.html`), as fits. One hub layout, no new layouts.
5. **Parity row — one row.** Add a page row and a script row to
   `parity-sheet.md`, with the check method (round-trip, fixture, or two
   devices) and the data/API it touches.
6. **Test — one test.** Add or extend a test in `tests/` (`node:test`, run
   with `npm test`). If the page's scripts join the SW precache, bump the
   cache name in `sw.js` and update the cache pins in the tests.

## Fixes landed on main after the rebuild branched (carry over before cutover)

Main keeps moving while the rebuild runs. Each fix below is already live
(or waiting on its own deploy) on main and must be re-applied to this
branch before Slice 14 merges, or it will be lost at cutover.

- 2026-12-14 (main commit `7e51a25`): Bathroom — no "added later" tag when
  a check-in is added within 10 minutes of when it happened. The worker
  (`question-room-worker/index.js`, `bathroomAddedLater()`) only stamps
  `addedLater` on events more than 10 minutes old, for both the Add later
  session form (`bathroom-history-session`) and single events
  (`bathroom-history`). Tests in `tests/bathroom-edit.test.mjs`. Copy the
  helper and the two call sites onto this branch's worker copy. Note: the
  live Worker is deployed manually, so this also still needs a wrangler
  deploy to go live on main.

## Slices

| # | Slice | Status |
|---|-------|--------|
| 0 | Contract freeze | in progress — parity sheet below; endpoint→store map open |
| 1 | Foundation core | **done 2026-12-09** — see progress log |
| 2 | Foundation components + single stylesheet | **done 2026-12-10** — see progress log |
| 3 | Entry and hub shell | **done 2026-12-10** — see progress log |
| 4 | Notes, letters and words | **scripts done 2026-12-10; 8 of 8 pages done** (journal, our-word, secrets, original-heart, open-when, rules, messages, love) — "done when" checks still outstanding |
| 5 | Lists and ideas | **scripts + pages done 2026-12-10** — "done when" checks still outstanding |
| 6 | Time, calendar and countdowns | **pages + scripts done 2026-12-11** — "done when" checks still outstanding |
| 7 | Mood, plant and care | **pages + scripts done 2026-12-12** — "done when" checks still outstanding |
| 8 | Photos and stickers | **pages + scripts done 2026-12-12** — "done when" checks still outstanding |
| 9 | Video and private areas | **pages + scripts done 2026-12-13** — "done when" checks still outstanding |
| 10 | Roll-ups and hub fill-in | **done 2026-12-14** — see progress log |
| 11 | Solo and turn-based games | **done 2026-12-14** — see progress log |
| 12 | Live and shared features, part 1 | **done 2026-12-14** — see progress log |
| 13 | Live and shared features, part 2 | **done 2026-12-14** — see progress log |
| 14 | Parity sweep and cutover | **done 2026-12-14** — see progress log (sweep done by both runs; live behaviour rows stay open) |

### Slice 0 — Contract freeze (a short slice, no UI)

- Covers: safety net before anything is rebuilt. Record fixtures: for every
  endpoint in `functions/api`, save a sample request/response pair per method
  (as tests). Map each endpoint to its store (JSON, D1 or DO) — see Open
  questions. The parity sheet lives in this file, below. Backups: `data/*.json`
  are in git and DO/D1 state is untouched by the rebuild (no worker changes,
  no migrations), so the rollback is the old deploy. No separate staging
  project: the branch preview is the staging.
- Depends on: everything, read-only.
- Done when: every endpoint has a fixture, the endpoint→store map is
  complete, and every parity row exists in `parity-sheet.md`. (The sheet
  itself landed on the branch 2026-12-09: `parity-sheet.md`, 51 pages and 56
  scripts, guesses marked, foundation scripts flagged. The endpoint→store
  map landed the same night: `endpoint-store-map.md` — all 15 data files map
  to an endpoint; 9 endpoints have no matching data file and are marked
  "verify in code". The backup checklist landed the same night too:
  `backup-restore-checklist.md` — JSON files, D1, the Durable Object worker
  and B2, with a "backup done" checklist to tick before any slice starts and
  to repeat before cutover.)
- Adaptations to the checklist: "staging project" means the branch preview
  (there is no separate staging project); "Slice 12" in the checklist is
  Slice 14 here. The checklist's JSON section asks where the live data is
  written — settled (see the addendum in `endpoint-store-map.md`): writes
  commit to the repo branch via the GitHub API, so the live source of truth
  is the repo at that branch and the checklist's git-tag + bundle step
  covers it.
- **Decision point, not yet taken:** the checklist's DO backup needs a
  temporary read-only dump route in the worker, and wrangler has no export
  for Durable Object storage. That route is a worker change, and the ground
  rules allow worker changes only when a fix is truly needed — backing up
  live game state before the live slices (Slice 13) is the case where it is
  truly needed. When that time comes: secret-gated, read-only, deployed to
  a separate copy of the worker if possible, removed or disabled right after
  the backup, and never a restore against production. Do not implement it in
  Slice 1.

### Slice 1 — Foundation core (this run)

- Covers: the app shell, shared styles, shared components and routing, rebuilt
  from scratch with the same look and feel and the same public contract (same
  element IDs, globals, postMessage protocol and behaviour): `app-shell.html`,
  `assets/js/site-frame.js`, `site-shell.js`, `site-shell-guard.js`,
  `site-theme.js` (display preferences only — no presets, no dark mode),
  `dialog.js`, `last-known.js`, `request-cache.js`, `format-time.js`, `sw.js`
  (cache `charlotte-v38`), and `assets/css/theme.css`, `site-theme.css`,
  `site-polish.css`, `site-bundle.css` (regenerated from the three sources +
  `motion.css`). Hub, pages and games are NOT rebuilt here; they keep working
  exactly as now, on the same data stores and APIs.
- Done when: the full test suite passes (including `tests/foundation.test.mjs`),
  the branch preview serves the new shell files, and hub/pages/games still
  work unchanged on the branch.
- **Done 2026-12-09 ~22:25 AWST.** Full suite 638 pass, 0 fail. Preview
  verified by curl: root 200, `site-shell.js?v=14` serves the new code
  (`scheduleBouncyBallsPreload`), `sw.js` serves cache `charlotte-v38`,
  `site-theme.css` has no `couple-theme`, `site-theme.js?v=3` carries the
  display prefs. Outstanding (not checkable from this subagent — needs the
  parent's browser): visual check that the hub still looks right and the
  phone-width layout, plus click-through from the hub into a page.

### Slice 2 — Foundation components + single stylesheet

- Covers: the shared components not rebuilt in Slice 1 — `avatar.js`,
  `back-to-top.js`, `motion.js`, `install-prompt.js`, `presence.js`,
  `together.js`, `surprises.js`, `reactions.js`, `stickers-overlay.js`,
  `special-dates.js`, `site-reminders.js`, `playful.js`, `emoji-rain.js`,
  `ui-bouncy-balls.js`. Move every page onto the single shared stylesheet
  (`site-bundle.css`). Remove the theme / home-layout / accent picker UI from
  `profile.html`; remove the doors-layout read (`layoutFromPrefs`) in
  `index.html`; worker preference defaults (`theme`/`accent`/`homeLayout`)
  only if a fix is truly needed.
- Done when: no page loads more than one shared stylesheet; no
  `data-couple-theme` or `homeLayout` references remain in pages or foundation
  scripts; the suite passes.
- **Done 2026-12-10.** Full suite 647 pass, 0 fail (baseline 638 + 9 new
  in `tests/foundation-components.test.mjs`). Preview verified by curl (see
  progress log). What changed, file by file:
  - Reaction line removed: `reactions.js` deleted; `presence.js` rewritten
    as shared Spotify music only (no presence pill, no status notices).
    Also fixed a latent bug the rewrite found: the old `showJoinPrompt`
    called `remotePlayback`, which was never defined, so a partner pressing
    play threw instead of joining playback.
  - Single stylesheet: all 47 root pages load `site-bundle.css?v=3` only.
    `app-shell.html` keeps its page-scoped `install-prompt.css` and
    `gallery.html` its page-scoped `gallery-media.css` alongside the bundle.
    Five pages load no shared sheet by design (redirects `more-games` /
    `videos`, self-styled `original-heart` / `story`, the Google verification
    file). Prototypes keep their single `theme.css` link — they are design
    previews, not site pages. `avatar.js` no longer injects the separate
    polish/theme sheets or `reactions.js`.
  - Settings + hub: `profile.html` lost the theme/accent picker, the
    home-layout picker and the reaction/presence checkboxes; saved
    preferences keep only display + reminder keys. `index.html` lost the
    `layoutFromPrefs` doors-layout read. The doors hero/main markup is still
    in `index.html`, hidden — Slice 3 removes it when it rebuilds the hub.
  - CSS: `site-theme.css` / `site-polish.css` / `motion.css` lost the
    reaction/presence rules; bundle regenerated; cache `charlotte-v39`.
  - `playful.js` + `playful.css` dropped: no page loaded them (only the SW
    precache did), so the ✨ FAB panel never ran anywhere.
  - `stickers-overlay.js` now loads `dialog.js` by absolute path (the
    relative URL broke on subdirectory pages); bumped to v4.
  - Verified, not rewritten (already clean, no theme/dark/home-layout refs,
    contracts pinned by the new tests): `back-to-top.js`, `motion.js`,
    `install-prompt.js`, `together.js`, `special-dates.js`,
    `site-reminders.js`, `emoji-rain.js`, `surprises.js`,
    `ui-bouncy-balls.js`. A from-scratch rewrite of those would be churn
    with no behaviour change; the rebuild's job for them was the check.
  - Decisions recorded: the shared Spotify music in `presence.js` stays —
    it is a music feature, not a presence line. The games page keeps its
    in-flow `livePresence` text ("Chloe is here") — it serves the
    two-player games' waiting state, not the removed global floating pill;
    Slice 11/13 re-examine it if needed. The worker's preference defaults
    (`theme` / `accent` / `homeLayout` / `showReactions` / `showPresence`)
    were not touched — no fix needed them.
  - Versions: avatar v5, site-theme v4, site-shell v15, presence v3,
    stickers-overlay v4, bundle v3, cache v39.
  Browser check 2026-12-10 ~00:25 AWST (preview, no login attempted):
  hub renders fully styled (hero, together-timer 44 days ticking, emoji of
  the day, on-this-day, plant, all grouped links); login page renders clean
  at desktop width; all named assets 200; no visible errors (no console
  transcript available in that browser, so console errors are not fully
  verified). Reaction button and presence pill confirmed absent; ♫ music
  control present. Two notes: (1) the hub rendered without a fresh login —
  the browser profile already carried a saved session ("LU" avatar), so
  that is the profile's stored login, not a slice defect. (2) Known blemish
  found, pre-existing, not caused by this slice: the "● Fidget balls: OFF"
  pill is partly overlapped by the circular ♫ music button at the
  bottom-right, so "OFF" is cut off. Cause: the shell document's music
  button (presence.js, right:16px bottom:16px) overlays the framed page's
  balls stub toggle (site-shell.js, right:18px bottom:18px) across the
  frame boundary; both positions predate the rebuild. Fix belongs with the
  shell/hub work (Slice 3), not silently in this slice.
  Still outstanding: phone-width check (~390px) — the check browser has a
  fixed 1920px viewport, so the login page at phone width and the hub at
  phone width remain unverified; needs Alex's phone or a narrow-viewport
  check. Settings page visual and hub click-through also still untested
  in a browser.

### Slice 3 — Entry and hub shell

- Covers: login, profile, index (hub), about, privacy, terms, offline.
  Scripts: `hub-pins`, `last-known`, `together`, `site-reminders` (the shell
  only). The hub is built with empty widget slots (next-up, on-this-day, photo
  of the day, pins); later slices fill them in.
- Depends on: data `profiles`; API `auth`, `profile`, `shared-accounts`.
- Done when: both partners can log in, stay logged in, and log out. Profile
  edits persist to profiles unchanged. The hub renders the single layout with
  working navigation to every page. Not-yet-built pages link to the old
  versions. Offline page and install flow work.
- **Done 2026-12-10.** Claude's rewrites applied (see
  `~/workspace/goals/charlotte-site-fixes/hidden_files/claude-slice-3-rewrites/`).
  Full suite **663 pass, 0 fail** (baseline 647 + 16 new in
  `tests/slice-3.test.mjs`). Preview verified by curl (see progress log).
  What changed, file by file:
  - Pages rebuilt: `index.html` (one calm layout; doors hero/main and the
    eu.org banner gone; inline `<style>`/`<script>` removed; skeleton bars
    class-based), `login.html` + new `login.js` (form submit, `safeNext`
    rejects absolute, protocol-relative, backslash and control-character
    redirects), `profile.html` + new `settings.js` (preferences,
    notifications, avatar, shared accounts with `syncAccountsFromDom`,
    YouTube client ID, logout; sign-in redirect now in settings.js),
    `about.html` / `privacy.html` / `terms.html` (wording identical, one
    shared `.page-legal` block, one theme colour `#0d2c44`), `offline.html`
    (retry is a plain link, no JavaScript).
  - Scripts rebuilt: `hub-pins.js` (duplicate pin-key guard — a second row
    sharing a key is skipped; helpers otherwise unchanged),
    `last-known.js` (reformat only — logic identical to the old file),
    `together.js` (cells built once, only text updated, no innerHTML, no
    count-up), `site-reminders.js` (banner styles moved to the bundle, 900px
    breakpoint, failed preferences request ignored, notification in
    try/catch). New `hub-shell.js` (quiet-days banner from `/api/apart`,
    prefetch dedupe, hero pause on tab hide).
  - CSS: both appendices live in `site-polish.css` (the bundle's documented
    build is the four-source concatenation; the bundle was regenerated with
    that recipe, verified byte-identical before and after). Two gaps Claude
    left were filled: `.back-link` (absolute, top 16px, left 16px, z-index 2,
    as the old `.top-bar` did) and `.file-label` (button-like, centred);
    the unused `.top-bar` rule was dropped. The pre-existing
    `html body #special-date-reminder` overrides in site-polish.css still
    win on `bottom`/border/background (higher specificity), so below 520px
    the banner sits at 68px as before, 72px at 521–900px.
  - Bundle propagation: `site-reminders.js` no longer injects its own
    `<style>`, so its banner styles live only in bundle v5 — all 47 pages
    that load the bundle were bumped to `?v=5` (Slice 2 precedent), not just
    the slice pages, since `avatar.js` injects site-reminders on every page
    that loads it.
  - Fidget-ball fix: the balls toggle moved from `right:18px` to
    `right:78px` (bottom stays 18px) so it clears the music button.
  - Versions: bundle v5, hub-shell/login/settings v1, together v2,
    last-known v3, hub-pins v4, site-reminders v1 (first versioned),
    avatar v6, site-shell v16, cache v40. `games.html` also moved to
    last-known v3. Prototypes bumped to avatar v6 (the suite's
    version-agreement test scans them).
  - Parity rows ticked (verification method noted on each row): about,
    privacy, terms (visible text identical), together (stubbed-DOM run
    against the real start instant), last-known (logic-identical code),
    hub-pins (helpers unchanged, unit tests pass). New script rows added
    for hub-shell, login, settings. Not ticked — need a browser or live
    round-trip: index, login, profile, offline, site-reminders.
  - Corrections to Claude's notes found while applying: `hub-pins.js` and
    `last-known.js` are reformats (last-known logic-identical); the
    duplicate-key guard really is new. The offline page keeps its
    pre-existing `stickers-overlay.js` script tag (it was in the old page
    too, not added by this slice).
  Browser check 2026-12-10 (preview, by curl): root 200, new hub serves
  hub-shell ?v=1 / together ?v=2 / last-known ?v=3 / hub-pins ?v=4 /
  avatar ?v=6 / bundle ?v=5, no doors/eu.org markup, quiet banner present
  and hidden; bundle ?v=5 carries `.page-hub`, `.back-link`, `.file-label`;
  `sw.js` serves `charlotte-v40`; `login.js?v=1` and `settings.js?v=1`
  return 200; all slice pages 200 on bundle ?v=5; site-shell ?v=16 serves
  `right: '78px'`.
  Still outstanding: phone-width check (~390px) — hub at phone width,
  login flow (both partners, wrong password, session persist, `?next=`
  redirect), settings page visual + a profile edit round-trip, hub
  click-through, quiet-days banner with a live entry, pins persist across
  reload. Needs a browser check or Alex's phone.

### Slice 4 — Notes, letters and words

- Covers: journal, messages, open-when, our-word, secrets, rules, love,
  original-heart. Scripts: `open-when-letters`, `our-word`, `secrets`, `rules`.
- Depends on: data `journal`, `notes`, `open-when`, `rules`, `heart`; API
  `journal`, `notes`, `open-when`, `rules`, `heart`, `kiss-permission`.
  (`messages` is assumed to use notes, and `secrets` notes or D1 — verify in
  Slice 0.)
- Done when: existing entries, letters and rules display identically. New
  entries save and show up in the old build too (round-trip check). Open-when
  letters keep their lock and unlock behaviour. The kiss-permission flow works
  both ways.
- **Scripts done 2026-12-10.** The four Slice 4 scripts were reworked by
  ChatGPT (see
  `~/workspace/goals/charlotte-site-fixes/hidden_files/chatgpt-slice-4-rewrites/`)
  and applied; full suite **674 pass, 0 fail** (baseline 663 + 11 new in
  `tests/slice-4.test.mjs`). The slice's "Done when" criteria
  (round-trip checks, kiss-permission both ways) are still outstanding, so
  the slice as a whole is not done.
- **Pages done 2026-12-10 (4 of 8).** Claude reworked journal, our-word,
  secrets and original-heart (see
  `~/workspace/goals/charlotte-site-fixes/hidden_files/claude-slice-4-pages-rewrites/`),
  applied; full suite **679 pass, 0 fail** (674 + 5 new page-wiring tests
  in `tests/slice-4.test.mjs`). Visible text verified identical on all
  four pages; element IDs identical. What changed, file by file:
  - `journal.html`: CSS expanded with comments; title input's inline
    flex style became a `.title` class; empty state uses the `hidden`
    attribute (plus a `[hidden]` rule) instead of inline display styles;
    inline script gains a `postJson` helper and event delegation for the
    delete buttons. Same API calls, same messages.
  - `our-word.html`: head tags put in the same order as the other pages;
    swatch colours moved from inline styles to `.swatch-correct` /
    `.swatch-present` / `.swatch-absent` classes; `avatar.js` now tagged
    `?v=6` to match the version used elsewhere. No test pinned the
    untagged load.
  - `secrets.html`: CSS expanded with comments; hotspot positions moved
    from inline styles to `.at-w1`–`.at-w3` / `.at-g1`–`.at-g5` classes
    (glimmers keep inline `display:none` until the script reveals them).
  - `original-heart.html`: inline photo `onerror` replaced by an error
    listener plus a `photo.complete && naturalWidth === 0` check for an
    image that loads but has no size; the dead `index % 4` ternary
    simplified to `"Love you"`; the fallback's inline padding
    (45px 12px) was restored as a `#photoFallback` CSS rule while
    applying. Standalone keepsake page — no shell guard or bundle CSS,
    by design.
  Still outstanding: round-trip checks (new entries visible in the old
  build); kiss-permission flow both ways; browser checks of the reworked
  scripts on the pages.
- **Pages done 2026-12-10 (8 of 8).** Claude reworked the remaining four
  pages in a fresh chat (same hidden_files folder), applied; full suite
  **684 pass, 0 fail** (679 + 5 new page-wiring tests in
  `tests/slice-4.test.mjs`). Visible text verified identical on all four
  pages; element IDs identical; API payloads intact. What changed, file
  by file:
  - `open-when.html`: `var`/function expressions became `const`/`let`/
    arrow functions; the never-read `editing` flag is gone; a `$()` helper
    and a `renderAll()` helper replace the repeated lookups and the
    grid-plus-count render pairs. Same `/api/open-when` calls and edit
    payload.
  - `rules.html`: CSS grouped by area with the short rules on one line;
    stray blank lines gone. All markup unchanged.
  - `messages.html`: the two `<style>` blocks merged into one and the
    shared input styling combined; a `postNotes()` helper replaces the
    five repeated `fetch('/api/notes')` calls, same payloads; the note
    heading markup is built once for both the view and edit states.
  - `love.html`: CSS grouped by area; quote style in the script made
    consistent; element lookups gathered at the top. Behaviour untouched;
    still loads untagged `together.js`.
  Still outstanding (slice not fully done): round-trip checks, open-when
  lock/unlock behaviour, kiss-permission flow both ways, browser checks
  of the reworked pages.
  What changed, file by file:
  - `open-when-letters.js` (?v=1, was an unversioned import): reformat only.
    Letter texts verified byte-identical to the originals and to
    `data/open-when.json` (pinned by a new test). Exports/helpers unchanged.
  - `secrets.js` (?v=2): reformat; `journey.js` import unchanged; small
    cleanups (`JOURNEY_STOPS.entries()` instead of `indexOf`, `persist()`
    saves directly). Pure helpers verified identical to the originals.
  - `rules.js` (?v=2): reformat; API contract unchanged. One transcription
    slip caught in verification: the `loadRules` error text was restored to
    'Failed to load'.
  - `our-word.js` (?v=4): full spliced file, 1068 lines — the original
    ANSWERS (200 words) and VALID_WORDS (1995 words) kept verbatim, with
    ChatGPT's reworked logic below them (ChatGPT declined to reproduce the
    whole file in one block, so it returned the logic only and the lists
    were spliced back on). Pure functions verified identical; live
    question-room protocol unchanged (`our-word-guess`, `playful-award`,
    LIVE_SESSION `2000-01-04`).
  - Versions: open-when-letters v1, secrets v2, rules v2, our-word v4.
    Service-worker cache `charlotte-v41` → `charlotte-v42` (needed because
    `secrets.js` is precached unversioned, so the cache name must move for
    the new file to reach devices).
  Preview verified by curl: root 200; all four scripts 200 serving the new
  code (one new-code marker each); `sw.js` serves cache `charlotte-v42`;
  all four pages 200 via their clean URLs with the new version tags
  (the `.html` URLs 308-redirect to the clean URLs).

### Slice 5 — Lists and ideas

- Covers: wishlist, bucket-list, date-spinner, tiktok, love-store. Scripts:
  `wishlist`, `bucket-list`, `date-spinner`.
- Depends on: data `wishlist`, `tiktok-plans`; API `wishlist`, `bucket-list`,
  `tiktok`.
- Done when: add, edit, tick off and delete all work for wishlist and bucket
  list. The spinner draws from the same option sources. TikTok plans read and
  write the same shape. Love store behaves as before — check what backs it,
  since it is not in the endpoint list.
- **Scripts done 2026-12-10; pages done 2026-12-10.** Claude's rewrites applied (see
  `~/workspace/goals/charlotte-site-fixes/hidden_files/claude-slice-5-rewrites/`);
  full suite **710 pass, 0 fail** (baseline 684 + 26 new in
  `tests/slice-5.test.mjs`). What changed, file by file:
  - `wishlist.js` (?v=3): reformat; a `byId` helper replaces the repeated
    `document.getElementById` lookups. Pure helpers (`parsePrice`,
    `formatPrice`, `boughtCount`) verified identical to the originals.
  - `bucket-list.js` (?v=3): reformat; an `itemRow` helper replaces the
    inline row template inside `render()`. `sortBucketItems` verified
    identical to the original, including non-mutation.
  - `date-spinner.js` (?v=1 — was an untagged load, now tagged): reformat;
    an `allIdeas` helper replaces the inline `DEFAULT_IDEAS.concat(...)`.
    Constants (`CATEGORIES`, `DEFAULT_IDEAS`, `MAX_IDEAS`, `CUSTOM_KEY`,
    `PLAN_KEY`) and all pure helpers verified identical to the originals.
  - No service-worker cache bump: none of the three scripts is precached,
    so the cache stays `charlotte-v42`.
  - **Bumped tags to keep:** wishlist `?v=3`, bucket-list `?v=3`,
    date-spinner `?v=1`. The Slice 5 pages batch was with Claude separately;
    the page apply kept these bumped tags (Claude's rewrites carried the old
    `?v=2` / untagged loads and were corrected on apply).
  - **Pages done 2026-12-10.** Claude's rewrites of all five pages applied
    (see `~/workspace/goals/charlotte-site-fixes/hidden_files/claude-slice-5-pages-rewrites/`);
    full suite **718 pass, 0 fail** (710 + 8 new page-wiring tests in
    `tests/slice-5.test.mjs`). What changed, page by page:
    - `wishlist.html`: reformat; `wishlist.js?v=3` (module load kept). All
      ten IDs the script needs present; bought section still starts hidden.
    - `bucket-list.html`: reformat; `bucket-list.js?v=3` (module load kept).
      All six IDs present.
    - `date-spinner.html`: reformat; `date-spinner.js?v=1` (module load
      kept). All fifteen IDs present; tonight-plan banner, spin-again button
      and result still start hidden.
    - `tiktok.html`: reformat; inline script only tidied (`patchTimers`
      moved to the top of the script — same behaviour). `/api/tiktok`
      save/delete/patch calls, calendar-sync messages and `formatTime12h`
      intact; all nine IDs present.
    - `love-store.html`: reformat; inline script expanded from minified
      form plus section comments. All ten store items and costs unchanged;
      kiss-permission banner wording, GET/POST, Couples-Relationshipsonly controls and
      the `charlotte-kiss-welcome-seen-` localStorage key intact; love-buy /
      love-complete / calendar calls intact; all seventeen IDs present.
    - No service-worker cache bump: no page or Slice 5 script is precached,
      so the cache stays `charlotte-v42`.
  Still outstanding: the "done when" behaviour checks (wishlist and
  bucket-list add/edit/tick/delete round-trip, spinner draws from the same
  sources, TikTok plans read/write the same shape, love store behaves as
  before). These may be blocked by the preview's missing GitHub
  configuration, same as Slice 4's round-trip and kiss-permission checks —
  record the outcome plainly rather than claiming them done.

### Slice 6 — Time, calendar and countdowns

- Covers: calendar, timeline, milestones, advent, apart, our-life. Scripts:
  `calendar-hub`, `milestones`, `advent`, `special-dates`, `surprises`,
  `site-reminders` (full behaviour).
- Depends on: data `calendar-events`, `timeline`, `apart`; API `calendar`,
  `calendar-sync`, `calendar-feed.ics`, `timeline`, `apart`.
- Done when: calendar events match the old build, including recurring and
  special dates. The `.ics` feed output is byte-identical apart from
  timestamps, so existing phone subscriptions keep working. Calendar sync
  still connects and runs. Advent days unlock on the correct dates. The apart
  counters are correct. Reminders fire as before.
- **Pages done 2026-12-11.** Reworked in the worktree (no Claude round-trip
  for the pages — the two big pages' code could not be fetched as source text
  from the branch, so they were reworked by hand and verified against the
  branch originals). Full suite **725 pass, 0 fail** (baseline 718 + 7 new
  page-wiring tests in `tests/slice-6.test.mjs`). What changed, page by page:
  - `calendar.html`: CSS grouped under section comments; the five static
    inline styles became classes (`.top-bar-right`, `.tools-below`,
    `.modal-title`, `.feed-status`, `.tool-actions-spaced`); the delete
    button keeps its inline `display:none` because the script toggles it.
    Inline script untouched (already expanded). Verified: visible text, IDs,
    script loads, fetch URLs, storage keys and API paths identical; inline
    script tokens + string literals identical.
  - `timeline.html`: the two trailing `<style>` blocks merged into the main
    block in the same order (content-visibility override order pinned by a
    test); stray blank lines removed from the submit handler. Inline scripts
    otherwise untouched. Verified as for calendar.
  - `milestones.html`: CSS expanded with section comments; head tags put in
    the same order as the other pages. Inline script untouched.
  - `advent.html`: CSS grouped with section comments; avatar.js and
    dialog.js loads tagged `?v=6` / `?v=2` like every other page (they were
    the only untagged shared loads left).
  - `apart.html`: minified inline script expanded (tokens + string literals
    verified identical); CSS grouped with section comments. Quiet-active
    theme, `/api/apart` and `/api/profile` calls untouched.
  - `our-life.html`: the three `<style>` blocks merged into one in the same
    cascade order (card `:before` override order pinned by a test); minified
    inline script expanded (tokens + string literals verified identical).
  - **Scripts done 2026-12-11.** `calendar-hub`, `milestones`, `advent`,
    `site-reminders` reworked by Claude in a fresh chat (reformat/tidy;
    site-reminders pure helpers extracted and exposed as
    `window.SiteReminders`); `surprises` reworked by ChatGPT after Claude
    ran out of free messages (shared `enableDrag()` for spinner + stress
    ball, fetch helpers). `special-dates` confirmed byte-identical, no
    change, stays untagged. All five rewrites verified against the
    originals before applying (pure helpers/constants identical;
    surprises POOLS/RARE/COLORS/SHAPES and all 233 code string literals
    identical; one transcription fix: restored the `const sp` lookup in
    the surprises WebSocket handler). Full suite **731 pass, 0 fail**
    (725 + 5 site-reminders helper tests + 1 surprises wiring test).
    Tags: calendar-hub ?v=3→?v=4, milestones ?v=1→?v=2, advent
    ?v=1→?v=2, site-reminders ?v=1→?v=2, surprises ?v=3→?v=4;
    avatar.js ?v=6→?v=7 (site-reminders in its injection list) then
    ?v=7→?v=8 (surprises in its injection list). Service-worker cache
    `charlotte-v42` → `charlotte-v43`. Commits: `0404615` (four Claude
    rewrites + tags + SW v43), `a001869` (tests), `6dce3a3` (surprises +
    avatar ?v=8 cascade). Two apply fixes worth noting: a stale
    avatar ?v=6 pin in the games-page visuals test, and the Slice 6
    test file's our-life test header, displaced by the site-reminders
    test insert (the file did not parse until it was restored).
    Preview verified after the deploy went live: root + all six Slice 6
    pages 200, all five scripts at their new tags 200 with new-code
    markers, `sw.js` serving `charlotte-v43`.
  Still outstanding: the "done when" behaviour checks (calendar round-trip
  incl. recurring, `.ics` byte-identical apart from timestamps, calendar
  sync, advent door dates, apart counters, reminders firing) — likely
  blocked by the preview's missing GitHub configuration, same as Slices 4
  and 5; record the outcome plainly rather than claiming them done.

### Slice 7 — Mood, plant and care

- Covers: mood, plant, bathroom, widgets. Scripts: `plant`, `bathroom`,
  `reactions`.
- Depends on: data `custom-moods`, `plant`; API `custom-moods`, `plant`,
  `trackers`.
- Done when: custom moods list and save, and mood history shows. The plant
  keeps its growth and watering state, and the same actions give the same
  result. Bathroom and tracker entries persist. Widgets show the same data as
  the old ones.
- **Pages + scripts done 2026-12-12.** Reworked in the worktree (three
  parallel passes, each verified against the branch originals). Full suite
  **737 pass, 0 fail** (731 + 6 new wiring tests in `tests/slice-7.test.mjs`).
  Also merged origin/main first (8 data-only commits: plant watering,
  calendar events, would-you-rather pick) so the branch data stays current.
  What changed, file by file:
  - `mood.html` (204 → 1052 lines): minified CSS expanded into grouped
    rules with section comments; cramped markup expanded; the three static
    inline styles became classes (`.hero-eyebrow`, `.mood-entries`,
    `.save-row`); inline scripts expanded formatting-only. Verified: IDs,
    visible text, 228 string literals, 219 CSS declarations and script
    loads identical; inline scripts compile. The duplicate
    `normalizeEntries` definition (second overrides first) was kept and
    flagged with a NOTE comment, not "fixed".
  - `bathroom.html` (33 → 453 lines): two style blocks merged into one in
    the same order, all 226 declarations expanded in cascade order (the
    `.person p` min-height override stays last, pinned by a test); body
    markup expanded. Verified identical: IDs, visible text, declarations
    in order, data-*/name attributes, script loads.
  - `plant.html`: head order normalised, CSS section comments only — no
    declaration or markup change. `plant.js` left byte-identical (already
    clean, exported helpers, tests pass), so its tag stays `?v=2`.
  - `widgets.html` (197 → 335 lines): CSS/markup expanded, inline scripts
    tidied formatting-only; install command byte-identical. It is in the
    SW precache, so the cache bumped `charlotte-v43` → `charlotte-v44`
    (9 test pins updated).
  - `bathroom.js` (356 → 488 lines): section comments, long lines broken,
    formatting only — token stream identical to the original. Tag
    `?v=2` → `?v=3`. One stale minified-CSS pin in
    `tests/ubersicht-widgets.test.mjs` updated to the expanded form.
  - `reactions.js` was already deleted in Slice 2 (reaction line removal);
    nothing to do here. The Übersicht/Scriptable/KWGT widget scripts were
    verified by their existing tests and left untouched — they POST to the
    live site, so no behaviour change was risked.
  Still outstanding: the "done when" behaviour checks (custom mood save +
  history, plant watering round-trip, bathroom entries persisting, widgets
  showing the same data) — likely blocked by the preview's missing GitHub
  configuration, same as Slices 4–6; record the outcome plainly rather than
  claiming them done.

### Slice 8 — Photos and stickers

- Covers: gallery, stickers. Scripts: `gallery`, `gallery-load`,
  `google-photos`, `google-photos-token`, `photo-of-the-day`, `photo-stickers`,
  `stickers-overlay`, `roster-scan`, `roster-scan-ui`. Also fills the hub's
  photo-of-the-day slot.
- Depends on: data — none from the JSON files (assumed D1 or storage-backed,
  to confirm); API `gallery`, `gallery-auth`, `upload`, `google-auth`,
  `sticker-photo`.
- Done when: existing photos load fast (lazy loading and sensible sizes, since
  this page is the heaviest). Upload works end to end. Google Photos connect
  and token refresh work. Sticker placement on photos saves and shows in the
  overlay. The roster scan flow completes.
- **Pages + scripts done 2026-12-12.** Reworked in the worktree (two pages by
  hand, eight scripts in four parallel passes, each verified against the
  branch originals). Full suite **743 pass, 0 fail** (737 + 6 new wiring tests
  in `tests/slice-8.test.mjs`). Also merged origin/main first (4 data-only
  commits: plant watering, quiet days, would-you-rather pick) so the branch
  data stays current. What changed, file by file:
  - `gallery.html` (254 → 1184 lines): the three minified `<style>` blocks
    expanded into grouped rules with section comments; cramped hero,
    toolbar, upload-card, photo-drop and video-form markup expanded;
    trailing script tags re-indented. Verified: visible text, IDs, CSS
    declarations in order, script loads and inline-script tokens identical.
    The hero-decoration override order (`.gallery-hero:after` cleared in
    the third block after being set in the second) is pinned by a test.
  - `stickers.html` (377 → 594 lines): minified CSS expanded with section
    comments; head and hero markup expanded; the one static inline style
    became the `.import-note` class (same declarations). Inline script
    untouched (already readable). Verified identical apart from that one
    intentional change.
  - `gallery.js` (783 → 1264 lines): dense one-liner blocks broken apart,
    section headers added. One mechanical dedupe: a shared `postGoogleAuth()`
    for the three identical `/api/google-auth` POSTs. Verified: 407 string
    literals identical apart from the deduped boilerplate; IDs, fetch URLs,
    actions and imports identical. Tag `?v=10` → `?v=11`. Its header comment
    had to avoid the words "dark mode" — the no-dark-mode test scans every
    line.
  - `photo-stickers.js` (357 → 423 lines) and `gallery-load.js` (128 → 164):
    section banners, long lines broken, one `closeBitmap()` dedupe in
    photo-stickers. Pure helpers behaviour-tested side by side (downscale,
    sticker naming, fallback decision, visible-first split, URL resolving).
    Tags `?v=3` → `?v=4` and `?v=5` → `?v=6`.
  - `google-photos.js` (96 → 110), `google-photos-token.js` (74 → 82) and
    `photo-of-the-day.js` (145 → 167): light tidies, section comments only.
    Token helpers behaviour-tested (25 cases incl. the 60 s skew boundary);
    photo-of-the-day picks behaviour-tested (19 cases: same date picks the
    same photo, empty/no-viewable lists fall back to null). Tags:
    google-photos `?v=1` → `?v=2` (story.html, timeline.html),
    photo-of-the-day `?v=2` → `?v=3` (index.html). google-photos-token.js
    is now tagged `?v=1` in gallery.js (it was an untagged import).
  - `roster-scan.js` (231 → 265) and `roster-scan-ui.js` (157 → 187): section
    banners, one `matchTime()` dedupe, long lines broken. Pure helpers
    behaviour-tested side by side on 77 cases (midnight/noon, OCR
    misreads, bad dates, CRLF). Tags: roster-scan `?v=2` → `?v=3`,
    roster-scan-ui `?v=1` → `?v=2` (calendar.html). Parser stays fully
    local — no upload, save or network call added.
  - `stickers-overlay.js` left byte-identical (already reworked in Slice 2,
    no theme/dark/reaction refs); tag stays `?v=4`. The hub's
    photo-of-the-day slot was already filled in Slice 3 (photoDayCard +
    `photo-of-the-day.js` in index.html); this slice reworked the script.
  - Service-worker cache `charlotte-v44` → `charlotte-v45` (10 test pins
    updated). Commits: `3fa7f20` (pages), `9e66deb` (scripts + tags + SW),
    `c66b20c` (tests).
  Still outstanding: the "done when" behaviour checks (gallery upload end
  to end, Google Photos connect + token refresh live, sticker placement
  round-trip, roster scan flow) — likely blocked by the preview's missing
  GitHub configuration, same as Slices 4–7; record the outcome plainly
  rather than claiming them done. Parity rows ticked where the sheet's
  check was fully satisfied by side-by-side runs: photo-of-the-day
  (deterministic pick + fallback) and roster-scan (same input, same output).

- 2026-12-14 ~23:00 AWST: Slice 10 **pages + scripts done** — achievements
  and stats pages plus journey, on-this-day and next-up scripts reworked in
  the worktree (two parallel passes, each verified against the branch
  originals; pure helpers behaviour-tested side by side on 250 cases, 0
  mismatches), full suite **765 pass, 0 fail** (757 + 8 new in
  `tests/slice-10.test.mjs`). Origin/main merged first (bathroom fix
  `7e51a25` + 3 data commits). Tags: journey ?v=3, on-this-day ?v=4,
  next-up ?v=7; SW cache `charlotte-v47`. The Claude/ChatGPT route was
  unavailable tonight (no saved claude.ai login), so the slice was reworked
  directly in the worktree on the Slices 6–9 pattern. Slice 10 is not fully
  done: the "done when" behaviour checks on live data remain outstanding,
  blocked by the preview's missing GitHub configuration. Next run: Slice 11
  (solo and turn-based games) — check hangman server state first.

### Slice 9 — Video and private areas

- Covers: videos, vault. Scripts: `gallery-videos`, `vault`.
- Depends on: API `youtube-config`, `youtube-videos`, `vault`; storage: the
  vault store — settled this slice (see below): the question-room Durable
  Object, holding an opaque AES-GCM blob the browser encrypts.
- Done when: the video list loads from YouTube config and API. The vault locks
  and unlocks exactly as before, and existing contents open. Nothing in the
  vault is ever logged or cached in plain text by the new code.
- **Pages + scripts done 2026-12-13.** Reworked in the worktree (vault page
  by hand, both scripts in two parallel passes, each verified against the
  branch originals). Full suite **754 pass, 0 fail** (743 + 11 new in
  `tests/slice-9.test.mjs`, including a vault crypto behaviour test that
  extracts the real helpers from `vault.js` and runs them in node). No merge
  of origin/main was needed — no new main commits since Slice 8. What
  changed, file by file:
  - `vault.html` (226 → 705 lines): the packed one-line CSS rules expanded
    into grouped declarations with section comments; head tags put in the
    same order as gallery.html; trailing script tags split onto their own
    lines. Verified: visible text, IDs, CSS declarations and selectors in
    order, script loads and inline-script tokens identical to the original.
  - `videos.html`: untouched — it is a 3-line redirect to
    `gallery.html#videos` (already minimal); verified identical apart from
    the earlier stickers-overlay tag cascade.
  - `gallery-videos.js` (149 → 306 lines): section banners for the
    three-step upload flow, dense one-liners broken apart. Verified: token
    stream identical (1796 tokens), 99 string literals identical, the
    filename-to-title expression and chunk-range math behaviour-tested.
    Tag `?v=1` (was untagged) in gallery.html.
  - `vault.js` (736 → 861 lines): section banners, dense one-liners broken
    apart. Verified: token stream identical, 330 string literals
    identical; pure crypto helpers behaviour-tested side by side in node
    on 35 cases (base64url round-trips, seal→unseal round-trip incl.
    cross-file directions, wrong-passphrase and tampered-blob rejection,
    malformed-blob rejection, cleanEntries trimming). Tag `?v=1` (was
    untagged) in vault.html. No `console.log` anywhere; nothing in the
    vault is logged or cached in plain text.
  - Stores settled (endpoint-store-map.md updated): `vault`, `youtube-config`
    and `youtube-videos` all go through `roomRequest` to the question-room
    Durable Object — the vault blob is the encrypted store, the YouTube
    client ID lives in DO state, and the video list is DO state verified
    against YouTube with the uploader's own OAuth token (no API key stored).
  - Service-worker cache `charlotte-v45` → `charlotte-v46` (11 test pins
    updated); precache now carries `gallery-videos.js?v=1` and `vault.js?v=1`.
  - Open question noted, not changed: `vault.html` is the only content page
    without `site-shell-guard.js` (main never had it either). (Correction,
    Slice 14 audit 2026-12-14: the earlier note claimed its hub link used
    `target="_top"` — wrong on both branches; the link is plain
    `<a href="index.html">`, with no `target=` anywhere in the file.)
    Whether the guard belongs there was decided in the Slice 14 sweep:
    leave it exactly as main has it — adding the guard in a no-building
    slice would change navigation behaviour, and parity means matching
    the old build.
  Still outstanding: the "done when" behaviour checks (video list loads
  from YouTube config/API and plays; vault lock/unlock round-trip against
  live stored contents) — likely blocked by the preview's missing GitHub
  configuration, same as Slices 4–8; record the outcome plainly rather
  than claiming them done.

### Slice 10 — Roll-ups and hub fill-in

- Covers: achievements, stats, discoveries, and filling the remaining hub
  slots. Scripts: `journey`, `on-this-day`, `next-up`, `hub-pins` (final).
- Depends on: all earlier data files read-only (`journal`, `timeline`,
  `calendar-events`, `plant`, etc.) and the matching APIs.
- Done when: stats and achievements give the same numbers as the old build on
  the same data. The on-this-day and next-up widgets surface the right items.
  The hub is fully populated and has no links left pointing at old pages,
  apart from games and live features.
- **Pages + scripts done 2026-12-14.** Reworked in the worktree (two
  parallel passes, each verified against the branch originals). Full suite
  **765 pass, 0 fail** (757 + 8 new in `tests/slice-10.test.mjs`). Also
  merged origin/main first (bathroom 10-minute fix `7e51a25` + 3 data-only
  commits: calendar event, plant watering, would-you-rather pick) so the
  branch data stays current. What changed, file by file:
  - `achievements.html` (159 → 396 lines): minified CSS expanded into
    grouped rules with section comments; cramped head/script lines split;
    the 18 BADGES entries expanded to multi-line object literals. Verified:
    visible text, IDs, CSS declarations in order, script loads, 106 string
    literals and inline-script tokens identical. `togetherSince`
    ('2026-10-26T17:46:00'), badge ids/conditions/thresholds and all seven
    fetch URLs unchanged.
  - `stats.html` (183 → 345 lines): minified CSS expanded into grouped
    rules; hero header and heatmap legend expanded. Inline script otherwise
    untouched except a one-line NOTE: `loadStats()` fetches playful-state
    twice (tokens, then finds) — kept as-is. Verified: 93 CSS declarations
    in order, 78 string literals, tokens identical.
  - `discoveries.html`: byte-identical — already clean.
  - `journey.js` (400 → 401 lines): one genuine tidy — `stopForPage`'s dead
    `!base || base === ''` condition became `base || 'index.html'`.
    JOURNEY_STOPS data, keys, helpers and strings otherwise byte-identical.
  - `on-this-day.js` (319 → 322 lines): `describeWhen`'s long same-month-day
    condition became a named boolean; the month-names array hoisted to a
    module-level `MONTHS_SHORT` const. MOOD_LABELS, fetch URLs and picker
    logic unchanged.
  - `next-up.js` (267 lines): `var` → `const`/`let` throughout (zero `var`
    remains); `startOfDay` moved above `nextOccurrence`. No logic, strings
    or helper signatures touched.
  - Pure helpers behaviour-tested side by side in node on **250 cases, 0
    mismatches** (journey ~110, on-this-day ~70, next-up ~70), covering
    answer matching, storage corruption, full 5-stop progression,
    date-key/description bands, fallback picks, year rollovers, Feb 29 and
    findNextUp selection.
  - `hub-pins.js`: already reworked in Slice 3 — verified final, no change
    (duplicate-key guard, `charlotte-pinned-rows` key, hub wiring pinned by
    tests). Hub audit: every hub link is a relative branch page (stats,
    achievements and discoveries all linked); all widget slots present
    (next-up, on-this-day, photo-of-the-day, plant, week, would-you-rather);
    the only not-yet-rebuilt destinations are the games/live pages of
    Slices 11–13, as expected.
  - Tags: journey `?v=2` → `?v=3` (index, games, milestones, story,
    calendar), on-this-day `?v=3` → `?v=4` (index), next-up `?v=6` → `?v=7`
    (index, calendar). Service-worker cache `charlotte-v46` →
    `charlotte-v47` (journey.js is precached unversioned, so the cache must
    move for the new file to reach devices; 12 test pins updated).
  - **Method note (tonight only):** the Claude/ChatGPT rewrite route was
    unavailable — the 22:32 browser session could not sign in to Claude
    (no saved claude.ai login) — so this slice was reworked directly in the
    worktree on the Slices 6–9 pattern instead. No Claude/ChatGPT output was
    used; the choice is recorded here and in the overnight status file.
  Still outstanding: the "done when" behaviour checks (stats/achievements
  numbers and on-this-day/next-up items on live data) — blocked by the
  preview's missing GitHub configuration, same as Slices 4–9; record the
  outcome plainly rather than claiming them done. Two pre-existing nits
  flagged, not fixed: stats fetches playful-state twice; achievements
  reuses the 📖 icon for two badges.

- 2026-12-14 ~23:20 AWST: Slice 11 **pages + scripts done** — games, play,
  bubble-pop, color-tap, ball-course, hangman and would-you-rather pages
  reworked in the worktree (three parallel passes, each verified against the
  branch originals), full suite **776 pass, 0 fail** (765 + 11 new in
  `tests/slice-11.test.mjs`). Hangman settled solo before the slice
  (localStorage scores + token awards only). All three scripts byte-identical
  (88 side-by-side comparison cases, all passed). Seven
  games-page-visuals regexes made whitespace-tolerant after the games.html
  CSS expansion. No version bumps, no SW cache bump. Slice 11 is not fully
  done: the "done when" behaviour checks remain outstanding, blocked by the
  preview's missing GitHub configuration. Next run: Slice 12 (live and
  shared part 1 — watch, whiteboard).

### Slice 11 — Solo and turn-based games

- Covers: games, more-games, play, bubble-pop, color-tap, ball-course, hangman,
  would-you-rather. Scripts: `ball-course`, `hangman`, `would-you-rather`,
  `playful`, `ui-bouncy-balls`, `emoji-rain`.
- Depends on: data `would-you-rather`; API `would-you-rather`. (Confirm
  whether hangman keeps any server state. If it is two-player live, move it
  to Slice 13.)
- Done when: every game starts, runs and ends correctly. Scores and progress
  persist where they did before. Would-you-rather answers save to and read
  from the same file. Games load only their own code, not each other's.
- **Hangman settled before the slice started: solo.** Scores live in
  localStorage (`hangman-wins`, `hangman-streak`, `hangman-best-streak`); the
  only question-room calls are the token award (`playful-award` POST) and the
  balance read (`playful-state` GET). No live two-player sync, so it stays
  in Slice 11.
- **Pages + scripts done 2026-12-14.** Reworked in the worktree (three
  parallel passes, each verified against the branch originals). Full suite
  **776 pass, 0 fail** (765 + 11 new in `tests/slice-11.test.mjs`). What
  changed, file by file:
  - `games.html` (1170 → 2019 lines): the two minified CSS lines expanded
    (308 declarations in order, cascade preserved); token bar and crammed
    script tags split; inline-script lines split at safe points. All 15
    panels present; all game links verified; `livePresence` kept (it serves
    the two-player games' waiting state, Slice 2 decision). Seven tests in
    `tests/games-page-visuals.test.mjs` used regexes on the minified CSS
    text and were made whitespace-tolerant — the declarations themselves
    were verified byte-identical in order.
  - `play.html` (222 → 1698 lines): all six minified `<style>` blocks
    expanded (768 declarations in order); markup and inline-script lines
    split. Verified against the branch file (LF endings).
  - `more-games.html`: byte-identical — still the redirect to games.html.
  - `bubble-pop.html` (269 → 412 lines): CSS expanded (94 declarations);
    inline script reflowed only. Logic settled in code: 60-second round,
    score `(frenzy ? 2 : 1) × (1 + floor(combo / 5))`, combo resets on an
    escaped bubble or empty-field click, 1 token per bubble popped via
    `playful-award`, power-ups via `playful-spend` (frenzy 5, +10s 3). No
    localStorage score keys.
  - `color-tap.html` (182 → 353 lines): CSS expanded (122 declarations).
    Logic settled in code: tap the button matching the word, not the ink;
    30-second round; best score in localStorage `color-tap-best`; no fetch
    calls, no server tokens.
  - `ball-course.html` (67 → 223 lines): CSS expanded (117 declarations).
    `ball-course.js` stays untagged.
  - `hangman.html` (90 → 319 lines): CSS expanded (160 declarations).
    `hangman.js?v=1` unchanged.
  - `would-you-rather.html` (106 → 363 lines): CSS expanded (191
    declarations). `would-you-rather.js?v=3` unchanged.
  - `ball-course.js`, `hangman.js`, `would-you-rather.js`: **byte-identical**
    — already clean. Behaviour compared side by side vs the origin/main
    originals on **88 cases, all passed** (hangman: 6 full guess scenarios;
    would-you-rather: 365-entry QUESTIONS deep-equal, date picking,
    Perth-timezone boundaries, state normalisation; ball-course: sha256
    identical, token stream compared). The existing would-you-rather tests
    (13) already cover every helper, so no new ones were added.
  - `ui-bouncy-balls.js`, `emoji-rain.js`: **byte-identical** — already clean
    (Slice 2). The ball colour themes (classic/sunset/ocean) are a
    fidget-ball feature, not the removed site theme presets — they stay.
    `playful.js` stays deliberately dropped (Slice 2); nothing recreated.
  - No version bumps, no service-worker cache bump: no changed script is
    precached, and no changed script's tag moved.
  - **Method note (tonight only):** as with Slice 10, the Claude/ChatGPT
    route was unavailable, so the slice was reworked directly in the
    worktree on the Slices 6–9 pattern.
  Still outstanding: the "done when" behaviour checks (play every game start
  to finish, would-you-rather round-trip) — blocked by the preview's missing
  GitHub configuration, same as Slices 4–10; record the outcome plainly
  rather than claiming them done. Pre-existing nits flagged, not fixed:
  games.html has an invalid `.@keyframes pop` rule (stray `.`, so the whack
  animation has no keyframes) and duplicate selectors re-declared later
  (`.token-bar`, `.btn`, `.hole .mole`, `.ttt-grid`, `.ttt-cell` — later
  rules win, kept deliberately); bubble-pop constructs its AudioContext
  eagerly at load outside try/catch.

- 2026-12-14 ~23:35 AWST: Slice 12 **pages + scripts done** — watch and
  whiteboard pages plus watch-together and whiteboard scripts reworked in
  the worktree (two parallel passes, each verified against the branch
  originals), full suite **781 pass, 0 fail** (776 + 5 new in
  `tests/slice-12.test.mjs`). Sync model settled in code: poll-based, no
  WebSocket/DO for either feature; presence is music-only since Slice 2,
  and the who-is-online surface is the games page livePresence (Slice 11).
  Tags: watch-together ?v=3, whiteboard ?v=6; no SW cache bump. Slice 12 is
  not fully done: the two-device behaviour checks remain outstanding and
  need two real devices plus the preview's GitHub configuration. Next run:
  Slice 13 (live and shared part 2 — question-night, four-in-a-row, story)
  — check story solo-vs-shared first.

### Slice 12 — Live and shared features, part 1

- Covers: watch, whiteboard. Scripts: `watch-together`, `whiteboard`,
  `whiteboard-shapes`, `presence`.
- Depends on: data `watch-queue`; API `watch-together`, `whiteboard`; worker:
  presence and shared state if they use the Durable Object (client only unless
  a fix is truly needed).
- Done when: two devices stay in sync on the watch queue and playback.
  Whiteboard drawing and shapes appear on both devices and survive a reload.
  Presence shows who is online. Stored whiteboard and queue contents are
  unchanged.
- **Sync model settled in code before the slice started.** Neither feature
  uses a WebSocket or the Durable Object: watch polls `/api/watch-together`
  (GitHub-backed queue store, `data/watch-queue.json`) with a backing-off
  poll (5 s while playing, 15 s paused, 30 s idle, paused while the tab is
  hidden); whiteboard polls `/api/whiteboard` (D1) every 2 s, strokes stored
  normalised 0–1. `presence.js` is the Slice 2 shared-Spotify-music rewrite
  — nothing in it reports who is online; the "who is online" surface is the
  games page `livePresence` line (question-room WebSocket `state` message,
  sessionDate `2000-01-01`, `msg.online`), reworked in Slice 11 as part of
  games.html. No worker change was needed.
- **Pages + scripts done 2026-12-14.** Reworked in the worktree (two
  parallel passes, each verified against the branch originals). Full suite
  **781 pass, 0 fail** (776 + 5 new in `tests/slice-12.test.mjs`). What
  changed, file by file:
  - `watch.html` (54 → 299 lines): minified CSS expanded into grouped rules
    (37 selectors, 120 declarations in order, incl. the deliberate
    duplicate `display: block` then `display: -webkit-box` in
    `.watch-info strong`); hero header and crammed script tags split.
    Verified: visible text, tag sequence, all attributes, selectors and
    declarations in order, inline-script tokens identical.
  - `whiteboard.html` (92 → 301 lines): CSS expanded (31 selectors, 126
    declarations); swatch/size/tool buttons one per line; inline module
    script untouched apart from indentation. One order catch fixed during
    verification: `.board-wrap.grid-on` and `#board` were restored to their
    original position after the `body.board-expanded` rules.
  - `watch-together.js` (367 → 374 lines): two dense one-liners broken
    apart (shorts/embed/live condition; remove-video confirm now reads a
    `const confirmed` first — same evaluation order); three section comments
    added. Pure helpers behaviour-tested side by side on **155 cases, 0
    mismatches** (40 URL parses, poll delays, sync positions over 17 states
    × 6 times).
  - `whiteboard.js` (385 → 392 lines): all 52 `var` → `const`/`let` (zero
    `var` remains); three dense lines broken; `----- Saving -----` /
    `----- Polling -----` section comments. No arrow conversion where
    handlers rely on `this`. Verified by token-stream comparison (2,983
    tokens, `var`/`const`/`let` normalised) and all 113 string literals
    identical.
  - `whiteboard-shapes.js`: **byte-identical** — already clean. Pure helpers
    behaviour-checked on **412 cases, all identical** (shape dispatch, tap
    threshold boundary, zero-size and negative drags, unknown tools → null).
  - `presence.js`: **byte-identical** — the Slice 2 music-only rewrite;
    nothing to rework. Pinned by tests: shared-music widget present, no
    online-state read, games `livePresence` kept.
  - Tags: watch-together `?v=2` → `?v=3` (watch.html), whiteboard `?v=5` →
    `?v=6` (whiteboard.html); whiteboard-shapes stays `?v=1`. No
    service-worker cache bump (no changed script is precached).
  Still outstanding: the "done when" behaviour checks (two-device watch
  sync, whiteboard strokes/shapes on both devices and after reload, stored
  contents unchanged) — need two real devices and the preview's GitHub
  configuration; record the outcome plainly rather than claiming them done.

- 2026-12-14 ~23:02 AWST: Slice 13 **pages + scripts done** — question-night,
  four-in-a-row and story pages plus both scripts reworked in the worktree
  (three parallel passes, each verified against the branch originals), full
  suite **787 pass, 0 fail** (781 + 6 new in `tests/slice-13.test.mjs`).
  Story settled solo/read-only before the slice; four-in-a-row is the live
  one (client only, no worker change). Pure helpers behaviour-tested side by
  side on 197 cases, 0 mismatches. Tags: four-in-a-row ?v=5, story ?v=3; no
  SW cache bump. Slice 13 is not fully done: the two-player behaviour checks
  remain outstanding and need two real devices plus the pending live Worker
  deploy.

- 2026-12-14 ~23:05 AWST: Slice 14 **parity sweep and cutover prep done** —
  restart-run verification of Slice 13 (suite 787 pass, string/token checks
  vs the pre-slice base, const-reassignment check clean, pages CSS/markup/
  inline-script verified, preview curl-checked) plus the sweep:
  data backup taken (17 files, 752K, sha256-verified, in the goal
  hidden_files); bathroom 10-minute added-later fix verified present
  (bathroomAddedLater(), worker index.js:18-20, 3 call sites);
  server side byte-identical to origin/main (functions/ and
  question-room-worker/ — the rebuild is client-only); script inventory
  reconciled (57 on disk, all used; reactions.js + playful.js the only
  deliberate drops); all 51 parity pages return 200 on the branch preview;
  SW precache audited (38 entries, every versioned ?v=N matches a page/js
  reference). Cutover fix applied in this slice: site-shell-guard.js and
  site-frame.js were loaded unversioned while changed on the branch, so
  returning visitors could have kept the old copies from the 7-day HTTP
  cache after the SW install — both bumped to ?v=2 in all 41 page tags,
  the avatar.js dynamic loader and the precache list, and the SW cache
  moved charlotte-v47 → charlotte-v48 with all 16 test pins updated
  (suite still 787 pass). Lighthouse pass blocked on this VM (no standalone
  headless Chrome; the bundled browser binary refuses to launch outside
  the browser runtime) — payload substitute measured instead (hub 4.2K,
  gallery 7.4K, games 16.2K compressed). What Slice 14 could NOT tick:
  the live behaviour rows stay open — they need the preview's GitHub
  config (only Alex can add it), two real devices, and the pending live
  Worker deploy. Nothing merges without Alex's yes.

  Coordinator's addendum (first run, ~23:15 AWST): the sweep was
  independently re-run after the restart run's commits — same outcomes,
  no contradictions. Parity audit: 51/51 pages 200 on the preview, 57/57
  scripts used, guard exceptions as listed, vault `target="_top"` claim
  corrected (never true on either branch; vault stays guard-free as main
  has it). Fixtures re-run: 128 Slice 0 fixture tests + 7 bathroom-edit,
  all pass; live API check blocked exactly as recorded (rules returns the
  empty shape, journal/plant/calendar 500 "Missing GitHub configuration").
  Lighthouse re-attempted, same block (Muse Browser refuses headless
  start). Two more stale untagged loads fixed in this slice: love.html
  together.js ?v=3, would-you-rather.html avatar.js ?v=8. Backup
  completed in the same folder: tag `pre-cutover-2026-12-15` pushed to
  bot, `git bundle --all` created, 14 JSON files + profiles/ copied with
  SHA256SUMS 17/17 OK and COUNTS recorded. D1/DO/B2 backup still open
  (needs wrangler/Cloudflare login). Final suite **796 pass, 0 fail**
  (787 + 9 new in `tests/slice-14.test.mjs`). Slice 14's "done when" is
  NOT fully met: 23/108 parity rows ticked, 85 open on live behaviour
  checks. The merge call is Alex's — report due by 06:30.

### Slice 13 — Live and shared features, part 2

- Covers: question-night, four-in-a-row, story. Scripts: `four-in-a-row`,
  `story`.
- Depends on: API `question-room`; worker: `question-room-worker` (Durable
  Object). Do not change its storage keys or state shape. Rebuild the client
  only, unless a fix is truly needed. (`story` is placed here on the
  assumption it is shared or live. Move it if it is solo.)
- Done when: two players can start, play and finish a game with moves in sync.
  A reconnect or reload mid-game resumes the same state. A game started in the
  old build can be finished in the new one, and the reverse. The
  question-night prompts and answers match the stored ones.
- **Story settled solo/read-only before the slice started.** `story.js`
  only GETs timeline, calendar, mood (both users) and gallery and renders
  "Our Story" — no writes, no WebSocket, no shared state, so no two-device
  check applies. It was reworked in this slice anyway (no other slice left
  to move it to; Slice 14 is no-building).
- **Pages + scripts done 2026-12-14.** Reworked in the worktree (three
  parallel passes, each verified against the branch originals). Full suite
  **787 pass, 0 fail** (781 + 6 new in `tests/slice-13.test.mjs`). No worker
  change — client only. What changed, file by file:
  - `question-night.html` (154 → 733 lines): minified CSS expanded into 49
    grouped rules (duplicate selectors kept in place — `.history-card p`
    and `.bank-row` twice, cascade unchanged); the large inline
    question-room script expanded statement-by-statement. WebSocket URL,
    action names (`add`/`draw`/`answer`/`delete`), message types
    (`state`/`refresh`/`ping`/`ready`) and draft keys
    (`charlotte-question-draft:`, `charlotte-answer-draft:`) untouched.
    Verified: visible text, IDs, script loads, 49 CSS rules, inline-script
    token streams and all string/template literals identical.
  - `four-in-a-row.html` (112 → 147 lines): already mostly tidy; the four
    one-line `@keyframes` blocks expanded, section comments added.
  - `story.html` (326 → 351 lines): already mostly expanded; eight
    single-line CSS rules expanded. Stays self-styled by design (no shared
    sheet, Slice 2).
  - `four-in-a-row.js` (701 → 743 lines): all `var` → `const`/`let` (no
    `this` in the file, so the conversion is safe); section comments; long
    fetch/ternary/WebSocket lines broken (the WebSocket URL is now built as
    a `roomUrl` const first — same string). Constants, LIVE_SESSION
    (`2000-01-03`), action names, storage keys and win-detection maths
    untouched. Pure helpers behaviour-tested side by side (part of the 197
    cases below).
  - `story.js` (496 → 522 lines): all `var` → `const`/`let`, including
    `export var TOGETHER_SINCE_KEY` and `export var MOOD_LABELS` → `export
    const` (neither is reassigned); section comments; long lines broken.
    Fetch URLs, regexes, string literals and date maths untouched.
  - Pure helpers behaviour-tested side by side in node on **197 cases, 0
    mismatches** (four-in-a-row: win detection incl. 5-in-a-row and blocked
    lines, full-board fill, colour helpers, fall durations, colour/win
    storage; story: date-key round-trips, mood normalisation, entry
    building, grouping, share text).
  - Tags: four-in-a-row `?v=4` → `?v=5`, story `?v=2` → `?v=3`. No
    service-worker cache bump (neither script is precached).
  Still outstanding: the "done when" behaviour checks (two-player
  four-in-a-row start-to-finish with moves in sync, reconnect/resume,
  old↔new game continuation, question-night prompts/answers against the
  stored ones) — need two real devices and the live Worker deploy (still
  pending, manual wrangler deploy on Alex's machine); record the outcome
  plainly rather than claiming them done.

### Slice 14 — Parity sweep and cutover

- Covers: the final pass, with no new building. Walk the whole parity sheet
  below on the branch preview with both partners' accounts. Check that every
  page in the inventory has a route and every script is either used or
  deliberately dropped (list the dropped ones). Test the offline page and
  install prompt. Run a Lighthouse pass on the hub, gallery and one game.
  Re-run the Slice 0 fixtures against the live functions.
- Done when: every parity row is ticked. A final data backup is taken.
  Production is switched (merge to main only on Alex's yes), with a one-step
  rollback to the old deploy kept for a week.
- **Sweep outcome 2026-12-14 (both runs — see progress log).** The sweep
  itself is done; the "done when" is NOT fully met, honestly: 23 of 108
  checkable parity rows are ticked (110 rows total; the other 2 are the
  deliberately dropped scripts, which carry no box) and 85 stay open,
  because nearly every open row is a live behaviour check (round-trip, two
  devices, or a browser flow) that needs the preview's GitHub config (only
  Alex can add it), two real devices, or the pending live Worker deploy.
  Nothing was ticked that the sweep could not prove. What the sweep DID prove, pinned by
  `tests/slice-14.test.mjs` (9 tests):
  - Routes: all 51 pages return 200 on the branch preview (audit, curl).
  - Scripts: all 57 on disk are used somewhere (page tag, import,
    avatar/site-shell injection, or SW precache); the only deliberate
    drops are `reactions.js` and `playful.js`, neither on disk nor loaded
    (`reactions.js` appears once, as a comment in `avatar.js`).
  - Shell guard: every content page loads it except the nine documented
    exceptions (vault; about/privacy/terms; login; offline;
    original-heart; more-games/videos shims). Vault decision: leave it
    guard-free exactly as main has it (see the Slice 9 correction above).
  - Offline/install wiring: offline page 200 with retry link, SW
    `OFFLINE_URL` + precache + fetch fallback, manifest
    (`Chloe & Alex`, standalone, all four icons 200), install prompt
    loaded by the app shell. Browser proof (offline by killing the
    network, install prompt appearing) still outstanding.
  - Fixtures: Slice 0 fixture subset re-run — 128 tests across 13
    `*-api` files, all pass; bathroom-edit 7/7. Live preview API check
    BLOCKED as expected: `/api/rules` returns the empty shape
    (`{"rules":[],"boundaries":[],"sha":null}`) and `/api/journal`,
    `/api/plant`, `/api/calendar` return 500 "Missing GitHub
    configuration" — the functions run, but return no real data until
    Alex adds GITHUB_REPO/GITHUB_TOKEN/GITHUB_BRANCH in Cloudflare.
  - Bathroom fix: `bathroomAddedLater()` present on this branch's worker
    copy (helper at `question-room-worker/index.js:20-22`, three call
    sites), worker file byte-identical to origin/main (`git diff` empty);
    the fix arrived via the Slice 10 merge, no re-copy needed.
  - Lighthouse: attempted twice, blocked on this VM — npx lighthouse
    13.8.0 runs, but the only Chrome (`/opt/meta-chromium/chrome`, Muse
    Browser 158) refuses to start headless ("Hatch WebGL domain policy is
    required for browser startup"). Needs a machine with a real Chrome
    (Alex's Mac) or the parent's browser. Payload substitute measured by
    the restart run: hub 4.2K, gallery 7.4K, games 16.2K compressed.
  - Backup: JSON backup taken — tag `pre-cutover-2026-12-15` pushed to
    bot, `git bundle --all` (81 MB) plus the 14 `data/*.json` files and
    `data/profiles/` (3 images) copied out, SHA256SUMS verified 17/17 OK,
    COUNTS recorded, in the goal hidden_files
    (`backups/2026-12-15/json/`). D1/DO/B2 backups could NOT be taken
    from this VM (no wrangler login / Cloudflare credentials here — same
    reason the Worker deploy is manual); the checklist's D1 export, DO
    dump route and B2 copy are open items for a machine with Alex's
    Cloudflare login, before cutover. The bundle's restore was not
    verified by cloning it (blocked by an execution-risk check on the
    bundle file); the tag + JSON copies are the verified part.
  - Version hygiene: two stale untagged loads fixed in this slice —
    `love.html` now loads `together.js?v=3` and `would-you-rather.html`
    now loads `avatar.js?v=8` (both were untagged while the versioned
    copies are precached, so returning visitors could have kept stale
    files). The remaining untagged loads (ball-course, special-dates,
    motion, emoji-rain) are consistent everywhere and their files did
    not change in the rebuild — left as-is.
  - Cutover fix from the restart run (commit `5482df1`):
    `site-shell-guard.js` and `site-frame.js` were loaded unversioned
    while changed on the branch, so both bumped to `?v=2` in all page
    tags, the avatar.js dynamic loader and the precache list, SW cache
    `charlotte-v47` → `charlotte-v48`, test pins updated.
  - "Done when" status: the backup (JSON part) is taken and the sweep is
    complete, but NOT every parity row is ticked — the live behaviour
    rows stay open for the reasons above. The merge call is Alex's only,
    after he says yes, and only after the GitHub config + Worker deploy
    land so the live checks can run.

## Parity sheet

The canonical sheet is `parity-sheet.md` (Slice 0, produced by Claude
2026-12-09): 51 pages and 56 scripts, one row each, with the data read and
written, the API endpoints called, the check method (round-trip / fixture /
two devices), and a tick box. Guesses are marked "(assumed)" or "verify in
code". Tick a row only when the new version behaves the same as the old one
on a copy of the real data.

Flags from the sheet — read the old code hardest here:
- `bubble-pop` and `color-tap` have no matching script; their logic is
  probably inline in the page (verify in code).
- `love-store`, `roster-scan`, `secrets`, `story`, `last-known`, `journey`,
  `widgets` and `our-word` need the most reading from the old code — their
  stores and endpoints are unknown or guessed.

Reconciliation note (settled 2026-12-10, Slice 2): the worktree has 52
root HTML files and 59 scripts. The sheet's 51 page rows are all real pages;
the 52nd file is `googledb8f094e7c8fd3fa.html`, the Google Search Console
verification file — not a page, deliberately excluded from the sheet. The
sheet's script rows are 59, not 57 as REBUILD.md said earlier — the sets
match disk exactly. Slice 2 dropped two scripts (`reactions.js`,
`playful.js`), so 57 scripts are live; the sheet marks both rows as
deliberately dropped. Slice 3 added three scripts (`hub-shell.js`,
`login.js`, `settings.js`). The sheet stays the single canonical list.

## Open questions (settle in Slice 0, or as the slice that needs them arrives)

- How do JSON writes persist in production? **Settled 2026-12-09** (see the
  addendum in `endpoint-store-map.md`): Pages Functions never write to the
  deployed `data/` folder — JSON-backed endpoints commit back to the repo
  through the GitHub contents API (`PUT` with message, base64 content and
  file SHA, `env.GITHUB_REPO` / `env.GITHUB_TOKEN` / `env.GITHUB_BRANCH`),
  and reads fetch from GitHub at the branch ref. Evidence:
  `functions/api/journal.js` (`getStore` / `saveStore`) and
  `functions/api/rules.js`. JSON-backed slices keep this exact pattern.
- Which endpoints use D1 versus JSON versus the Durable Object? See
  `endpoint-store-map.md`. Still "verify in code" for 8 endpoints with no
  matching data file: auth, bucket-list, calendar-sync, gallery,
  kiss-permission, shared-accounts, sticker-photo, trackers. (Vault settled
  in Slice 9, 2026-12-13: question-room Durable Object; youtube-config and
  youtube-videos settled the same night.)
- The D1 schema: list every table, which endpoint owns it, and which hold
  encrypted data (the Google token). Dump it before the rebuild.
- Which DO classes exist? Confirm whether `sticker-photo` and any presence
  or game state use the same worker as `question-room`.
- Where do gallery and upload records live, and how do B2 object keys map to
  them?
- Secrets and bindings: list every env variable and binding each endpoint
  needs (Google, B2, YouTube, encryption key) so the branch preview can be
  verified against them.
- Which scripts does the foundation cover? Answered: Slice 1 covers the shell,
  routing, SW and core helpers listed above; Slice 2 covers the remaining
  shared components.
- What backs love-store, secrets, messages and story, since none has a
  matching data file or endpoint by name?
- Is hangman solo or live?

## Progress log

- 2026-12-09 ~22:10 AWST: Slice 1 WIP commit 1 — shell scripts, SW v38 and
  shared CSS rebuilt (single light theme, no presets, no dark mode). Tests
  not yet updated; suite expected red on version pins until the test updates
  land. Next: version bumps in `avatar.js`/`index.html`/`games.html`, test
  updates, `tests/foundation.test.mjs`, full suite, preview check.
- 2026-12-09 ~22:11 AWST: Slice 1 WIP commit 2 — `parity-sheet.md` copied
  onto the branch (Claude's Slice 0 sheet); REBUILD.md now points at it as
  the canonical parity sheet, and records the easy-expansion design goal plus
  the six-step "How to add a feature" pattern. Next: version bumps in
  `avatar.js`/`index.html`/`games.html`, test updates,
  `tests/foundation.test.mjs`, full suite, preview check.
- 2026-12-09 ~22:14 AWST: Slice 1 WIP commit 3 — `how-to-add-a-feature.md`
  copied onto the branch with the (confirm) placeholders filled in from the
  real foundation conventions (route = the file, no router config; no shared
  data helper — copy the GitHub-contents pattern from `journal.js`; no
  per-endpoint session check; branch preview is the staging), and
  `endpoint-store-map.md` copied with an addendum settling how JSON writes
  persist (GitHub API commits, not deployed-folder writes). Next: version
  bumps, test updates, `tests/foundation.test.mjs`, full suite, preview
  check.
- 2026-12-09 ~22:20 AWST: Slice 1 WIP commit 5 — version bumps landed
  (`last-known.js` v2 in `index.html`/`games.html`/`avatar.js`,
  `site-theme.js` v3 in `avatar.js`); CSS verified rule-for-rule against
  main (theme.css differs only in the `--accent` token, site-polish.css
  identical, site-theme.css lost only the theme rules, bundle is exactly
  its four sources); guard's quiet-days CSS dropped the dead
  `--couple-*` tokens and theme selectors; test pins updated to v38/v14/v2;
  `tests/foundation.test.mjs` added (7 tests); full suite **638 pass,
  0 fail** (baseline 631). Remaining for Slice 1: preview check via curl.
- 2026-12-09 ~22:16 AWST: Slice 1 WIP commit 4 — `backup-restore-checklist.md`
  copied onto the branch and referenced from Slice 0, with adaptations
  (staging = branch preview; cutover = Slice 14) and the DO dump-route
  decision flagged for Slice 13, not Slice 1. Next: version bumps (done in
  the worktree, uncommitted), test updates, `tests/foundation.test.mjs`,
  full suite, preview check.
- 2026-12-09 ~22:25 AWST: Slice 1 **done** — preview verified by curl (see
  Slice 1 above). Commits on `rebuild/site-v2`: `dea3613` (shell/CSS/SW +
  REBUILD.md), `b8ed00e` (parity sheet + expansion pattern), `b801a20`
  (feature guide + endpoint-store map), `f5632bc` (backup checklist),
  `f4ce641` (version bumps, CSS verification, foundation tests). Next run:
  Slice 2 (foundation components + single stylesheet) or the parent's
  visual check first.
- 2026-12-10 ~00:40 AWST: Slice 2 **done** — reaction line removed, single
  stylesheet, settings + hub cleanup, cache v39, full suite **647 pass,
  0 fail** (9 new component tests). Commits on `rebuild/site-v2`: `6d5d0e2`
  (reaction-line removal + stylesheet migration + settings cleanup),
  plus test-fix and stickers-overlay commits. Preview verified by curl:
  root 200, `site-bundle.css?v=3` serves the new bundle (no
  `couple-reactions` / `shared-presence` rules), `sw.js` serves cache
  `charlotte-v39`, `presence.js?v=3` serves the music-only rewrite.
  Next run: Slice 3 (entry and hub shell) or the parent's visual check
  first (hub at phone width, Settings, click-through).
- 2026-12-10 ~03:55 AWST: Slice 3 **done** — entry + hub shell rebuilt
  from Claude's rewrites, full suite **663 pass, 0 fail** (16 new Slice 3
  tests). Commits on `rebuild/site-v2`: `0d19385` (rewrites applied +
  CSS into site-polish.css + regenerated bundle), `ef0c270` (version
  bumps + fidget-ball fix), `6587da3` (tests), `6e5ed7f` (parity sheet).
  Preview verified by curl: root 200 with the new hub (hub-shell ?v=1,
  together ?v=2, last-known ?v=3, hub-pins ?v=4, avatar ?v=6, bundle
  ?v=5), `sw.js` serves cache `charlotte-v40`, `login.js?v=1` and
  `settings.js?v=1` return 200, all slice pages 200 on bundle ?v=5.
  Next run: Slice 4 (notes, letters and words) or the parent's browser
  check first (hub at phone width, login flow, settings page,
  click-through).
- 2026-12-10 ~07:19 AWST: Slice 4 **scripts done** (pages pending) —
  ChatGPT rewrites of open-when-letters, secrets, rules, our-word applied,
  full suite **674 pass, 0 fail** (baseline 663 + 11 new Slice 4 tests).
  Commits on `rebuild/site-v2`: `6748306` (rewrites applied),
  `34ce91d` (version bumps + SW cache v42), `d1a56fc` (tests),
  plus the REBUILD.md update. Preview verified by curl: root 200, four
  scripts 200 with new-code markers, `sw.js` serves cache
  `charlotte-v42`, four pages 200 via clean URLs with the new version
  tags. Claude was out of free messages until 08:10 AWST, so ChatGPT
  picked Slice 4 up instead; its Part 1 (open-when-letters.js) is still
  sitting in the Claude chat. Next run: Slice 4 pages (journal, messages,
  open-when, our-word, secrets, rules, love, original-heart) + round-trip
  and kiss-permission checks, or Slice 5 if the pages go with a later
  pass.
- 2026-12-10 ~08:50 AWST: Slice 4 **pages done, 4 of 8** — Claude rewrites
  of journal, our-word, secrets, original-heart applied, full suite
  **679 pass, 0 fail** (674 + 5 new page-wiring tests in
  `tests/slice-4.test.mjs`). Commits on `rebuild/site-v2`: `56f2103`
  (rewrites applied; photoFallback padding restored as a CSS rule),
  `81e88a9` (tests), plus the REBUILD.md update. Visible text and
  element IDs verified identical on all four pages; show/hide starting
  states pinned by tests. Preview verified by curl: root 200, all four
  pages 200 via clean URLs with one new-code marker each (journal
  `postJson`, our-word `swatch-correct`, secrets `at-w1`,
  original-heart `photo.complete`); `sw.js` serves cache `charlotte-v42`.
  Next run: the other four Slice 4 pages (open-when, rules, messages,
  love) + round-trip and kiss-permission checks, or Slice 5.
- 2026-12-10 ~09:00 AWST: Slice 4 **pages done, 8 of 8** — Claude rewrites
  of open-when, rules, messages, love applied, full suite **684 pass, 0
  fail** (679 + 5 new page-wiring tests in `tests/slice-4.test.mjs`).
  Commit on `rebuild/site-v2`: `2f46366` (rewrites + tests), plus the
  REBUILD.md update. Visible text and element IDs verified identical on
  all four pages; API payloads intact (open-when edit, notes
  delete/edit/lock/unlock/add, love gallery fetch); show/hide starting
  states pinned by tests. Preview verified by curl: root 200, all four
  pages 200 via clean URLs with one new-code marker each (open-when
  `renderAll`, rules `/* Panels */`, messages `postNotes`, love
  `The photo reel`); `sw.js` serves cache `charlotte-v42`. The slice is
  still not fully done: round-trip checks (new entries visible in the
  old build), open-when lock/unlock behaviour, kiss-permission flow both
  ways, and browser checks of the reworked pages remain outstanding.
  Next run: those Slice 4 "done when" checks, or Slice 5.
- 2026-12-10 ~20:10 AWST: Slice 5 **scripts done** (pages pending) —
  Claude rewrites of wishlist, bucket-list, date-spinner applied, full suite
  **710 pass, 0 fail** (baseline 684 + 26 new Slice 5 tests). Commits on
  `rebuild/site-v2`: `3db06c6` (rewrites applied), `81c6da3` (version bumps:
  wishlist ?v=3, bucket-list ?v=3, date-spinner ?v=1 — date-spinner was an
  untagged module load), `1ec5fe4` (tests), plus the REBUILD.md update. No
  SW cache bump: none of the three scripts is precached, so the cache stays
  `charlotte-v42`. Pure helpers verified identical to the originals before
  applying (parent's /tmp/s5-verify.mjs: ALL CHECKS PASSED). Next run: the
  five Slice 5 pages (with Claude) + the "done when" behaviour checks. The
  page apply must keep the bumped tags (wishlist ?v=3, bucket-list ?v=3,
  date-spinner ?v=1), not regress them.
- 2026-12-11 ~00:40 AWST: Slice 6 **pages done** — calendar, timeline,
  milestones, advent, apart, our-life reworked in the worktree and verified
  against the branch originals (visible text, IDs, script loads, fetch URLs,
  storage keys, API paths; inline-script tokens + string literals identical),
  full suite **725 pass, 0 fail** (718 + 7 new page-wiring tests in
  `tests/slice-6.test.mjs`). Commits on `rebuild/site-v2`: `e84cbe5`
  (pages + tests), plus the REBUILD.md update. No SW cache bump (no script
  version changed). Scripts still to do with Claude (calendar-hub,
  milestones, advent, special-dates, surprises, site-reminders full
  behaviour). Next run: apply the Claude script rewrites (watch the SW
  precache: site-reminders ?v=1, surprises ?v=3, special-dates unversioned)
  + the "done when" behaviour checks, or Slice 7.
- 2026-12-11 ~01:00 AWST: Slice 6 **scripts done** — all six scripts on the
  branch: calendar-hub, milestones, advent, site-reminders (Claude),
  surprises (ChatGPT; Claude ran out of free messages before it), and
  special-dates confirmed unchanged. Full suite **731 pass, 0 fail**
  (725 + 6 new tests). Commits on `rebuild/site-v2`: `0404615` (four Claude
  rewrites + tags + SW v43), `a001869` (tests), `6dce3a3` (surprises +
  avatar ?v=8 cascade), plus the REBUILD.md/parity-sheet update. Preview
  verified after the deploy went live: root + six pages 200, five scripts
  at new tags 200 with new-code markers, `sw.js` serving `charlotte-v43`.
  The overnight run had applied the four Claude rewrites in the worktree
  but never committed them; the apply found and fixed two leftovers (a
  stale avatar pin, a displaced our-life test header that broke parsing).
  Slice 6 is not fully done: the "done when" behaviour checks remain
  outstanding and are likely blocked by the preview's missing GitHub
  configuration, same as Slices 4 and 5. Next run: those behaviour checks,
  or Slice 7.
- 2026-12-10 ~20:16 AWST: Slice 5 **pages done** — Claude rewrites of all
  five pages applied, full suite **718 pass, 0 fail** (710 + 8 new
  page-wiring tests). Commits on `rebuild/site-v2`: `4f7026f` (pages applied
  + tag fixes: Claude's rewrites carried the old ?v=2 / untagged loads and
  were corrected to wishlist ?v=3, bucket-list ?v=3, date-spinner ?v=1),
  `c30c76d` (tests), plus the REBUILD.md update. No SW cache bump: no page
  or Slice 5 script is precached, so the cache stays `charlotte-v42`. Pages
  verified identical to the originals before applying (visible text, IDs,
  attrs; love-store items/costs and kiss-permission behaviour; tiktok
  /api/tiktok + calendar-sync). Slice 5 is not fully done: the "done when"
  behaviour checks (wishlist/bucket-list round-trip, spinner sources,
  TikTok plan shape, love store behaviour) remain outstanding and may be
  blocked by the preview's missing GitHub configuration, same as Slice 4's.
  Next run: those Slice 5 (and Slice 4) behaviour checks, or Slice 6.
- 2026-12-12 ~00:05 AWST: Slice 7 **pages + scripts done** — mood,
  bathroom, plant, widgets pages and bathroom.js reworked in the worktree
  and verified against the branch originals (IDs, visible text, CSS
  declarations in cascade order, string literals; bathroom.js token stream
  identical; plant.js byte-identical), full suite **737 pass, 0 fail**
  (731 + 6 new tests in `tests/slice-7.test.mjs`). Commits on
  `rebuild/site-v2`: `c57d4d9` (merge origin/main data commits), `53d54c6`
  (rework + bathroom.js ?v=3 + SW cache v44 + tests), plus this
  REBUILD.md/parity-sheet update. Slice 7 is not fully done: the "done
  when" behaviour checks remain outstanding and are likely blocked by the
  preview's missing GitHub configuration, same as Slices 4–6. Next run:
  those behaviour checks, or Slice 8 (photos and stickers).
- 2026-12-13 ~00:00 AWST: Slice 8 **pages + scripts done** — gallery,
  stickers pages and all eight scripts reworked in the worktree (four
  parallel passes, each verified against the branch originals), full suite
  **743 pass, 0 fail** (737 + 6 new Slice 8 tests). Commits on
  `rebuild/site-v2`: `3fa7f20` (pages), `9e66deb` (scripts + tags + SW
  cache v45), `c66b20c` (tests), plus this REBUILD.md/parity-sheet update.
  Origin/main merged first (4 data-only commits). Slice 8 is not fully
  done: the "done when" behaviour checks remain outstanding and are likely
  blocked by the preview's missing GitHub configuration, same as Slices
  4–7. Next run: those behaviour checks, or Slice 9 (video and private
  areas).
