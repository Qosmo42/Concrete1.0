import { resolveActor } from './_gallery-auth.js';

// Wish upon a star — wishes Alex and Chloe make for each other.
// Stored in data/wishes.json on GitHub, the same way the bucket list
// is stored (see functions/api/bucket-list.js). Each wish becomes a
// star in a shared night sky: tap a star to read the wish, and the
// other person can mark it granted — the star turns gold.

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
    'User-Agent': 'cf-pages-wishes'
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

// Keep wishes tidy: text is required, trimmed, and capped so one long
// paste cannot blow up the store.
function cleanText(value) {
  return String(value || '').trim().slice(0, 200);
}

// Deterministic star position for a wish id, so a star never jumps
// between loads. Same hash as assets/js/wishes.js — keep them in sync.
// x: 4–96%, y: 6–88% of the sky.
export function starPosition(id) {
  let hash = 2166136261;
  const text = String(id || '');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash >>>= 0;
  const x = Math.round((4 + (hash % 9200) / 100) * 10) / 10;
  const y = Math.round((6 + ((hash >>> 8) % 8200) / 100) * 10) / 10;
  return { x, y };
}

function clampPosition(value, low, high) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(high, Math.max(low, n));
}

function normalizeItem(value) {
  if (!value || typeof value !== 'object') return null;
  const text = cleanText(value.text);
  if (!text) return null;
  const id = typeof value.id === 'string' && value.id ? value.id : newId();
  const pos = starPosition(id);
  return {
    id,
    text,
    addedBy: normalizePerson(value.addedBy),
    addedAt: typeof value.addedAt === 'string' ? value.addedAt : new Date().toISOString(),
    x: clampPosition(value.x, 4, 96) ?? pos.x,
    y: clampPosition(value.y, 6, 88) ?? pos.y,
    granted: value.granted === true,
    grantedAt: typeof value.grantedAt === 'string' ? value.grantedAt : null,
    grantedBy: normalizePerson(value.grantedBy)
  };
}

const STORE_PATH = 'data/wishes.json';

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
  const response = await fetch(url, { headers });
  if (response.status === 404) {
    return { items: [], sha: null };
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
  const items = Array.isArray(data.items) ? data.items.map(normalizeItem).filter(Boolean) : [];
  return { items, sha: json.sha };
}

async function saveStore(context, store, message) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify({ items: store.items }, null, 2));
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
    throw new Error(json.message || 'GitHub API error');
  }
  return json.content?.sha || null;
}

export async function onRequestGet(context) {
  try {
    const { env } = context;
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      return jsonResponse({ items: [], error: 'Missing GitHub configuration' }, 500);
    }
    const store = await getStore(context);
    return jsonResponse({ items: store.items, sha: store.sha });
  } catch (e) {
    return jsonResponse({ items: [], error: e.message }, 500);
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

    const store = await getStore(context);
    const action = body.action || '';
    let message = '';
    let result = {};

    if (action === 'add') {
      const text = cleanText(body.text);
      if (!text) {
        return jsonResponse({ error: 'Make a wish first' }, 400);
      }
      const id = newId();
      const pos = starPosition(id);
      const item = {
        id,
        text,
        addedBy: await resolveActor(request, env, body.addedBy),
        addedAt: new Date().toISOString(),
        x: pos.x,
        y: pos.y,
        granted: false,
        grantedAt: null,
        grantedBy: 'Unknown'
      };
      store.items.push(item);
      message = `Wish upon a star: ${text}`;
      result = { id: item.id, item };
    } else if (action === 'grant') {
      const item = store.items.find(v => v && v.id === body.id);
      if (!item) return jsonResponse({ error: 'Wish not found' }, 404);
      const actor = await resolveActor(request, env, body.grantedBy);
      if (actor === 'dev' && item.addedBy !== 'dev') {
        return jsonResponse({ error: 'The test login can only grant its own wishes' }, 403);
      }
      item.granted = true;
      item.grantedAt = new Date().toISOString();
      item.grantedBy = actor;
      message = `Wish granted: ${item.text}`;
      result = { id: item.id, granted: true, grantedAt: item.grantedAt, grantedBy: item.grantedBy };
    } else if (action === 'ungrant') {
      const item = store.items.find(v => v && v.id === body.id);
      if (!item) return jsonResponse({ error: 'Wish not found' }, 404);
      const actor = await resolveActor(request, env, body.by);
      if (actor === 'dev' && item.addedBy !== 'dev') {
        return jsonResponse({ error: 'The test login can only ungrant its own wishes' }, 403);
      }
      item.granted = false;
      item.grantedAt = null;
      item.grantedBy = 'Unknown';
      message = `Wish ungranted: ${item.text}`;
      result = { id: item.id, granted: false };
    } else if (action === 'remove') {
      const index = store.items.findIndex(v => v && v.id === body.id);
      if (index === -1) return jsonResponse({ error: 'Wish not found' }, 404);
      const actor = await resolveActor(request, env, body.by);
      if (actor === 'dev' && store.items[index].addedBy !== 'dev') {
        return jsonResponse({ error: 'The test login can only remove its own wishes' }, 403);
      }
      const removed = store.items.splice(index, 1)[0];
      message = `Remove wish: ${removed.text}`;
      result = { id: removed.id };
    } else {
      return jsonResponse({ error: 'Unknown action', received: action }, 400);
    }

    const sha = await saveStore(context, store, message);
    return jsonResponse({ ok: true, sha, items: store.items, ...result });
  } catch (e) {
    return jsonResponse({ error: e.message || 'Internal server error' }, 500);
  }
}
