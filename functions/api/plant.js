import { resolveActor } from './_gallery-auth.js';

// Our plant — a little plant Alex and Chloe grow together.
// Each of them can water it once a day; every water helps it grow
// through its stages, from a tiny seed to tall and sunny.
//
// Stored in data/plant.json on GitHub, the same way the journal and
// the wishlist are stored (see functions/api/journal.js).
//
// The plant never wilts and never dies: if nobody waters it for a
// while it just waits patiently. No guilt, no pressure — it is a
// little daily hello, not a chore.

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
    'User-Agent': 'cf-pages-plant'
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

function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' || value === 'dev' ? value : 'Unknown';
}

const STORE_PATH = 'data/plant.json';
const MAX_NAME_LENGTH = 30;
const MAX_LOG_ENTRIES = 200;

// Today's date in Perth (where Alex and Chloe both are), as
// YYYY-MM-DD. Watering is once per person per Perth day.
export function perthToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

export function defaultState(plantedAt) {
  return {
    name: '',
    plantedAt: plantedAt || perthToday(),
    totalWaters: 0,
    lastWatered: {},
    log: []
  };
}

// A state read from GitHub may be missing fields (older shape, or a
// hand-edited file); fill the gaps so the page never breaks.
export function normalizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (typeof raw.name === 'string') state.name = raw.name;
  if (typeof raw.plantedAt === 'string' && raw.plantedAt) state.plantedAt = raw.plantedAt;
  if (Number.isFinite(raw.totalWaters) && raw.totalWaters >= 0) {
    state.totalWaters = Math.floor(raw.totalWaters);
  }
  if (raw.lastWatered && typeof raw.lastWatered === 'object') {
    for (const person of ['Alex', 'Chloe', 'dev']) {
      if (typeof raw.lastWatered[person] === 'string') {
        state.lastWatered[person] = raw.lastWatered[person];
      }
    }
  }
  if (Array.isArray(raw.log)) {
    state.log = raw.log
      .filter(e => e && typeof e.by === 'string' && typeof e.at === 'string')
      .slice(-MAX_LOG_ENTRIES);
  }
  return state;
}

// Has this person already watered today (Perth date)?
export function canWaterToday(state, user, today) {
  const person = normalizePerson(user);
  if (person === 'Unknown') return false;
  return state.lastWatered[person] !== today;
}

// Record one watering. Returns a new state object; the caller saves it.
export function applyWater(state, user, today, at) {
  const person = normalizePerson(user);
  const next = normalizeState(state);
  if (person === 'Unknown') return next;
  if (!canWaterToday(next, person, today)) return next;
  next.totalWaters += 1;
  next.lastWatered[person] = today;
  next.log = [...next.log, { by: person, at: at || new Date().toISOString() }]
    .slice(-MAX_LOG_ENTRIES);
  return next;
}

export function isValidName(name) {
  return typeof name === 'string' && name.trim().length > 0 && name.trim().length <= MAX_NAME_LENGTH;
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
  const content = encodeContent(JSON.stringify(store.state, null, 2));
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
      return jsonResponse({ error: 'Missing GitHub configuration' }, 500);
    }
    const store = await getStore(context);
    return jsonResponse({ ...store.state, sha: store.sha });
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
    const today = perthToday();
    let message = '';

    if (action === 'water') {
      const user = await resolveActor(request, env, body.user);
      if (user === 'Unknown') {
        return jsonResponse({ error: 'Who is watering? Sign in as Alex, Chloe or dev first.' }, 400);
      }
      if (!canWaterToday(store.state, user, today)) {
        return jsonResponse({ error: 'Already watered today — come back tomorrow' }, 400);
      }
      store.state = applyWater(store.state, user, today);
      message = `Water the plant (${user})`;
    } else if (action === 'rename') {
      // Renaming is shared: it renames the couple's plant for both
      // of them, so the test login may not do it.
      const user = await resolveActor(request, env, body.user);
      if (user === 'dev') {
        return jsonResponse({ error: 'The test login cannot rename the plant' }, 403);
      }
      const name = String(body.name || '').trim();
      if (!isValidName(name)) {
        return jsonResponse({ error: 'Give the plant a name, up to 30 characters' }, 400);
      }
      store.state.name = name;
      message = `Name the plant “${name}”`;
    } else {
      return jsonResponse({ error: 'Unknown action', received: action }, 400);
    }

    const sha = await saveStore(context, store, message);
    return jsonResponse({ ok: true, sha, ...store.state });
  } catch (e) {
    return jsonResponse({ error: e.message || 'Internal server error' }, 500);
  }
}
