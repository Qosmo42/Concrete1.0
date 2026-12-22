import { resolveActor } from './_gallery-auth.js';

// Question of the day — one question each day, answered by both of
// us. Stored in data/daily-questions.json on GitHub, the same way the
// bucket list is stored (see functions/api/bucket-list.js). Each day
// holds the question that was asked and each person's answer to it.
// The question itself is picked client-side from a fixed list by Perth
// date, so both phones agree; the endpoint only stores what the client
// sends, first-wins per day. Writes are read-modify-write against the
// GitHub file, so a save retries (re-reading first) when someone else
// saved in the same moment, and only today's Perth date is accepted.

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
    'User-Agent': 'cf-pages-daily-questions'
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

// Slice by code point, so an emoji at the limit is dropped whole
// instead of being cut in half into a replacement character.
function truncate(value, max) {
  const chars = [...String(value || '')];
  return chars.length <= max ? chars.join('') : chars.slice(0, max).join('');
}

function normalizePerson(value) {
  return value === 'Alex' || value === 'Chloe' || value === 'dev' ? value : 'Unknown';
}

function isDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// Perth calendar date for a Date, as YYYY-MM-DD.
function perthDateKey(date) {
  const when = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(when.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(when);
}

// Answers are capped so one long paste cannot blow up the store.
function cleanAnswer(value) {
  return truncate(String(value || '').trim(), 500);
}

function cleanQuestion(value) {
  return truncate(String(value || '').trim(), 300);
}

function normalizeAnswer(value) {
  if (!value || typeof value !== 'object') return null;
  const by = normalizePerson(value.by);
  if (by === 'Unknown') return null;
  const text = cleanAnswer(value.text);
  if (!text) return null;
  return {
    by,
    text,
    at: typeof value.at === 'string' ? value.at : new Date().toISOString()
  };
}

function normalizeDay(value) {
  if (!value || typeof value !== 'object') return null;
  if (!isDateKey(value.date)) return null;
  const question = cleanQuestion(value.question);
  if (!question) return null;
  const answers = Array.isArray(value.answers)
    ? value.answers.map(normalizeAnswer).filter(Boolean)
    : [];
  // One answer per person per day — first one wins if the store ever
  // holds two.
  const seen = new Set();
  const unique = answers.filter(a => {
    if (seen.has(a.by)) return false;
    seen.add(a.by);
    return true;
  });
  return { date: value.date, question, answers: unique };
}

const STORE_PATH = 'data/daily-questions.json';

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
  // A damaged file must fail loudly: silently treating it as empty
  // would let the next save wipe the whole history.
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
    throw new Error(`${STORE_PATH} is damaged — it has no answers list`);
  }
  const items = data.items.map(normalizeDay).filter(Boolean);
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
    const error = new Error(json.message || 'GitHub API error');
    error.status = response.status;
    throw error;
  }
  return json.content?.sha || null;
}

// Apply one answer or remove to an already-read store. Throws fail()
// errors for bad input; returns the commit message and result. `actor`
// is the resolved caller — a dev answer is stored under 'dev' and a
// dev remove only ever removes the dev answer, never Alex's or Chloe's.
function applyAction(store, body, today, actor) {
  const action = body.action || '';

  if (action === 'answer') {
    const date = body.date;
    if (!isDateKey(date)) fail(400, 'A valid date is required');
    if (date < today) fail(400, "That day has passed — reload the page for today's question");
    if (date > today) fail(400, "That day hasn't come yet — reload the page for today's question");
    const by = actor;
    if (by === 'Unknown') fail(400, 'A known person is required');
    const text = cleanAnswer(body.text);
    if (!text) fail(400, 'Write your answer first');
    let day = store.items.find(d => d && d.date === date);
    if (!day) {
      const question = cleanQuestion(body.question);
      if (!question) fail(400, 'A question is required for a new day');
      day = { date, question, answers: [] };
      store.items.push(day);
    }
    const existing = day.answers.find(a => a && a.by === by);
    if (existing) {
      existing.text = text;
      existing.at = new Date().toISOString();
    } else {
      day.answers.push({ by, text, at: new Date().toISOString() });
    }
    return { message: `Question of the day: ${by} answered for ${date}`, result: { date, by } };
  }

  if (action === 'remove') {
    const date = body.date;
    if (!isDateKey(date)) fail(400, 'A valid date is required');
    if (date < today) fail(400, "That day has passed — reload the page for today's question");
    if (date > today) fail(400, "That day hasn't come yet — reload the page for today's question");
    const by = actor;
    if (by === 'Unknown') fail(400, 'A known person is required');
    const day = store.items.find(d => d && d.date === date);
    if (!day) fail(404, 'No answers for that day');
    const index = day.answers.findIndex(a => a && a.by === by);
    if (index === -1) fail(404, 'No answer to remove');
    day.answers.splice(index, 1);
    return { message: `Question of the day: ${by} removed an answer for ${date}`, result: { date, by } };
  }

  fail(400, 'Unknown action');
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

    const today = perthDateKey(new Date());
    // Read-modify-write against GitHub: if someone else saved in
    // between, our write is rejected as stale. Re-read and re-apply
    // (up to three tries) instead of failing — retrying only the PUT
    // would erase the other person's answer.
    for (let attempt = 1; attempt <= 3; attempt++) {
      const store = await getStore(context);
      const actor = await resolveActor(request, env, body.answeredBy);
      const outcome = applyAction(store, body, today, actor);
      try {
        const sha = await saveStore(context, store, outcome.message);
        return jsonResponse({ ok: true, sha, items: store.items, ...outcome.result });
      } catch (e) {
        const conflict = e.status === 409 || (e.status === 422 && !store.sha);
        if (!conflict || attempt === 3) throw e;
        await new Promise(resolve => setTimeout(resolve, 100 * attempt));
      }
    }
    // Unreachable: the loop either returns or throws.
    return jsonResponse({ error: 'Could not save — please try again' }, 500);
  } catch (e) {
    if (e.expected) return jsonResponse({ error: e.message }, e.status);
    return jsonResponse({ error: 'Could not save — please try again' }, 500);
  }
}
