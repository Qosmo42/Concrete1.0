import { resolveActor } from './_gallery-auth.js';

// Our songs — songs we dedicate to each other: a title, an artist,
// and a line about why the song sounds like us. Stored in
// data/our-songs.json on GitHub, the same way the bucket list is
// stored (see functions/api/bucket-list.js). Writes are
// read-modify-write against the GitHub file, so a save retries
// (re-reading first) when someone else saved in the same moment.
// Identity comes from the request body, like every other
// GitHub-JSON endpoint on this site — there is no real auth, so
// "only the dedicator can remove one" is enforced against the
// name the caller sends, not a verified login. The store file
// itself is public (the repo is public and Pages serves data/),
// the same as the bucket list and wishlist stores.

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
    'User-Agent': 'cf-pages-our-songs'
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

function newId() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Slice by code point, so an emoji at the limit is dropped whole
// instead of being cut in half into a replacement character.
function truncate(value, max) {
  const chars = [...String(value || '')];
  return chars.length <= max ? chars.join('') : chars.slice(0, max).join('');
}

function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' || value === 'dev' ? value : 'Unknown';
}

function cleanText(value, max) {
  return truncate(String(value || '').trim(), max || 200);
}

export const MAX_SONGS = 100;
export const MAX_TITLE = 120;
export const MAX_ARTIST = 120;
export const MAX_NOTE = 200;

// Would trimming and truncating change this value? An over-long
// stored value is hand damage, not something to quietly shorten
// and save back — see normalizeSong.
function truncates(value, max) {
  return [...String(value || '').trim()].length > max;
}

export function normalizeSong(value) {
  if (!value || typeof value !== 'object') return null;
  if (typeof value.id !== 'string' || !value.id) return null;
  const from = normalizePerson(value.from);
  if (from === 'Unknown') return null;
  if (typeof value.title !== 'string') return null;
  if (truncates(value.title, MAX_TITLE)) return null;
  const title = cleanText(value.title, MAX_TITLE);
  if (!title) return null;
  if (typeof value.artist !== 'string') return null;
  if (truncates(value.artist, MAX_ARTIST)) return null;
  const artist = cleanText(value.artist, MAX_ARTIST);
  if (!artist) return null;
  if (typeof value.note === 'string' && truncates(value.note, MAX_NOTE)) return null;
  const note = typeof value.note === 'string' ? cleanText(value.note, MAX_NOTE) : '';
  return {
    id: value.id,
    title,
    artist,
    note,
    from,
    // A missing or non-string date stays empty — the client shows
    // it as undated. Stamping "now" here would make a hand-edited
    // song without a date look newest on every read, and the next
    // write would save that invented date for good.
    at: typeof value.at === 'string' ? value.at : ''
  };
}

export function normalizeStore(data) {
  const rawSongs = Array.isArray(data.songs) ? data.songs : [];
  const songs = rawSongs.map(normalizeSong).filter(Boolean);
  // A song that fails validation is not silently dropped: the
  // next save would erase it for good, so fail loudly instead.
  if (songs.length !== rawSongs.length) {
    throw new Error(`${STORE_PATH} has ${rawSongs.length - songs.length} song(s) that could not be read — fix the file instead of saving over it`);
  }
  // One song per id — a duplicate id is hand damage, not a
  // second song, so fail loudly too.
  const seen = new Set();
  for (const song of songs) {
    if (seen.has(song.id)) {
      throw new Error(`${STORE_PATH} has two songs with the id ${song.id} — fix the file instead of saving over it`);
    }
    seen.add(song.id);
  }
  return { songs };
}

const STORE_PATH = 'data/our-songs.json';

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
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  if (!repo || !token) {
    throw new Error('Missing GITHUB_REPO or GITHUB_TOKEN');
  }
  const headers = githubHeaders(token);
  const url = `https://api.github.com/repos/${repo}/contents/${STORE_PATH}?ref=${encodeURIComponent(branch)}`;
  // No-cache: GitHub's contents API can hand back a cached copy
  // right after a PUT, and a stale sha would fail the next write
  // as a conflict even though nothing else changed.
  const response = await fetch(url, { headers: { ...headers, 'cache-control': 'no-cache' } });
  if (response.status === 404) {
    // A 404 also comes back when the token cannot see the repo or
    // the branch is wrong — not only when the file is missing — so
    // log it rather than silently starting from empty.
    console.warn(`our-songs: ${STORE_PATH} not found on ${branch} — starting empty; check the repo, token and branch if the list should not be empty`);
    // No store file yet — start empty. It is only saved when the
    // first dedication lands, so a read alone never creates it.
    return { songs: [], sha: null };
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
  // would let the next save wipe the dedications.
  if (!data || typeof data !== 'object' || !Array.isArray(data.songs)) {
    throw new Error(`${STORE_PATH} is damaged — it has no songs list`);
  }
  return { ...normalizeStore(data), sha: json.sha };
}

async function saveStore(context, store, message) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify({
    songs: store.songs
  }, null, 2));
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

// Collapse whitespace for commit messages: a title can carry
// newlines when it arrives over the API, and a commit message
// should stay on one line.
function oneLine(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

// Apply one action to an already-read store. Throws fail() errors
// for bad input; returns the commit message and result. `actor` is
// the resolved caller — a dev dedication is stored under 'dev', and
// only the dedicator can remove a song, so dev can only remove its own.
function applyAction(store, body, actor) {
  const action = body.action || '';

  // Either person can dedicate a song to the other.
  if (action === 'add') {
    const by = actor;
    if (by === 'Unknown') fail(400, 'A known person is required');
    const song = normalizeSong({
      id: newId(),
      title: body.title,
      artist: body.artist,
      note: body.note,
      from: by,
      at: new Date().toISOString()
    });
    if (!song) fail(400, 'A song needs a title and an artist');
    if (store.songs.length >= MAX_SONGS) {
      fail(400, `There are already ${MAX_SONGS} songs — that is the limit for now`);
    }
    store.songs.push(song);
    return { message: `Our songs: ${by} dedicated "${oneLine(song.title)}"`, result: { id: song.id, song }, changed: true };
  }

  // Only the person who dedicated a song can remove it.
  if (action === 'remove') {
    const by = actor;
    if (by === 'Unknown') fail(400, 'A known person is required');
    const song = store.songs.find(s => s && s.id === body.id);
    if (!song) fail(404, 'Song not found');
    if (song.from !== by) fail(400, 'Only the person who dedicated it can remove it');
    store.songs = store.songs.filter(s => s.id !== song.id);
    return { message: `Our songs: ${by} removed "${oneLine(song.title)}"`, result: { id: song.id }, changed: true };
  }

  fail(400, 'Unknown action');
}

export async function onRequestGet(context) {
  try {
    const { env } = context;
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      return jsonResponse({
        songs: [],
        error: 'The songs could not load right now'
      }, 500);
    }
    const store = await getStore(context);
    return jsonResponse({ songs: store.songs, sha: store.sha });
  } catch (e) {
    console.error('our-songs GET failed:', e);
    return jsonResponse({
      songs: [],
      error: 'The songs could not load right now'
    }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      return jsonResponse({ error: 'Could not save — please try again' }, 500);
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

    // Read-modify-write against GitHub: if someone else saved in
    // between, our write is rejected as stale. Re-read and re-apply
    // (up to three tries) instead of failing — retrying only the PUT
    // would erase the other person's save.
    for (let attempt = 1; attempt <= 3; attempt++) {
      const store = await getStore(context);
      const actor = await resolveActor(request, env, body.by);
      const outcome = applyAction(store, body, actor);
      try {
        const sha = await saveStore(context, store, outcome.message);
        return jsonResponse({
          ok: true,
          songs: store.songs,
          sha,
          ...outcome.result
        });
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
    // Three clashes in a row means someone else really did save at
    // the same moment — say so, instead of a generic failure.
    if (e.status === 409) return jsonResponse({ error: 'Someone saved at the same moment — please try again' }, 409);
    console.error('our-songs POST failed:', e);
    return jsonResponse({ error: 'Could not save — please try again' }, 500);
  }
}
