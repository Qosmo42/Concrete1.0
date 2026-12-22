import { resolveActor } from './_gallery-auth.js';

// Custom moods — emotions Alex and Chloe add themselves, with a
// name and an emoji, saved forever and shared between both of them.
// Stored in data/custom-moods.json on GitHub, the same way the journal
// and the wishlist are stored (see functions/api/journal.js).
//
// The mood entries themselves still live in the question-room Durable
// Object; this endpoint only holds the custom emotion definitions.
// An entry just stores its emoji, so a custom mood works everywhere a
// built-in one does: the calendar, the stats, the trend and the
// partner check-in. The 13 built-in moods are not stored here.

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
    'User-Agent': 'cf-pages-custom-moods'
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

const STORE_PATH = 'data/custom-moods.json';
const MAX_MOODS = 50;

// The 13 built-in moods from mood.html. A custom mood may not reuse
// one of these emoji, so the grid never shows the same face twice.
export const BUILT_IN_EMOJIS = ['🥰', '😊', '💛', '🌙', '🤔', '😤', '😔', '😢', '😰', '😠', '😞', '😶', '😭'];

// One emoji: a single pictograph, or several joined with zero-width
// joiners (so 😶‍🌫️ and ❤️ pass, but "ab", "12" and "😀😀" do not).
// Variation selectors and skin tones do not count as pictographs.
export function isValidEmoji(value) {
  if (typeof value !== 'string') return false;
  const emoji = value.trim();
  if (!emoji || /\s/.test(emoji)) return false;
  const points = Array.from(emoji);
  if (points.length > 8) return false;
  const segments = emoji.split('‍');
  if (segments.length > 4) return false;
  for (const segment of segments) {
    const base = Array.from(segment).filter(point => {
      const code = point.codePointAt(0);
      return code !== 0xfe0f && !(code >= 0x1f3fb && code <= 0x1f3ff);
    });
    if (base.length !== 1) return false;
    const code = base[0].codePointAt(0);
    if ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) return false;
    if (code <= 0x7f) return false;
  }
  return true;
}

// A short name for the emotion, one line, 1-30 characters.
export function isValidMoodName(value) {
  if (typeof value !== 'string') return false;
  const name = value.trim();
  return name.length >= 1 && name.length <= 30 && !/[\r\n]/.test(name);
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
    return { moods: [], sha: null };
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
  const moods = Array.isArray(data.moods) ? data.moods : [];
  return {
    moods: moods.filter(m => m && isValidEmoji(m.emoji) && isValidMoodName(m.name)),
    sha: json.sha
  };
}

async function saveStore(context, store, message) {
  const { env } = context;
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify({ moods: store.moods }, null, 2));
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
      return jsonResponse({ moods: [], error: 'Missing GitHub configuration' }, 500);
    }
    const store = await getStore(context);
    return jsonResponse({ moods: store.moods, sha: store.sha });
  } catch (e) {
    return jsonResponse({ moods: [], error: e.message }, 500);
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
      const mood = body.mood || {};
      const emoji = String(mood.emoji || '').trim();
      const name = String(mood.name || '').trim();
      if (!isValidEmoji(emoji)) {
        return jsonResponse({ error: 'Pick a single emoji' }, 400);
      }
      if (!isValidMoodName(name)) {
        return jsonResponse({ error: 'Give it a short name (1-30 characters)' }, 400);
      }
      if (BUILT_IN_EMOJIS.includes(emoji) || store.moods.some(m => m.emoji === emoji)) {
        return jsonResponse({ error: 'That emoji is already a mood' }, 400);
      }
      if (store.moods.length >= MAX_MOODS) {
        return jsonResponse({ error: 'Too many custom moods already' }, 400);
      }
      const author = await resolveActor(request, env, body.user);
      const newMood = {
        id: newId(),
        emoji,
        name,
        author,
        createdAt: new Date().toISOString()
      };
      store.moods = [...store.moods, newMood];
      message = `Add custom mood ${emoji} ${name} by ${author}`;
      result = { id: newMood.id, mood: newMood };
    } else if (action === 'delete') {
      // Only the person who added a mood can delete it — dev can
      // only delete moods it added, never Alex's or Chloe's.
      const user = await resolveActor(request, env, body.user);
      const index = store.moods.findIndex(m => m && m.id === body.id);
      if (index === -1) {
        return jsonResponse({ error: 'Mood not found' }, 404);
      }
      if (!store.moods[index].author || store.moods[index].author !== user) {
        return jsonResponse({ error: 'You can only delete your own moods' }, 403);
      }
      const removed = store.moods.splice(index, 1)[0];
      message = `Delete custom mood ${removed.emoji} ${removed.name} by ${removed.author}`;
      result = { id: removed.id };
    } else {
      return jsonResponse({ error: 'Unknown action', received: action }, 400);
    }

    const sha = await saveStore(context, store, message);
    return jsonResponse({ ok: true, sha, moods: store.moods, ...result });
  } catch (e) {
    return jsonResponse({ error: e.message || 'Internal server error' }, 500);
  }
}
