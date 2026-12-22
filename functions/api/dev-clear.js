// Clear the test login's data — everything 'dev' created on the
// site, in one place. Only the dev login itself can call this:
// signed out gets 401, Alex or Chloe get 403.
//
// GitHub stores are read from the repo, dev-attributed records are
// filtered out, and only the stores that actually changed are
// committed back. The question-room Durable Object (moods, bathroom,
// gallery index, videos, and the rest) is purged by the worker's
// own `clear-dev` action via roomRequest(). Nothing Alex or Chloe
// created is ever touched.
//
// Two things this clear cannot do, and says so in `warnings`:
//   - Photos dev uploaded stay in the shared Google Photos library.
//     The gallery index entry is removed, but the Photos Library API
//     has no delete, so the photo itself stays in the library.
//   - Whiteboard strokes live in D1, not in a GitHub file, so dev's
//     strokes stay on the board until someone clears it.

import { getGalleryUser, json, roomRequest } from './_gallery-auth.js';

function githubHeaders(token) {
  const headers = {
    'Accept': 'application/vnd.github.v3+json',
    'User-Agent': 'cf-pages-dev-clear'
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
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
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

// Remove dev's records from one store's parsed JSON. Returns
// { data, removed }: the store to save back, and how many dev
// records were dropped. Returns null when the shape is not what
// was expected — a damaged store is left alone, never wiped.
function cleanBucketList(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null;
  const kept = data.items.filter(item => item && item.addedBy !== 'dev');
  return { data: { items: kept }, removed: data.items.length - kept.length };
}

function cleanNotes(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.notes)) return null;
  const kept = data.notes.filter(note => note && note.author !== 'dev');
  return { data: { notes: kept }, removed: data.notes.length - kept.length };
}

function cleanJournal(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) return null;
  const kept = data.entries.filter(entry => entry && entry.author !== 'dev');
  return { data: { entries: kept }, removed: data.entries.length - kept.length };
}

function cleanWishes(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null;
  const kept = data.items.filter(item => item && item.addedBy !== 'dev');
  return { data: { items: kept }, removed: data.items.length - kept.length };
}

function cleanWishlist(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null;
  const kept = data.items.filter(item => item && item.addedBy !== 'dev');
  return { data: { items: kept }, removed: data.items.length - kept.length };
}

function cleanOurSongs(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.songs)) return null;
  const kept = data.songs.filter(song => song && song.from !== 'dev');
  return { data: { songs: kept }, removed: data.songs.length - kept.length };
}

function cleanWatchQueue(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.queue)) return null;
  const kept = data.queue.filter(video => video && video.addedBy !== 'dev');
  let removed = data.queue.length - kept.length;
  let nowPlaying = data.nowPlaying || null;
  if (nowPlaying && nowPlaying.updatedBy === 'dev') {
    nowPlaying = null;
    removed += 1;
  }
  return { data: { queue: kept, nowPlaying }, removed };
}

function cleanWouldYouRather(data) {
  if (!data || typeof data !== 'object' || !data.days || typeof data.days !== 'object' || Array.isArray(data.days)) return null;
  const days = {};
  let removed = 0;
  for (const [date, entry] of Object.entries(data.days)) {
    if (!entry || typeof entry !== 'object') continue;
    const kept = { ...entry };
    if (kept.dev) {
      delete kept.dev;
      removed += 1;
    }
    if (Object.keys(kept).length > 0) days[date] = kept;
  }
  return { data: { days }, removed };
}

function cleanPlant(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.log)) return null;
  const kept = data.log.filter(entry => entry && entry.by !== 'dev');
  const removed = data.log.length - kept.length;
  const lastWatered = { ...(data.lastWatered || {}) };
  // The last-watered slot is part of the same watering record, not
  // a separate one, so it is cleaned up without adding to the count.
  delete lastWatered.dev;
  const totalWaters = Math.max(0, (Number(data.totalWaters) || 0) - removed);
  return { data: { ...data, log: kept, lastWatered, totalWaters }, removed };
}

function cleanHugs(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.log)) return null;
  const kept = data.log.filter(entry => entry && entry.by !== 'dev');
  const removed = data.log.length - kept.length;
  const totalHugs = Math.max(0, (Number(data.totalHugs) || 0) - removed);
  return { data: { ...data, log: kept, totalHugs }, removed };
}

function cleanNotifications(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null;
  const kept = data.items.filter(item => item && item.from !== 'dev' && item.to !== 'dev');
  return { data: { items: kept }, removed: data.items.length - kept.length };
}

function cleanCustomMoods(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.moods)) return null;
  const kept = data.moods.filter(mood => mood && mood.author !== 'dev');
  return { data: { moods: kept }, removed: data.moods.length - kept.length };
}

function cleanDailyQuestions(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return null;
  const items = [];
  let removed = 0;
  for (const day of data.items) {
    if (!day || typeof day !== 'object') continue;
    const answers = Array.isArray(day.answers) ? day.answers.filter(a => a && a.by !== 'dev') : [];
    removed += (Array.isArray(day.answers) ? day.answers.length : 0) - answers.length;
    if (answers.length > 0) items.push({ ...day, answers });
  }
  return { data: { items }, removed };
}

function cleanCalendar(data) {
  if (!data || typeof data !== 'object' || !data.events || typeof data.events !== 'object' || Array.isArray(data.events)) return null;
  const events = {};
  let removed = 0;
  for (const [date, list] of Object.entries(data.events)) {
    if (!Array.isArray(list)) continue;
    const kept = list.filter(event => event && event.author !== 'dev');
    removed += list.length - kept.length;
    if (kept.length > 0) events[date] = kept;
  }
  return { data: { events }, removed };
}

function cleanTimeline(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.moments)) return null;
  const kept = data.moments.filter(moment => moment && moment.author !== 'dev');
  return { data: { moments: kept }, removed: data.moments.length - kept.length };
}

function cleanApart(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) return null;
  const kept = data.entries.filter(entry => entry && entry.author !== 'dev');
  return { data: { entries: kept }, removed: data.entries.length - kept.length };
}

const HEART_TYPES = ['jar', 'letters', 'traditions', 'wishes', 'places', 'songs', 'checkins', 'quizzes', 'futureNotes', 'insideJokes', 'bingo', 'hunts', 'recipes', 'shelf', 'awards', 'projects'];

function cleanHeart(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const next = { ...data };
  let removed = 0;
  for (const type of HEART_TYPES) {
    if (!Array.isArray(next[type])) continue;
    const kept = next[type].filter(item => item && item.author !== 'dev');
    removed += next[type].length - kept.length;
    next[type] = kept;
  }
  // Quiz guesses are keyed by person, not stored as items.
  if (Array.isArray(next.quizzes)) {
    for (const quiz of next.quizzes) {
      if (quiz && quiz.guesses && typeof quiz.guesses === 'object' && quiz.guesses.dev !== undefined) {
        delete quiz.guesses.dev;
        removed += 1;
      }
    }
  }
  return { data: next, removed };
}

const STORES = [
  { key: 'bucket-list', path: 'data/bucket-list.json', clean: cleanBucketList },
  { key: 'notes', path: 'data/notes.json', clean: cleanNotes },
  { key: 'journal', path: 'data/journal.json', clean: cleanJournal },
  { key: 'wishes', path: 'data/wishes.json', clean: cleanWishes },
  { key: 'wishlist', path: 'data/wishlist.json', clean: cleanWishlist },
  { key: 'our-songs', path: 'data/our-songs.json', clean: cleanOurSongs },
  { key: 'watch-queue', path: 'data/watch-queue.json', clean: cleanWatchQueue },
  { key: 'would-you-rather', path: 'data/would-you-rather.json', clean: cleanWouldYouRather },
  { key: 'plant', path: 'data/plant.json', clean: cleanPlant },
  { key: 'hugs', path: 'data/hugs.json', clean: cleanHugs },
  { key: 'notifications', path: 'data/notifications.json', clean: cleanNotifications },
  { key: 'custom-moods', path: 'data/custom-moods.json', clean: cleanCustomMoods },
  { key: 'daily-questions', path: 'data/daily-questions.json', clean: cleanDailyQuestions },
  { key: 'calendar', path: 'data/calendar-events.json', clean: cleanCalendar },
  { key: 'timeline', path: 'data/timeline.json', clean: cleanTimeline },
  { key: 'apart', path: 'data/apart.json', clean: cleanApart },
  { key: 'heart', path: 'data/heart.json', clean: cleanHeart }
];

export { STORES };

async function readStore(env, store) {
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const url = `https://api.github.com/repos/${repo}/contents/${store.path}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(url, { headers: githubHeaders(token) });
  if (response.status === 404) return { data: null, sha: null };
  if (!response.ok) throw new Error(`GitHub read failed for ${store.path} (${response.status})`);
  const file = await response.json();
  if (typeof file.content !== 'string') throw new Error(`Invalid ${store.path} from GitHub`);
  let data;
  try {
    data = JSON.parse(decodeContent(file.content));
  } catch {
    throw new Error(`Could not parse ${store.path}`);
  }
  return { data, sha: file.sha };
}

async function saveStore(env, store, data, sha) {
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  const content = encodeContent(JSON.stringify(data, null, 2));
  const putBody = { message: `Clear test data (dev): ${store.key}`, content, branch };
  if (sha) putBody.sha = sha;
  const response = await fetch(
    `https://api.github.com/repos/${repo}/contents/${store.path}`,
    {
      method: 'PUT',
      headers: { ...githubHeaders(token), 'content-type': 'application/json' },
      body: JSON.stringify(putBody)
    }
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || `GitHub save failed for ${store.path}`);
}

export async function onRequestPost({ request, env }) {
  const user = await getGalleryUser(request, env);
  if (!user) return json({ error: 'Please sign in first.' }, 401);
  if (user !== 'dev') return json({ error: 'Only the test login can clear test data.' }, 403);

  const removed = {};
  const warnings = [
    'Photos dev uploaded are removed from the gallery index only — the photo itself stays in the shared Google Photos library, because the Photos Library API has no delete.',
    'Whiteboard strokes live in D1, not in a GitHub file, so dev’s strokes stay on the board until someone clears it.'
  ];

  // GitHub stores: filter dev out, commit back only what changed.
  if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
    warnings.push('GitHub saving is not configured, so the GitHub stores were not cleared.');
  } else {
    for (const store of STORES) {
      let read;
      try {
        read = await readStore(env, store);
      } catch (e) {
        warnings.push(`Could not read ${store.path} — left alone (${e.message}).`);
        continue;
      }
      if (read.data === null) continue;
      const cleaned = store.clean(read.data);
      if (!cleaned) {
        warnings.push(`${store.path} is not in the expected shape — left alone.`);
        continue;
      }
      if (cleaned.removed === 0) continue;
      try {
        await saveStore(env, store, cleaned.data, read.sha);
        removed[store.key] = cleaned.removed;
      } catch (e) {
        warnings.push(`Could not save ${store.path} — dev records there were not cleared (${e.message}).`);
      }
    }
  }

  // Durable Object state: moods, bathroom, gallery index, videos.
  let worker = null;
  try {
    const response = await roomRequest(env, { action: 'clear-dev' });
    worker = await response.json().catch(() => ({}));
    if (!response.ok || worker.ok === false) {
      warnings.push('The live room could not clear dev’s data — moods, bathroom check-ins, gallery entries and videos there were not cleared.');
      worker = { ok: false, error: worker.error || `Worker returned ${response.status}` };
    }
  } catch (e) {
    warnings.push('The live room could not be reached — moods, bathroom check-ins, gallery entries and videos there were not cleared.');
    worker = { ok: false, error: e.message };
  }

  return json({ ok: true, removed, worker, warnings });
}
