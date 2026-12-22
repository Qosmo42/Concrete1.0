import { resolveActor } from './_gallery-auth.js';

// Site-wide notifications — one shared system any feature can use.
// Stored in data/notifications.json on GitHub, the same way wishes are
// stored (see functions/api/wishes.js). Any feature sends a notification
// by POSTing { action: 'create', kind, from, to, title, body, link } —
// the bell (assets/js/notifications.js) shows it to the recipient.
//
// A notification is { id, kind, from, to, title, body, link,
// createdAt, read, readAt }. `kind` is a short slug naming the feature
// that sent it ('hug', 'wish', 'event', ...); new features invent their
// own kind. `link` is a same-site page to open, e.g. 'hugs.html'.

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
    'User-Agent': 'cf-pages-notifications'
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

// Text is trimmed and capped so one long paste cannot blow up the store.
function cleanText(value, max) {
  return String(value || '').trim().slice(0, max);
}

// A kind is a short slug for the sending feature: 'hug', 'wish',
// 'event', 'message', ... New features invent their own.
export function isValidKind(value) {
  return typeof value === 'string' && /^[a-z][a-z0-9-]{0,29}$/.test(value);
}

// The link must stay on our own site: a same-site path ('/hugs') or a
// page file ('hugs.html'). No external URLs, no schemes.
export function isValidLink(value) {
  if (value == null || value === '') return true;
  if (typeof value !== 'string') return false;
  if (value.includes(':') || value.includes('//') || value.includes('\\')) return false;
  return value.startsWith('/') || value.endsWith('.html');
}

function normalizeItem(value) {
  if (!value || typeof value !== 'object') return null;
  const title = cleanText(value.title, 120);
  if (!title) return null;
  if (!isValidKind(value.kind)) return null;
  const from = normalizePerson(value.from);
  const to = normalizePerson(value.to);
  if (from === 'Unknown' || to === 'Unknown') return null;
  if (!isValidLink(value.link)) return null;
  return {
    id: typeof value.id === 'string' && value.id ? value.id : newId(),
    kind: value.kind,
    from,
    to,
    title,
    body: cleanText(value.body, 300),
    link: typeof value.link === 'string' ? value.link : '',
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
    read: value.read === true,
    readAt: typeof value.readAt === 'string' ? value.readAt : null
  };
}

const STORE_PATH = 'data/notifications.json';
const MAX_ITEMS = 200;

export function defaultState() {
  return { items: [] };
}

export function normalizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (Array.isArray(raw.items)) {
    state.items = raw.items.map(normalizeItem).filter(Boolean).slice(-MAX_ITEMS);
  }
  return state;
}

// Newest first. Returns a new array, never mutates.
export function sortNotifications(items) {
  const list = Array.isArray(items) ? [...items] : [];
  return list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

// How many unread notifications one person has.
export function unreadCount(items, user) {
  if (!Array.isArray(items)) return 0;
  return items.filter(item => item && item.to === user && !item.read).length;
}

// Build one notification from a create request. Returns { item, state };
// item is null when the input is not valid. The caller saves the state.
export function createNotification(state, input, now) {
  const next = normalizeState(state);
  if (!input || typeof input !== 'object') return { item: null, state: next };
  const item = normalizeItem({
    kind: input.kind,
    from: input.from,
    to: input.to,
    title: input.title,
    body: input.body,
    link: input.link,
    createdAt: now || new Date().toISOString(),
    read: false,
    readAt: null
  });
  if (!item) return { item: null, state: next };
  next.items = [...next.items, item];
  // Keep the store bounded: drop the oldest read ones first, then the
  // oldest overall, so an unread notification is never the one lost.
  while (next.items.length > MAX_ITEMS) {
    const readIndex = next.items.findIndex(entry => entry.read);
    next.items.splice(readIndex === -1 ? 0 : readIndex, 1);
  }
  return { item, state: next };
}

// Mark one notification read. Only its recipient may do it. Returns
// true when something changed, false when nothing matched.
export function markNotificationRead(state, id, user) {
  const next = normalizeState(state);
  const item = next.items.find(entry => entry && entry.id === id && entry.to === user);
  if (!item || item.read) return { changed: false, state: next };
  item.read = true;
  item.readAt = new Date().toISOString();
  return { changed: true, state: next };
}

// Mark every notification for one person read. Returns the count.
export function markAllRead(state, user) {
  const next = normalizeState(state);
  let count = 0;
  for (const item of next.items) {
    if (item.to === user && !item.read) {
      item.read = true;
      item.readAt = new Date().toISOString();
      count += 1;
    }
  }
  return { count, state: next };
}

// Remove one notification. Only its recipient may do it. Returns
// true when something was removed.
export function removeNotification(state, id, user) {
  const next = normalizeState(state);
  const index = next.items.findIndex(entry => entry && entry.id === id && entry.to === user);
  if (index === -1) return { removed: false, state: next };
  next.items.splice(index, 1);
  return { removed: true, state: next };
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
  const response = await fetch(url, { headers });
  if (response.status === 404) {
    return { state: defaultState(), sha: null };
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
  return { state: normalizeState(data), sha: json.sha };
}

async function saveStore(context, store, message) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify({ items: store.state.items }, null, 2));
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
    const url = new URL(context.request.url);
    const user = normalizePerson(url.searchParams.get('user'));
    if (user === 'Unknown') {
      return jsonResponse({ error: 'Whose notifications? Pass ?user=Alex, ?user=Chloe or ?user=dev.' }, 400);
    }
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      return jsonResponse({ items: [], unread: 0, error: 'Missing GitHub configuration' }, 500);
    }
    const store = await getStore(context);
    const items = sortNotifications(store.state.items.filter(item => item.to === user));
    return jsonResponse({ items, unread: unreadCount(items, user), sha: store.sha });
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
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

    if (action === 'create') {
      // A notification from the test login may only go to the test
      // login itself — dev must never ping Alex or Chloe.
      const from = await resolveActor(request, env, body.from);
      if (from === 'dev' && normalizePerson(body.to) !== 'dev') {
        return jsonResponse({ error: 'The test login can only notify itself.' }, 403);
      }
      const result = createNotification(store.state, { ...body, from });
      if (!result.item) {
        return jsonResponse({ error: 'A notification needs a kind, a sender, a recipient and a title.' }, 400);
      }
      store.state = result.state;
      const sha = await saveStore(context, store, `Notify ${result.item.to}: ${result.item.title}`);
      return jsonResponse({ ok: true, sha, item: result.item });
    }

    if (action === 'read') {
      const user = await resolveActor(request, env, body.user);
      const result = markNotificationRead(store.state, body.id, user);
      if (!result.changed) {
        return jsonResponse({ error: 'Notification not found' }, 404);
      }
      store.state = result.state;
      const sha = await saveStore(context, store, `Read notification (${user})`);
      return jsonResponse({ ok: true, sha });
    }

    if (action === 'read-all') {
      const user = await resolveActor(request, env, body.user);
      if (user === 'Unknown') {
        return jsonResponse({ error: 'Whose notifications? Sign in as Alex, Chloe or dev first.' }, 400);
      }
      const result = markAllRead(store.state, user);
      store.state = result.state;
      const sha = await saveStore(context, store, `Read all notifications (${user})`);
      return jsonResponse({ ok: true, sha, read: result.count });
    }

    if (action === 'remove') {
      const user = await resolveActor(request, env, body.user);
      const result = removeNotification(store.state, body.id, user);
      if (!result.removed) {
        return jsonResponse({ error: 'Notification not found' }, 404);
      }
      store.state = result.state;
      const sha = await saveStore(context, store, `Remove notification (${user})`);
      return jsonResponse({ ok: true, sha });
    }

    return jsonResponse({ error: 'Unknown action', received: action }, 400);
  } catch (e) {
    return jsonResponse({ error: e.message || 'Internal server error' }, 500);
  }
}
