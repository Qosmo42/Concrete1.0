import { resolveActor } from './_gallery-auth.js';

// Shared whiteboard — one board Alex and Chloe both draw on.
// Strokes live in Cloudflare D1 (table `whiteboard`, binding
// WHITEBOARD_DB) — one row for the whole board, version-checked so
// two people saving at once cannot overwrite each other. When the
// binding is absent (previews), the board falls back to the GitHub
// file data/whiteboard.json, which no longer exists in the repo, so
// a preview board simply starts empty.
//
// A stroke is { id, author, color, size, eraser, points, createdAt }.
// Points are normalised 0–1 so the same drawing renders the same on
// any screen size. Size is a fraction of the board width, for the
// same reason. Only the last MAX_STROKES strokes are kept so the
// board stays small. Clients poll GET every couple of seconds.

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
    'User-Agent': 'cf-pages-whiteboard'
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

function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' || value === 'dev' ? value : 'Unknown';
}

const STORE_PATH = 'data/whiteboard.json';
export const MAX_STROKES = 500;
const MAX_POINTS_PER_STROKE = 2000;
const DEFAULT_COLOR = '#143f5f';
const DEFAULT_SIZE = 0.009;
const MIN_SIZE = 0.002;
const MAX_SIZE = 0.03;

// Clamp one normalised coordinate into 0–1, rounded so the stored
// data stays short. Non-numbers become 0.
export function normalizeCoordinate(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const clamped = Math.min(1, Math.max(0, n));
  return Math.round(clamped * 10000) / 10000;
}

// Normalise a list of points to [[x, y], ...] with both coordinates
// in 0–1. Accepts [x, y] pairs or { x, y } objects, drops anything
// that is not a usable point, and caps the length so one wild stroke
// cannot blow up the store.
export function normalizeStrokePoints(points) {
  const list = Array.isArray(points) ? points : [];
  const out = [];
  for (const p of list) {
    if (out.length >= MAX_POINTS_PER_STROKE) break;
    let x;
    let y;
    if (Array.isArray(p)) {
      [x, y] = p;
    } else if (p && typeof p === 'object') {
      x = p.x;
      y = p.y;
    } else {
      continue;
    }
    if (x === null || x === undefined || y === null || y === undefined) continue;
    const nx = Number(x);
    const ny = Number(y);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
    out.push([normalizeCoordinate(nx), normalizeCoordinate(ny)]);
  }
  return out;
}

// Only a #rrggbb colour is stored; anything else falls back to the
// default navy so a bad value never breaks rendering.
export function normalizeColor(value) {
  const raw = String(value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw.toLowerCase() : DEFAULT_COLOR;
}

// Size is a fraction of the board width, clamped to a sane range.
export function normalizeSize(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SIZE;
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, n));
}

// Build a stored stroke from a client-supplied one. Returns null when
// there is nothing drawable in it.
export function normalizeStroke(raw, author) {
  if (!raw || typeof raw !== 'object') return null;
  const points = normalizeStrokePoints(raw.points);
  if (!points.length) return null;
  return {
    id: newId(),
    author: normalizePerson(author),
    color: normalizeColor(raw.color),
    size: normalizeSize(raw.size),
    eraser: raw.eraser === true,
    points,
    createdAt: new Date().toISOString()
  };
}

// Keep only the newest strokes, oldest dropped first.
export function capStrokes(strokes, max = MAX_STROKES) {
  const list = Array.isArray(strokes) ? strokes : [];
  return list.length > max ? list.slice(list.length - max) : list.slice();
}

// A cleared board: no strokes, stamped with who cleared it and when.
export function applyClear(user) {
  return {
    strokes: [],
    clearedAt: new Date().toISOString(),
    clearedBy: normalizePerson(user)
  };
}

async function getStoreGitHub(context) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  if (!repo || !token) {
    throw new Error('Missing GITHUB_REPO or GITHUB_TOKEN');
  }
  const headers = githubHeaders(token);
  const url = `https://api.github.com/repos/${repo}/contents/${STORE_PATH}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(url, { headers });
  if (response.status === 404) {
    return { strokes: [], clearedAt: null, clearedBy: '', sha: null };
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
  return {
    strokes: Array.isArray(data.strokes) ? data.strokes : [],
    clearedAt: typeof data.clearedAt === 'string' ? data.clearedAt : null,
    clearedBy: typeof data.clearedBy === 'string' ? data.clearedBy : '',
    sha: json.sha
  };
}

async function saveStoreGitHub(context, store, message) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify({
    strokes: store.strokes,
    clearedAt: store.clearedAt,
    clearedBy: store.clearedBy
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
    // 409 means the file changed since we read it — almost always
    // because the other person saved a stroke a moment before us.
    // That is recoverable: re-read and try again, it is not a
    // failure of the stroke itself.
    if (response.status === 409) error.isConflict = true;
    throw error;
  }
  return json.content?.sha || null;
}

// --- D1 store (the proper home for the board) ---
//
// The whole board lives in one row of one table, so a poll reads
// exactly one row and a save writes exactly one row. Saves use the
// row's version number the same way the GitHub store used the file
// sha: a save only lands when the version is still the one we read,
// so two people saving at once cannot silently overwrite each other.

const D1_SELECT =
  'SELECT strokes, cleared_at, cleared_by, version FROM whiteboard WHERE id = 1';

function hasD1(context) {
  return Boolean(context.env && context.env.WHITEBOARD_DB);
}

async function ensureD1Table(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS whiteboard (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      strokes TEXT NOT NULL DEFAULT '[]',
      cleared_at TEXT,
      cleared_by TEXT NOT NULL DEFAULT '',
      version INTEGER NOT NULL DEFAULT 0
    )`
  ).run();
}

function parseD1Row(row) {
  let strokes = [];
  try {
    strokes = JSON.parse(row.strokes || '[]');
  } catch {
    strokes = [];
  }
  return {
    strokes: Array.isArray(strokes) ? strokes : [],
    clearedAt: typeof row.cleared_at === 'string' ? row.cleared_at : null,
    clearedBy: typeof row.cleared_by === 'string' ? row.cleared_by : '',
    version: Number(row.version) || 0
  };
}

async function getStoreD1(context) {
  const db = context.env.WHITEBOARD_DB;
  let row;
  try {
    row = await db.prepare(D1_SELECT).first();
  } catch (e) {
    // First use: the table does not exist yet.
    if (/no such table/i.test(e.message || '')) {
      await ensureD1Table(db);
      row = await db.prepare(D1_SELECT).first();
    } else {
      throw e;
    }
  }
  if (!row) {
    // First use: try the legacy GitHub file. It was removed from the
    // repo after the D1 move, so this finds nothing now — if GitHub
    // has nothing (or is not configured), the board starts empty.
    const seeded = await getStoreGitHub(context).catch(() => ({
      strokes: [], clearedAt: null, clearedBy: '', sha: null
    }));
    const strokes = Array.isArray(seeded.strokes) ? seeded.strokes : [];
    try {
      await db.prepare(
        'INSERT INTO whiteboard (id, strokes, cleared_at, cleared_by, version) VALUES (1, ?, ?, ?, 0)'
      ).bind(JSON.stringify(strokes), seeded.clearedAt, seeded.clearedBy || '').run();
    } catch {
      // Another request seeded the board a moment before us.
    }
    row = await db.prepare(D1_SELECT).first();
    if (!row) return { strokes, clearedAt: seeded.clearedAt, clearedBy: seeded.clearedBy || '', version: 0 };
  }
  return parseD1Row(row);
}

async function saveStoreD1(context, store) {
  const db = context.env.WHITEBOARD_DB;
  const res = await db.prepare(
    'UPDATE whiteboard SET strokes = ?, cleared_at = ?, cleared_by = ?, version = version + 1 WHERE id = 1 AND version = ?'
  ).bind(JSON.stringify(store.strokes), store.clearedAt, store.clearedBy, store.version).run();
  const changed = res && res.meta ? res.meta.changes : 0;
  if (!changed) {
    // The version moved since we read it — the other person's save
    // landed first. Same as a GitHub sha clash: re-read and retry.
    const error = new Error('Whiteboard changed while saving');
    error.isConflict = true;
    throw error;
  }
  return store.version + 1;
}

// The board's store: D1 when the binding is configured (production),
// the GitHub file otherwise (previews, which have no D1 binding).
async function getStore(context) {
  return hasD1(context) ? getStoreD1(context) : getStoreGitHub(context);
}

// Returns { sha, version }: the GitHub file sha, or the D1 row's new
// version number. Throws a conflict error when the board changed
// underneath us.
async function saveStore(context, store, message) {
  if (hasD1(context)) {
    const version = await saveStoreD1(context, store);
    return { sha: null, version };
  }
  const sha = await saveStoreGitHub(context, store, message);
  return { sha, version: null };
}

// A save that clashes with the other person's save is worth
// retrying, not dropping. Five tries with a growing pause is
// plenty: clashes are milliseconds apart, not seconds.
const MAX_SAVE_ATTEMPTS = 5;

function isConflictError(error) {
  return Boolean(error && error.isConflict);
}

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

export async function onRequestGet(context) {
  try {
    const { env } = context;
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      return jsonResponse({ strokes: [], clearedAt: null, clearedBy: '', error: 'Missing GitHub configuration' }, 500);
    }
    const store = await getStore(context);
    return jsonResponse({ strokes: store.strokes, clearedAt: store.clearedAt, clearedBy: store.clearedBy, sha: store.sha || null, version: typeof store.version === 'number' ? store.version : null });
  } catch (e) {
    return jsonResponse({ strokes: [], clearedAt: null, clearedBy: '', error: e.message }, 500);
  }
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      return jsonResponse({ error: 'Missing GITHUB_REPO or GITHUB_TOKEN' }, 500);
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

    const action = body.action || '';
    const user = await resolveActor(request, env, body.user);

    // Validate before the retry loop: a bad request is not a clash
    // and must not be retried. For 'add' the stroke is normalised
    // once, so a retry saves the exact same stroke, not a copy.
    if (action !== 'add' && action !== 'undo' && action !== 'clear') {
      return jsonResponse({ error: 'Unknown action', received: action }, 400);
    }
    // Clearing wipes the board for both of them, so the test login
    // may draw and undo its own strokes but may not clear.
    if (action === 'clear' && user === 'dev') {
      return jsonResponse({ error: 'The test login cannot clear the board' }, 403);
    }
    let stroke = null;
    if (action === 'add') {
      stroke = normalizeStroke(body.stroke, user);
      if (!stroke) {
        return jsonResponse({ error: 'Draw something first' }, 400);
      }
    }

    // Read, change, save — and when the save clashes with the other
    // person's save a moment earlier, read the fresh board and try
    // again instead of dropping the stroke.
    for (let attempt = 1; attempt <= MAX_SAVE_ATTEMPTS; attempt++) {
      const store = await getStore(context);
      let message = '';
      let result = {};

      if (action === 'add') {
        store.strokes = capStrokes([...store.strokes, stroke]);
        message = `Whiteboard stroke by ${stroke.author}`;
        result = { id: stroke.id, stroke };
      } else if (action === 'undo') {
        // Only your own last stroke is undone — never the other
        // person's drawing.
        let index = -1;
        for (let i = store.strokes.length - 1; i >= 0; i--) {
          if (store.strokes[i] && store.strokes[i].author === user) {
            index = i;
            break;
          }
        }
        if (index === -1) {
          return jsonResponse({ error: 'Nothing of yours to undo' }, 404);
        }
        const removed = store.strokes.splice(index, 1)[0];
        message = `Whiteboard undo by ${user}`;
        result = { id: removed.id };
      } else {
        // Clearing is shared: it wipes the board for both of them.
        const cleared = applyClear(user);
        store.strokes = cleared.strokes;
        store.clearedAt = cleared.clearedAt;
        store.clearedBy = cleared.clearedBy;
        message = `Whiteboard cleared by ${user}`;
        result = { clearedAt: store.clearedAt, clearedBy: store.clearedBy };
      }

      try {
        const saved = await saveStore(context, store, message);
        return jsonResponse({ ok: true, sha: saved.sha, version: saved.version, strokes: store.strokes, clearedAt: store.clearedAt, clearedBy: store.clearedBy, ...result });
      } catch (e) {
        if (isConflictError(e) && attempt < MAX_SAVE_ATTEMPTS) {
          await sleep(50 * attempt);
          continue;
        }
        if (isConflictError(e)) {
          // Still clashing after every retry: say so in plain words
          // instead of leaking GitHub's "sha does not match".
          return jsonResponse({ error: 'The board kept changing while saving — please try again' }, 500);
        }
        throw e;
      }
    }
  } catch (e) {
    return jsonResponse({ error: e.message || 'Internal server error' }, 500);
  }
}
