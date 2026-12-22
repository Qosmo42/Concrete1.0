import { resolveActor } from './_gallery-auth.js';

// Would you rather — one shared question a day for Alex & Chloe.
// Each of them picks A or B once a day; the page reveals whether they
// matched once both have picked.
//
// Stored in data/would-you-rather.json on GitHub, the same way the
// plant and the journal are stored (see functions/api/plant.js).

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
    'User-Agent': 'cf-pages-would-you-rather'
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

const STORE_PATH = 'data/would-you-rather.json';
export const MAX_STORED_DAYS = 120;

// Today's date in Perth (where Alex and Chloe both are), as
// YYYY-MM-DD. Picking is once per person per Perth day.
export function perthToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

export function defaultState() {
  return { days: {} };
}

// A state read from GitHub may be missing fields (older shape, or a
// hand-edited file); fill the gaps so the page never breaks. Only
// the last MAX_STORED_DAYS days are kept.
export function normalizeState(raw, today) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (!raw.days || typeof raw.days !== 'object' || Array.isArray(raw.days)) return state;
  const keys = Object.keys(raw.days).sort();
  let cutoff = null;
  if (today && /^\d{4}-\d{2}-\d{2}$/.test(today)) {
    const parts = today.split('-');
    const dayMs = Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const cutoffDate = new Date(dayMs - MAX_STORED_DAYS * 86400000);
    const month = String(cutoffDate.getUTCMonth() + 1).padStart(2, '0');
    const day = String(cutoffDate.getUTCDate()).padStart(2, '0');
    cutoff = cutoffDate.getUTCFullYear() + '-' + month + '-' + day;
  }
  for (const key of keys) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    if (cutoff && key < cutoff) continue;
    const entry = raw.days[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const clean = {};
    for (const person of ['Alex', 'Chloe', 'dev']) {
      if (entry[person] === 'a' || entry[person] === 'b') clean[person] = entry[person];
    }
    if (Object.keys(clean).length > 0) state.days[key] = clean;
  }
  return state;
}

export function isValidChoice(choice) {
  return choice === 'a' || choice === 'b';
}

// Has this person already picked today (Perth date)?
export function canPick(state, user, today) {
  const person = normalizePerson(user);
  if (person === 'Unknown') return false;
  const entry = state && state.days ? state.days[today] : null;
  return !entry || (entry[person] !== 'a' && entry[person] !== 'b');
}

// Record one pick. Returns a new state object; the caller saves it.
// A second pick on the same day is ignored — one pick per person.
export function applyPick(state, user, today, choice) {
  const person = normalizePerson(user);
  const next = normalizeState(state, today);
  if (person === 'Unknown') return next;
  if (!isValidChoice(choice)) return next;
  if (!canPick(next, person, today)) return next;
  if (!next.days[today]) next.days[today] = {};
  next.days[today][person] = choice;
  return next;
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
  return { state: normalizeState(data, perthToday()), sha: json.sha };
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

    if (action === 'pick') {
      const user = await resolveActor(request, env, body.user);
      if (user === 'Unknown') {
        return jsonResponse({ error: 'Who is picking? Sign in as Alex, Chloe or dev first.' }, 400);
      }
      if (!isValidChoice(body.choice)) {
        return jsonResponse({ error: 'Pick A or B' }, 400);
      }
      if (!canPick(store.state, user, today)) {
        return jsonResponse({ error: 'Already picked today — come back tomorrow' }, 400);
      }
      store.state = applyPick(store.state, user, today, body.choice);
      message = `Would you rather pick (${user}, ${today})`;
    } else {
      return jsonResponse({ error: 'Unknown action', received: action }, 400);
    }

    const sha = await saveStore(context, store, message);
    return jsonResponse({ ok: true, sha, ...store.state });
  } catch (e) {
    return jsonResponse({ error: e.message || 'Internal server error' }, 500);
  }
}
