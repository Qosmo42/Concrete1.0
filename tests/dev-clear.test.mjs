import test from 'node:test';
import assert from 'node:assert/strict';
import { issueSession } from '../functions/api/_gallery-auth.js';
import { onRequestPost } from '../functions/api/dev-clear.js';

// The dev-clear endpoint removes everything 'dev' created from the
// GitHub stores, then asks the question-room worker to purge its own
// dev state. GitHub is stubbed here; the worker binding is a stub
// too, and the session cookie is a real signed session.

const SECRET = 'test-gallery-session-secret';
const INTERNAL_SECRET = 'test-gallery-internal-secret';

function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeGitHub(seeds) {
  const puts = [];
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    const path = String(url).split('/contents/')[1]?.split('?')[0] || '';
    if (method === 'GET') {
      if (!(path in seeds)) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(JSON.stringify({
        content: b64(typeof seeds[path] === 'string' ? seeds[path] : JSON.stringify(seeds[path])),
        sha: `sha-${path}`
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const body = JSON.parse(options.body);
    puts.push({ path, body, saved: JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')) });
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  return { fetchStub, puts };
}

function makeRoom(responseBody, status = 200) {
  const calls = [];
  return {
    calls,
    binding: {
      idFromName: () => 'room-id',
      get: () => ({
        fetch: async (url, options) => {
          calls.push(JSON.parse(options.body || '{}'));
          return new Response(JSON.stringify(responseBody), { status });
        }
      })
    }
  };
}

async function sessionRequest(user) {
  const token = await issueSession(user, SECRET);
  return new Request('https://example.com/api/dev-clear', {
    method: 'POST',
    headers: { cookie: `gallery_session=${token}` }
  });
}

function env(github, room, extra = {}) {
  return {
    GITHUB_REPO: 'DinoLL288/Couples-Relationships',
    GITHUB_TOKEN: 'test-token',
    GITHUB_BRANCH: 'main',
    GALLERY_SESSION_SECRET: SECRET,
    GALLERY_INTERNAL_SECRET: INTERNAL_SECRET,
    QUESTION_ROOM: room.binding,
    ...extra
  };
}

function withFetch(stub, run) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = stub;
  return run().finally(() => { globalThis.fetch = realFetch; });
}

test('rejects signed-out callers with 401 and Alex/Chloe with 403', async () => {
  const room = makeRoom({ ok: true, removed: {} });
  const github = makeGitHub({});
  await withFetch(github.fetchStub, async () => {
    const signedOut = await onRequestPost({
      request: new Request('https://example.com/api/dev-clear', { method: 'POST' }),
      env: env(github, room)
    });
    assert.equal(signedOut.status, 401);

    const alex = await onRequestPost({
      request: await sessionRequest('Alex'),
      env: env(github, room)
    });
    assert.equal(alex.status, 403);

    const chloe = await onRequestPost({
      request: await sessionRequest('Chloe'),
      env: env(github, room)
    });
    assert.equal(chloe.status, 403);
    assert.equal(room.calls.length, 0);
    assert.equal(github.puts.length, 0);
  });
});

test('removes dev records, leaves Alex/Chloe records, and commits only changed stores', async () => {
  const seeds = {
    'data/bucket-list.json': { items: [
      { id: 'a', text: 'Alex’s item', addedBy: 'Alex' },
      { id: 'd', text: 'Dev’s item', addedBy: 'dev' },
      { id: 'c', text: 'Chloe’s item', addedBy: 'Chloe' }
    ] },
    'data/notes.json': { notes: [
      { id: 'n1', title: 'Chloe’s', body: 'Hi', author: 'Chloe' },
      { id: 'n2', title: 'Dev’s', body: 'Test', author: 'dev' }
    ] },
    'data/journal.json': { entries: [
      { id: 'j1', title: 'Alex’s day', body: 'x', author: 'Alex', createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 'j2', title: 'Dev’s day', body: 'y', author: 'dev', createdAt: '2026-12-01T00:00:00.000Z' }
    ] },
    'data/wishes.json': { items: [
      { id: 'w1', text: 'Dev’s wish', addedBy: 'dev', x: 10, y: 10, granted: false, grantedAt: null, grantedBy: 'Unknown' }
    ] },
    'data/wishlist.json': { items: [
      { id: 's1', name: 'Alex’s gift', addedBy: 'Alex', bought: false }
    ] },
    'data/our-songs.json': { songs: [
      { id: 's1', title: 'Dev’s song', artist: 'Me', note: '', from: 'dev', at: '' },
      { id: 's2', title: 'Alex’s song', artist: 'Them', note: '', from: 'Alex', at: '' }
    ] },
    'data/watch-queue.json': {
      queue: [
        { id: 'v1', videoId: 'dQw4w9WgXcQ', title: 'Dev’s video', addedBy: 'dev', watched: false },
        { id: 'v2', videoId: 'aaaaaaaaaaa', title: 'Chloe’s video', addedBy: 'Chloe', watched: false }
      ],
      nowPlaying: { videoId: 'dQw4w9WgXcQ', state: 'playing', position: 0, updatedAt: '2026-12-01T00:00:00.000Z', updatedBy: 'dev' }
    },
    'data/would-you-rather.json': { days: { '2026-12-22': { Alex: 'a', dev: 'b' } } },
    'data/plant.json': {
      name: 'Fern', plantedAt: '2026-11-01', totalWaters: 5,
      lastWatered: { Alex: '2026-12-22', dev: '2026-12-22' },
      log: [
        { by: 'Alex', at: '2026-12-22T08:00:00.000Z' },
        { by: 'dev', at: '2026-12-22T09:00:00.000Z' },
        { by: 'dev', at: '2026-12-21T09:00:00.000Z' }
      ]
    },
    'data/hugs.json': {
      totalHugs: 4,
      log: [
        { by: 'Chloe', at: '2026-12-22T08:00:00.000Z' },
        { by: 'dev', at: '2026-12-22T09:00:00.000Z' }
      ]
    },
    'data/notifications.json': { items: [
      { id: 'n1', kind: 'hug', from: 'Alex', to: 'Chloe', title: 'Hi', body: '', link: '', createdAt: '2026-12-01T00:00:00.000Z', read: false, readAt: null },
      { id: 'n2', kind: 'test', from: 'dev', to: 'dev', title: 'Self', body: '', link: '', createdAt: '2026-12-01T00:00:00.000Z', read: false, readAt: null },
      { id: 'n3', kind: 'test', from: 'dev', to: 'Alex', title: 'To Alex', body: '', link: '', createdAt: '2026-12-01T00:00:00.000Z', read: false, readAt: null }
    ] },
    'data/custom-moods.json': { moods: [
      { id: 'm1', emoji: '🤖', name: 'Testy', author: 'Alex', createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 'm2', emoji: '🧪', name: 'Trial', author: 'dev', createdAt: '2026-12-01T00:00:00.000Z' }
    ] },
    'data/daily-questions.json': { items: [
      { date: '2026-12-22', question: 'Today?', answers: [
        { by: 'Alex', text: 'Yes', at: '2026-12-22T08:00:00.000Z' },
        { by: 'dev', text: 'Testing', at: '2026-12-22T09:00:00.000Z' }
      ] }
    ] },
    'data/calendar-events.json': { events: { '2026-12-25': [
      { id: 'e1', title: 'Alex’s day', author: 'Alex', for: 'both' },
      { id: 'e2', title: 'Dev’s test', author: 'dev', for: 'both' }
    ] } },
    'data/timeline.json': { moments: [
      { id: 't1', date: '2026-12-01', title: 'Alex’s moment', body: '', author: 'Alex', createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 't2', date: '2026-12-01', title: 'Dev’s moment', body: '', author: 'dev', createdAt: '2026-12-01T00:00:00.000Z' }
    ] },
    'data/apart.json': { entries: [
      { id: 'q1', from: '2026-12-24', until: '2026-12-26', note: '', author: 'dev', createdAt: '2026-12-01T00:00:00.000Z' }
    ] },
    'data/heart.json': {
      jar: [
        { id: 'h1', title: '', body: 'Alex loves this', author: 'Alex', createdAt: '2026-12-01T00:00:00.000Z' },
        { id: 'h2', title: '', body: 'Dev test', author: 'dev', createdAt: '2026-12-01T00:00:00.000Z' }
      ],
      quizzes: [
        { id: 'hq1', question: 'Q?', answer: 'A', author: 'Alex', guesses: { Alex: 'A', dev: 'B' }, createdAt: '2026-12-01T00:00:00.000Z' }
      ]
    }
  };
  const room = makeRoom({ ok: true, removed: { moods: 2, bathroom: 1, photos: 1, videos: 0 } });
  const github = makeGitHub(seeds);
  await withFetch(github.fetchStub, async () => {
    const res = await onRequestPost({ request: await sessionRequest('dev'), env: env(github, room) });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.deepEqual(body.removed, {
      'bucket-list': 1,
      notes: 1,
      journal: 1,
      wishes: 1,
      'our-songs': 1,
      'watch-queue': 2,
      'would-you-rather': 1,
      plant: 2,
      hugs: 1,
      notifications: 2,
      'custom-moods': 1,
      'daily-questions': 1,
      calendar: 1,
      timeline: 1,
      apart: 1,
      heart: 2
    });
    // The wishlist held only Alex's item, so it was read but never written.
    assert.deepEqual(github.puts.map(put => put.path).sort(), Object.keys(seeds).filter(path => path !== 'data/wishlist.json').sort());
    const byPath = Object.fromEntries(github.puts.map(put => [put.path, put.saved]));
    assert.deepEqual(byPath['data/bucket-list.json'].items.map(item => item.id), ['a', 'c']);
    assert.deepEqual(byPath['data/notes.json'].notes.map(note => note.id), ['n1']);
    assert.deepEqual(byPath['data/our-songs.json'].songs.map(song => song.id), ['s2']);
    assert.deepEqual(byPath['data/watch-queue.json'].queue.map(video => video.id), ['v2']);
    assert.equal(byPath['data/watch-queue.json'].nowPlaying, null);
    assert.deepEqual(byPath['data/would-you-rather.json'].days, { '2026-12-22': { Alex: 'a' } });
    assert.equal(byPath['data/plant.json'].totalWaters, 3);
    assert.deepEqual(byPath['data/plant.json'].lastWatered, { Alex: '2026-12-22' });
    assert.equal(byPath['data/plant.json'].log.length, 1);
    assert.equal(byPath['data/hugs.json'].totalHugs, 3);
    assert.deepEqual(byPath['data/notifications.json'].items.map(item => item.id), ['n1']);
    assert.deepEqual(byPath['data/daily-questions.json'].items[0].answers.map(a => a.by), ['Alex']);
    assert.deepEqual(byPath['data/calendar-events.json'].events['2026-12-25'].map(e => e.id), ['e1']);
    assert.deepEqual(byPath['data/heart.json'].jar.map(item => item.id), ['h1']);
    assert.deepEqual(byPath['data/heart.json'].quizzes[0].guesses, { Alex: 'A' });
    // The worker was asked to purge its own dev state.
    assert.equal(room.calls.length, 1);
    assert.deepEqual(room.calls[0], { action: 'clear-dev' });
    assert.deepEqual(body.worker, { ok: true, removed: { moods: 2, bathroom: 1, photos: 1, videos: 0 } });
    assert.match(body.warnings.join(' '), /Google Photos library/);
    assert.match(body.warnings.join(' '), /Whiteboard strokes live in D1/);
  });
});

test('a worker failure warns but still clears the GitHub stores', async () => {
  const seeds = {
    'data/bucket-list.json': { items: [{ id: 'd', text: 'Dev’s item', addedBy: 'dev' }] }
  };
  const room = makeRoom({ ok: false, error: 'Room unavailable' }, 503);
  const github = makeGitHub(seeds);
  await withFetch(github.fetchStub, async () => {
    const res = await onRequestPost({ request: await sessionRequest('dev'), env: env(github, room) });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.deepEqual(body.removed, { 'bucket-list': 1 });
    assert.equal(body.worker.ok, false);
    assert.match(body.warnings.join(' '), /live room could not clear/);
  });
});

test('a damaged store is left alone and warned about, the rest still clear', async () => {
  const seeds = {
    'data/bucket-list.json': { items: [{ id: 'd', text: 'Dev’s item', addedBy: 'dev' }] },
    'data/notes.json': 'this is not json{{{'
  };
  const room = makeRoom({ ok: true, removed: {} });
  const github = makeGitHub(seeds);
  await withFetch(github.fetchStub, async () => {
    const res = await onRequestPost({ request: await sessionRequest('dev'), env: env(github, room) });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.removed, { 'bucket-list': 1 });
    assert.equal(github.puts.length, 1);
    assert.match(body.warnings.join(' '), /data\/notes\.json/);
  });
});
