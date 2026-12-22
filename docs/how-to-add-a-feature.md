# How to Add a Feature to the Rebuilt Site

One feature = one page + one script + (optionally) one API endpoint + one nav entry + one parity row + one test. Nothing else. If your feature needs more than that, stop and ask why.

> All placeholders in this guide were resolved on 2026-12-15 from the code on main — this guide is final.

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
| 1. Route | There is no router to register in. Create the page file and link it from the hub. Pages are plain `.html` files; the app shell (`app-shell.html` + `assets/js/site-shell.js`) loads them in its frame. | Page file in the repo root, e.g. `date-ratings.html`; link in `index.html` |
| 2. Page | Create the page file with markup only: structure, headings, placeholders. **No logic.** | Repo root, named `my-feature.html` |
| 3. Script | Create one script with all behaviour, named after the page. The page loads only this script (as `type="module"`) plus the shared shell scripts. | `assets/js/my-feature.js` |
| 4. Data / API | If the feature stores anything, add one endpoint. Prefer an existing store if it fits. | `functions/api/my-feature.js` plus data file if needed |
| 5. Nav entry | Add one entry to the nav or hub list. Do not add a new hub widget unless the feature needs one. | `index.html` hub list |
| 6. Parity row | Add one row to `parity-sheet.md` (page, script, data read, data written, endpoints, how to check). | Parity sheet |
| 7. Test | Test it on the branch preview against a **copy** of the real data. Record a fixture for any new endpoint. | Branch preview (e.g. `idea/<name>`) |

Naming rule: the page, script and endpoint share one name (`date-ratings`, `date-ratings.js`, `api/date-ratings`). Anyone can find all of a feature from its name.

Do not add the new page or its script to the service worker precache list (`sw.js`). That list is shell assets only — the hub, the shell scripts and the shared stylesheet. Feature pages and scripts are fetched on demand.

Version queries are load-bearing: shared scripts are loaded with `?v=N` (for example `site-shell-guard.js?v=2`). When you change a shared script, bump its number everywhere it is loaded, and keep the `sw.js` precache queries in sync, or one side keeps serving the old file.

---

## 3. Where shared code lives

- **Foundation-owned (use, do not edit in a feature PR):** app shell, `site-frame`, `site-shell`, `site-shell-guard`, `site-theme`, `dialog`, `back-to-top`, `motion`, `request-cache`, `format-time`, `install-prompt`, `avatar`, and the shared styles and components. All of these exist as files under `assets/js/` (and `assets/css/` for the styles).
- **Feature code:** lives in that feature's own script and endpoint. It does not reach into another feature's script.
- **Used by two or more features:** if a second feature needs the same helper, put it in `assets/js/` as its own file and import it from both, with a version query — for example `import { askStickerStyle } from './photo-stickers.js?v=4';`. Do not copy it, and do not import one feature's script from another.
- **Data helpers:** there is no shared read/write helper. Every endpoint carries its own copy of the GitHub save code. Copy `getStore` and `saveStore` from `functions/api/bucket-list.js` into your endpoint unchanged — `getStore` reads the data file through the GitHub contents API and returns the items plus the file's `sha`; `saveStore` writes it back with that `sha` and retries on a version clash. Do not write a second way to read the same store.
- **Auth:** the GitHub-backed endpoints do not check the site login themselves — the page login gate is the only protection, and a caller name in the request body is taken on trust. If your feature must verify who is calling, use `getGalleryUser` and `sameOrigin` from `./_gallery-auth.js`, the way `functions/api/shared-accounts.js` does.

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

No registration. Create `date-ratings.html` and link it from the hub list in `index.html`. The shell picks it up from the link.

### Step 2: Page (markup only)
```html
<main>
<h1>Date ratings</h1>
<form id="rating-form">
<input name="title" placeholder="What was the date?" required>
<select name="stars"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select>
<input name="note" placeholder="A short note">
<button type="submit">Save</button>
</form>
<ul id="rating-list"></ul>
<script type="module" src="/assets/js/date-ratings.js"></script>
</main>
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
// getStore and saveStore are copied verbatim from functions/api/bucket-list.js.
// There is no shared data helper — every endpoint carries its own copy.

export async function onRequestGet(context) {
const store = await getStore(context);
return Response.json(store.items ?? []);
}

export async function onRequestPost(context) {
const { title, stars, note } = await context.request.json();
if (!title || !(stars >= 1 && stars <= 5)) {
return new Response('Bad request', { status: 400 });
}
const store = await getStore(context);
const items = store.items ?? [];
items.push({ title, stars: Number(stars), note: note || '', at: new Date().toISOString() });
await saveStore(context, { items }, 'Add date rating');
return Response.json({ ok: true });
}
```

### Step 5: Nav entry
Add "Date ratings" to the hub list in `index.html`, under the dates group. No hub widget.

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
- [ ] Claude review: before calling the feature done, have Claude check it over (fresh chat on the bot account, code pasted as text) and fix what it finds
- [ ] Page weight no worse
