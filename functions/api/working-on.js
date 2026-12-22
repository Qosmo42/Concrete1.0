// Working on — the board of things currently being tested, each with
// its test link, so Chloe can try what Alex is building before
// it goes live. Stored in data/working-on.json on GitHub, the same
// way the bucket list is stored (see functions/api/bucket-list.js).
// Writes are read-modify-write against the GitHub file, so a save
// retries (re-reading first) when someone else saved in the same
// moment.
//
// Entries are added by Muse, not from this page: whenever Muse hands
// Alex a preview link, Muse also adds the entry to
// data/working-on.json, so it shows up here. This endpoint only
// serves the list and lets Alex remove an entry or mark it done —
// there is deliberately no add action and no add form.
//
// Muse: when adding entries, pull first and edit the committed file
// (or write through this API) — never commit a whole-file rewrite
// from a stale checkout, or Alex's removals and done-marks are lost.
//
// Identity is a soft guard, not real auth: `by` comes from the
// request body and the client takes it from localStorage, so anyone
// who can reach this endpoint can claim to be Alex. That is how the
// whole site works (Alex, 2026-12-16: no real auth) — the check
// here only stops the wrong signed-in account changing the board
// by accident. Do not build auth on top of it.

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store'
    }
  });
}

function githubHeaders(token) {
  const headers = {
    'Accept': 'application/vnd.github.v3+json',
    'User-Agent': 'cf-pages-working-on'
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function decodeContent(content) {
  const binary = atob((content || '').replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeContent(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

// The one GitHub config check, used by GET, POST and getStore.
function requireGitHubConfig(env) {
  if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
    throw new Error('Missing GITHUB_REPO or GITHUB_TOKEN');
  }
}

// Over-length values are rejected, not cut: silently shortening a
// title or a link would save something nobody wrote. Returns the
// trimmed text, '' when there is nothing, or null when it is too long.
function cleanText(value, max) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  if ([...text].length > max) return null;
  return text;
}

function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' ? value : 'Unknown';
}

const STATUSES = ['testing', 'done'];

// A test link has to be a real http(s) link — every entry on this
// board exists so someone can tap it and try the thing. A URL over
// 500 characters is rejected outright: cutting it would leave a
// different, still-valid URL pointing somewhere wrong.
function cleanTestUrl(value) {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!url || url.length > 500) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  return url;
}

function normalizeEntry(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const title = cleanText(value.title, 120);
  if (!title) return null;
  const description = cleanText(value.description, 300);
  if (description === null) return null;
  const testUrl = cleanTestUrl(value.testUrl);
  if (!testUrl) return null;
  const status = STATUSES.includes(value.status) ? value.status : null;
  if (!status) return null;
  // A missing id or addedAt fails loudly: inventing one on read
  // would give the browser an id the next save cannot find, and a
  // date that jumps to the top of the list and gets saved as real.
  if (typeof value.id !== 'string' || !value.id) return null;
  if (typeof value.addedAt !== 'string' || !value.addedAt || Number.isNaN(Date.parse(value.addedAt))) return null;
  // Unknown fields survive: Muse may add a PR link, notes or a
  // branch name, and Alex's next save must not erase them.
  return {
    ...value,
    id: value.id,
    title,
    description,
    testUrl,
    status,
    addedAt: value.addedAt
  };
}

export function normalizeStore(data) {
  const rawEntries = Array.isArray(data.entries) ? data.entries : [];
  const entries = rawEntries.map(normalizeEntry).filter(Boolean);
  // An entry that fails validation is not silently dropped: the
  // next save would erase it for good, so fail loudly instead.
  if (entries.length !== rawEntries.length) {
    throw new Error(`${STORE_PATH} has ${rawEntries.length - entries.length} entr${rawEntries.length - entries.length === 1 ? 'y' : 'ies'} that could not be read — fix the file instead of saving over it`);
  }
  // One entry per id — a duplicate id is hand damage, not a second
  // entry, so fail loudly too.
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.id)) {
      throw new Error(`${STORE_PATH} has two entries with the id ${entry.id} — fix the file instead of saving over it`);
    }
    seen.add(entry.id);
  }
  return { entries };
}

const STORE_PATH = 'data/working-on.json';

// An expected client error: bad input, or something that is not
// there. The handler returns its status and message as-is.
function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  error.expected = true;
  throw error;
}

async function getStore(context) {
  const { env } = context;
  requireGitHubConfig(env);
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const headers = githubHeaders(token);
  const url = `https://api.github.com/repos/${repo}/contents/${STORE_PATH}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(url, { headers, cache: 'no-store' });
  if (response.status === 404) {
    // No store file yet — start empty. A 404 can also mean the repo
    // or branch is wrong or the token is under-scoped, so log it
    // loudly instead of silently treating it as "no file yet".
    console.warn(`working-on: GitHub returned 404 for ${STORE_PATH} — treating as missing file; check the repo, branch and token if this was not expected`);
    return { entries: [], sha: null };
  }
  if (!response.ok) {
    throw new Error(`GitHub read failed (${response.status})`);
  }
  const json = await response.json();
  if (typeof json.content !== 'string') {
    throw new Error(`Invalid ${STORE_PATH} from GitHub`);
  }
  let data;
  try {
    data = JSON.parse(decodeContent(json.content));
  } catch {
    throw new Error(`Could not parse ${STORE_PATH}`);
  }
  // A damaged file must fail loudly: silently treating it as empty
  // would let the next save wipe the board.
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) {
    throw new Error(`${STORE_PATH} is damaged — it has no entries list`);
  }
  return { ...normalizeStore(data), sha: json.sha };
}

async function saveStore(context, store, message) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify({ entries: store.entries }, null, 2));
  const putBody = { message, content, branch };
  if (store.sha) putBody.sha = store.sha;
  const response = await fetch(
    `https://api.github.com/repos/${repo}/contents/${STORE_PATH}`,
    {
      method: 'PUT',
      headers: { ...githubHeaders(token), 'content-type': 'application/json' },
      body: JSON.stringify(putBody)
    }
  );
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(json.message || 'GitHub API error');
    error.status = response.status;
    throw error;
  }
  return json.content?.sha || null;
}

// Validate the whole POST body before any GitHub read, so a flood
// of fake POSTs costs nothing from the shared token's rate limit.
function validatePostBody(body) {
  const by = normalizePerson(body.by);
  if (by !== 'Alex') fail(403, 'Only Alex can change this list');
  const action = body.action || '';
  if (action !== 'remove' && action !== 'set-status') fail(400, 'Unknown action');
  if (typeof body.id !== 'string' || !body.id) fail(400, 'Pick an entry first');
  if (action === 'set-status' && !STATUSES.includes(body.status)) fail(400, 'Pick Testing or Done');
}

// Apply one action to an already-read store. Throws fail() errors
// for bad input; returns the commit message and result.
function applyAction(store, body) {
  const action = body.action || '';

  // Only Alex changes this board — Chloe only views it, and
  // entries are added by Muse committing to the store file.
  const by = normalizePerson(body.by);
  if (by !== 'Alex') fail(403, 'Only Alex can change this list');

  if (action === 'remove') {
    const index = store.entries.findIndex(e => e && e.id === body.id);
    if (index === -1) fail(404, 'That entry is not on the board any more');
    const removed = store.entries.splice(index, 1)[0];
    return { message: `Working on: remove ${removed.title}`, result: { id: removed.id }, changed: true };
  }

  if (action === 'set-status') {
    const entry = store.entries.find(e => e && e.id === body.id);
    if (!entry) fail(404, 'That entry is not on the board any more');
    if (!STATUSES.includes(body.status)) fail(400, 'Pick Testing or Done');
    if (entry.status === body.status) {
      // Already there — nothing to save, so no commit lands.
      return { message: '', result: { id: entry.id, status: entry.status }, changed: false };
    }
    entry.status = body.status;
    const done = body.status === 'done' ? 'done' : 'back to testing';
    return { message: `Working on: mark ${entry.title} ${done}`, result: { id: entry.id, status: entry.status }, changed: true };
  }

  fail(400, 'Unknown action');
}

export async function onRequestGet(context) {
  try {
    requireGitHubConfig(context.env);
    const store = await getStore(context);
    return jsonResponse({ entries: store.entries });
  } catch (e) {
    console.error('working-on GET failed:', e);
    return jsonResponse({ entries: [], error: 'The list could not load right now' }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    requireGitHubConfig(env);
    // A cross-site form can send a text/plain body without a
    // preflight, and request.json() would still parse it — only
    // real JSON posts are accepted.
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ error: 'Invalid request body' }, 400);
    }
    validatePostBody(body);

    // Read-modify-write against GitHub: if someone else saved in
    // between, our write is rejected as stale. Re-read and re-apply
    // (up to three tries) instead of failing — retrying only the PUT
    // would erase the other person's save.
    for (let attempt = 1; attempt <= 3; attempt++) {
      const store = await getStore(context);
      let outcome;
      try {
        outcome = applyAction(store, body);
      } catch (e) {
        // Remove is idempotent under a race: if a retry re-reads
        // after another save already removed the entry, the outcome
        // the user wanted is already true.
        if (e.expected && e.status === 404 && body.action === 'remove' && attempt > 1) {
          return jsonResponse({ ok: true, entries: store.entries, id: body.id });
        }
        throw e;
      }
      if (!outcome.changed) {
        // Nothing to save — the entry was already in that state.
        return jsonResponse({ ok: true, entries: store.entries, ...outcome.result });
      }
      try {
        await saveStore(context, store, outcome.message);
        return jsonResponse({ ok: true, entries: store.entries, ...outcome.result });
      } catch (e) {
        const conflict = e.status === 409 || (e.status === 422 && !store.sha);
        if (!conflict || attempt === 3) throw e;
        await new Promise(resolve => setTimeout(resolve, 500 * attempt));
      }
    }
    // Unreachable: the loop either returns or throws.
    return jsonResponse({ error: 'Could not save — please try again' }, 500);
  } catch (e) {
    if (e.expected) return jsonResponse({ error: e.message }, e.status);
    console.error('working-on POST failed:', e);
    return jsonResponse({ error: 'Could not save — please try again' }, 500);
  }
}
