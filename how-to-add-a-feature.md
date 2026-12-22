# How to Add a Feature to the Rebuilt Site

One feature = one page + one script + (optionally) one API endpoint + one nav entry + one parity row + one test. Nothing else. If your feature needs more than that, stop and ask why.

> **Confirmed against the Slice 1 foundation** (branch `rebuild/site-v2`). The
> folder names, router format and shared helper names below are the real ones.
> The branch preview — https://rebuild-site-v2.chloe-and-alex.pages.dev/ — **is
> the staging**. There is no separate staging Pages project.

---

## 1. The ground rules

- **API contract is frozen.** Existing endpoints keep their path, methods and response shape. New features add new endpoints; they never reshape old ones.
- **Same data stores.** The JSON data files, D1 and the Durable Object are never renamed, dropped or reshaped. New features read and write them in the existing shape.
- **One theme, one homepage layout.** No dark mode, no theme toggle, no alternate hub layout.
- **Foundation is not yours to edit in a feature PR.** The app shell, shared styles, shared components and routing belong to the foundation. If you need a change there, ask for it separately.

---

## 2. The pattern for a new page

| Step | What you do | Where |
|---|---|---|
| 1. Route | Create the page file. The route **is** the file — there is no router config. Put `<script src="assets/js/site-shell-guard.js"></script>` in `<head>`; the guard redirects a top-level visit into the app shell (`/app-shell?page=<name>`), and the shell loads the page in its frame. Never deep-link the page from outside the frame; test the tap route from the hub or games page. | Repo root, named `<name>.html` |
| 2. Page | Create the page file with markup only: structure, headings, placeholders. **No logic.** | Repo root, `<name>.html` |
| 3. Script | Create one script with all behaviour, named after the page. The page loads only this script. Bump the `?v=N` query whenever the file changes (`/assets/*` is HTTP-cached for 7 days). If it uses `export`, load it with `type="module"`. | `assets/js/<name>.js`, loaded as `<script src="assets/js/<name>.js?v=1">` |
| 4. Data / API | If the feature stores anything, add one endpoint. Prefer an existing store if it fits. | `functions/api/<name>.js` plus `data/<name>.json` if JSON-backed |
| 5. Nav entry | Add one entry to the hub (`index.html`) or the games page (`games.html`), as fits. There is no nav config file. Do not add a new hub widget unless the feature needs one. | `index.html` / `games.html` |
| 6. Parity row | Add one row to `parity-sheet.md` (page, script, data read, data written, endpoints, how to check). | `parity-sheet.md` |
| 7. Test | Test it against a **copy** of the real data on the branch preview, and add or extend a test in `tests/` (`node:test`, run with `npm test`). Record a fixture for any new endpoint. If the page's scripts join the SW precache, bump the cache name in `sw.js` and update the cache pins in the tests. | Branch preview + `tests/` |

Naming rule: the page, script and endpoint share one name (`date-ratings`, `date-ratings.js`, `api/date-ratings`). Anyone can find all of a feature from its name.

---

## 3. Where shared code lives

- **Foundation-owned (use, do not edit in a feature PR):** the app shell and routing (`app-shell.html`, `site-frame.js`, `site-shell.js`, `site-shell-guard.js`), display preferences (`site-theme.js`), `dialog.js`, `last-known.js`, `request-cache.js`, `format-time.js`, `sw.js` and the shared styles (`assets/css/theme.css`, `site-theme.css`, `site-polish.css`, `site-bundle.css`) — Slice 1. Plus `avatar.js`, `back-to-top.js`, `motion.js`, `install-prompt.js`, `presence.js`, `together.js`, `surprises.js`, `reactions.js`, `stickers-overlay.js`, `special-dates.js`, `site-reminders.js`, `playful.js`, `emoji-rain.js`, `ui-bouncy-balls.js` — Slice 2.
- **Shared helpers you can call from a feature script:**
  - `window.siteDialog` — `alert` / `confirm` / `prompt` / `choice` (`dialog.js`).
  - `window.ChloeLastKnown` — `read` / `write` / `fetchShared` / `loadJson`, `charlotte-last-known:` prefix (`last-known.js`).
  - `window.requestCache` — cached fetches; TTLs: profile 5m, bathroom 30s, preferences 5m, calendar 2m, notes 1m, default 30s (`request-cache.js`).
  - `formatTime12h` / `formatDateTime12h` — en-AU day-first dates (`format-time.js`).
  - `site-theme.js` — display preferences only (text size, reduced motion, compact layout, reactions, presence), synced to localStorage and `/api/question-room?view=preferences`.
- **Feature code:** lives in that feature's own script and endpoint. It does not reach into another feature's script.
- **Used by two or more features:** if a second feature needs the same helper, make it a shared module — a new file in `assets/js/`, loaded from the `avatar.js` injection list (top-level pages) or from the page directly — and have both use it. Do not copy it, and do not import one feature's script from another.
- **Data helpers:** there is **no** shared read/write helper for the JSON stores. Each endpoint inlines the same GitHub-contents pattern — copy it from `functions/api/journal.js`, the clearest example: read `data/<name>.json` via `GET https://api.github.com/repos/{env.GITHUB_REPO}/contents/data/<name>.json?ref={env.GITHUB_BRANCH || 'main'}` with `env.GITHUB_TOKEN`, base64-decode it, and write it back with a PUT carrying the file SHA and a commit message; answer with a `jsonResponse` helper that sets `cache-control: no-store`. Do not write a second way to read the same store. (Extracting a shared helper is foundation work for a later slice, not a feature PR.)
- **Auth:** the JSON-backed endpoints do not check a session — they trust the author field in the request body (see `journal.js`) and the site login gates the pages, not the API. Copy that; do not invent a session check.

---

## 4. What not to do

- **No inline page logic.** No `<script>` blocks with behaviour, and no `onclick` handlers in the page file. Behaviour goes in the feature script.
- **No new themes, colours or layouts.** Use the shared styles. If a style is missing, request it from the foundation instead of adding local CSS that drifts.
- **No new data store without a reason.** Before adding a data file or table, write one line: why no existing store fits. Reuse is the default.
- **No changing existing endpoints or stored shapes.** Add a field only if old code ignores unknown fields, and test the round-trip with the old build.
- **No dropping or rewriting data.** No cleanup scripts, no renames, no "tidy up" migrations.
- **No new dependencies** for small things. Check page weight before and after: it should not grow noticeably.
- **No feature that skips the parity row.** If it is not on the sheet, it is not done.

---

## 5. Worked example: "Date ratings"

**The feature:** after a date, either partner gives it 1 to 5 stars and a short note. A page lists past ratings.

**Reason for a new store:** none of the existing data files (`journal`, `timeline`, `wishlist`, etc.) holds per-date ratings, so one new data file, `date-ratings`, is justified. If the feature could live inside `timeline` without changing its shape, use that instead.

### Step 1: Route
Create `date-ratings.html` at the repo root with the shell-guard script in `<head>`. There is nothing to register — the file is the route, and the guard + shell handle the rest.

### Step 2: Page (markup only)
```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Date ratings</title>
<script src="assets/js/site-shell-guard.js"></script>
</head>
<body>
<main>
<h1>Date ratings</h1>
<form id="rating-form">
<input name="title" placeholder="What was the date?" required>
<select name="stars"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select>
<input name="note" placeholder="A short note">
<button type="submit">Save</button>
</form>
<ul id="rating-list"></ul>
</main>
<script src="assets/js/date-ratings.js?v=1"></script>
</body>
</html>
```

### Step 3: Script (all behaviour)
```js
// assets/js/date-ratings.js
const list = document.querySelector('#rating-list');
const form = document.querySelector('#rating-form');

async function load() {
const res = await fetch('/api/date-ratings');
const items = await res.json();
list.replaceChildren(...items.map(render));
}

function render(r) {
const li = document.createElement('li');
li.textContent = `${r.title}: ${r.stars}/5 ${r.note || ''}`;
return li;
}

form.addEventListener('submit', async (e) => {
e.preventDefault();
const body = Object.fromEntries(new FormData(form));
await fetch('/api/date-ratings', {
method: 'POST',
headers: {'Content-Type': 'application/json'},
body: JSON.stringify(body),
});
form.reset();
load();
});

load();
```

### Step 4: API and data
```js
// functions/api/date-ratings.js
// JSON-backed endpoint. Copy the GitHub-contents pattern from
// functions/api/journal.js — there is no shared data helper.
const STORE_PATH = 'data/date-ratings.json';

function jsonResponse(data, status = 200) {
return new Response(JSON.stringify(data), {
status,
headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
});
}

function githubHeaders(token) {
const headers = { 'Accept': 'application/vnd.github.v3+json', 'User-Agent': 'cf-pages-date-ratings' };
if (token) headers['Authorization'] = `Bearer ${token}`;
return headers;
}

async function readItems(env) {
const branch = env.GITHUB_BRANCH || 'main';
const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${STORE_PATH}?ref=${branch}`, { headers: githubHeaders(env.GITHUB_TOKEN) });
if (res.status === 404) return { items: [], sha: null };
const json = await res.json();
return { items: JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(json.content.replace(/\s/g, '')), c => c.charCodeAt(0)))) || [], sha: json.sha };
}

async function writeItems(env, items, sha) {
const body = { message: 'Add date rating', content: btoa(new TextEncoder().encode(JSON.stringify(items, null, 2)).reduce((s, b) => s + String.fromCharCode(b), '')), ...(sha ? { sha } : {}) };
await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${STORE_PATH}`, { method: 'PUT', headers: githubHeaders(env.GITHUB_TOKEN), body: JSON.stringify(body) });
}

export async function onRequestGet({ env }) {
const { items } = await readItems(env);
return jsonResponse(items);
}

export async function onRequestPost({ request, env }) {
const { title, stars, note } = await request.json();
if (!title || !(stars >= 1 && stars <= 5)) {
return jsonResponse({ error: 'Bad request' }, 400);
}
const { items, sha } = await readItems(env);
items.push({ title, stars: Number(stars), note: note || '', at: new Date().toISOString() });
await writeItems(env, items, sha);
return jsonResponse({ ok: true });
}
```
Auth: none per endpoint — like the other JSON-backed endpoints, this trusts the caller and the site login gates the page. Do not add a session check.

### Step 5: Nav entry
Add "Date ratings" as a row on the hub (`index.html`). No hub widget.

### Step 6: Parity row
| Page | What it does | Data it reads | Data it writes | API endpoints it calls | How to check it behaves the same |
|---|---|---|---|---|---|
| date-ratings | Rate past dates 1 to 5 with a note | `date-ratings` | `date-ratings` | `date-ratings` | ☐ Add a rating; it appears on reload and for the partner. Bad input is rejected. |

Add a matching row for the `date-ratings` script.

### Step 7: Test
1. Run on the branch preview against a copy of the real data.
2. Add a rating on one device; check it on a second device.
3. Send a bad payload (stars 9, empty title) and confirm a 400.
4. Confirm no other data file changed.
5. Record the GET and POST as fixtures.
6. Add or extend a test in `tests/` (`node:test`, run with `npm test`).

**Definition of done:** the page loads with no console errors, the data round-trips, the parity row is ticked, and the nav entry works.

---

## 6. Quick checklist (copy into the PR)

- [ ] One page, one script, one endpoint (if needed), all named alike
- [ ] No inline logic, no new theme or layout
- [ ] Existing store reused, or one line explaining the new one
- [ ] No existing endpoint or data shape changed
- [ ] Nav entry added
- [ ] Parity rows added
- [ ] Tested on the branch preview with a copy of real data; fixtures recorded
- [ ] Page weight no worse
