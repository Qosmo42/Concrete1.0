import { resolveActor } from './_gallery-auth.js';

// Send a hug — a little hug button Alex and Chloe share.
// Tap the button and the other person sees a hug waiting for them
// when they open the page. Stored in data/hugs.json on GitHub, the
// same way the journal and the plant are stored (see
// functions/api/plant.js).
//
// Hugs are unlimited and always free: they never cost tokens, and
// there is no once-a-day limit. A hug is a hello, not a chore.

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
    'User-Agent': 'cf-pages-hugs'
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

const STORE_PATH = 'data/hugs.json';
const MAX_LOG_ENTRIES = 200;

// Today's date in Perth (where Alex and Chloe both are), as
// YYYY-MM-DD.
export function perthToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

export function defaultState() {
  return { totalHugs: 0, log: [] };
}

// A state read from GitHub may be missing fields (older shape, or a
// hand-edited file); fill the gaps so the page never breaks.
export function normalizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (Number.isFinite(raw.totalHugs) && raw.totalHugs >= 0) {
    state.totalHugs = Math.floor(raw.totalHugs);
  }
  if (Array.isArray(raw.log)) {
    state.log = raw.log
      .filter(e => e && typeof e.by === 'string' && typeof e.at === 'string')
      .slice(-MAX_LOG_ENTRIES);
  }
  return state;
}

// Record one hug. Returns a new state object; the caller saves it.
// There is no limit: send as many hugs as you like.
export function applyHug(state, user, at) {
  const person = normalizePerson(user);
  const next = normalizeState(state);
  if (person === 'Unknown') return next;
  next.totalHugs += 1;
  next.log = [...next.log, { by: person, at: at || new Date().toISOString() }]
    .slice(-MAX_LOG_ENTRIES);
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

    if (action === 'hug') {
      const user = await resolveActor(request, env, body.user);
      if (user === 'Unknown') {
        return jsonResponse({ error: 'Who is hugging? Sign in as Alex, Chloe or dev first.' }, 400);
      }
      store.state = applyHug(store.state, user);
      const sha = await saveStore(context, store, `Send a hug (${user})`);
      return jsonResponse({ ok: true, sha, ...store.state });
    }
    return jsonResponse({ error: 'Unknown action', received: action }, 400);
  } catch (e) {
    return jsonResponse({ error: e.message || 'Internal server error' }, 500);
  }
}
