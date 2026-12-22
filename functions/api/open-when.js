// Open when… — sealed letters for Chloe, written by Alex in his own
// words. Letter text is stored in data/open-when.json on GitHub, the same
// way the wishlist is stored (see functions/api/wishlist.js). Only Alex
// can edit a letter — Chloe reads them. The page falls back to the
// built-in letters in assets/js/open-when-letters.js when this API is
// unavailable (for example on a preview, which has no GitHub secrets).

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
    'User-Agent': 'cf-pages-open-when'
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

// Split textarea text into paragraphs on blank lines; an array input is
// cleaned the same way. Returns null when there is nothing worth saving:
// no paragraphs, more than 10, or any paragraph over 2000 characters.
export function normalizeBody(input) {
  const parts = Array.isArray(input) ? input : String(input || '').split(/\n\s*\n/);
  const paras = parts
    .map(function (p) { return String(p == null ? '' : p).trim(); })
    .filter(function (p) { return p.length > 0; });
  if (paras.length === 0 || paras.length > 10) return null;
  if (paras.some(function (p) { return p.length > 2000; })) return null;
  return paras;
}

// Pure: returns a new letters array with that letter's body replaced,
// or null when the id is unknown or the body is invalid. The original
// array is never mutated.
export function applyLetterEdit(letters, id, body) {
  const paras = normalizeBody(body);
  if (!paras) return null;
  const index = (letters || []).findIndex(function (l) { return l && l.id === id; });
  if (index === -1) return null;
  const next = letters.slice();
  next[index] = Object.assign({}, letters[index], { body: paras });
  return next;
}

const STORE_PATH = 'data/open-when.json';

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
    return { letters: [], sha: null };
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
    letters: Array.isArray(data.letters) ? data.letters : [],
    sha: json.sha
  };
}

async function saveStore(context, store, message) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify({ letters: store.letters }, null, 2));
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
      return jsonResponse({ letters: [], error: 'Missing GitHub configuration' }, 500);
    }
    const store = await getStore(context);
    return jsonResponse({ letters: store.letters, sha: store.sha });
  } catch (e) {
    return jsonResponse({ letters: [], error: e.message }, 500);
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
    if (action !== 'edit') {
      return jsonResponse({ error: 'Unknown action', received: action }, 400);
    }

    // These are Alex's letters to Chloe, in his own words — only he
    // can rewrite them.
    if (body.user !== 'Alex') {
      return jsonResponse({ error: 'Only Alex can edit these letters' }, 403);
    }

    const store = await getStore(context);
    const updated = applyLetterEdit(store.letters, body.id, body.body);
    if (!updated) {
      return jsonResponse({ error: 'Letter not found or message is empty' }, 400);
    }
    store.letters = updated;
    const letter = store.letters.find(function (l) { return l.id === body.id; });
    const sha = await saveStore(context, store, `Edit open-when letter: ${letter ? letter.title : body.id}`);
    return jsonResponse({ ok: true, sha, id: body.id, letters: store.letters });
  } catch (e) {
    return jsonResponse({ error: e.message || 'Internal server error' }, 500);
  }
}
