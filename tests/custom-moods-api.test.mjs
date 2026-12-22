import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost, isValidEmoji, isValidMoodName, BUILT_IN_EMOJIS } from '../functions/api/custom-moods.js';

// The custom-moods API talks to GitHub; here fetch is stubbed so the
// handler can be exercised end to end.
function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeFetch(initialStore) {
  let saved = null;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(initialStore)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    saved = JSON.parse(options.body);
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  return {
    fetchStub,
    savedStore: function () {
      return JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    }
  };
}

function context(stub) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = stub;
  return {
    env: { GITHUB_REPO: 'DinoLL288/Couples-Relationships', GITHUB_TOKEN: 'test-token', GITHUB_BRANCH: 'main' },
    restore: function () { globalThis.fetch = realFetch; }
  };
}

function getRequest() {
  return new Request('https://example.com/api/custom-moods', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/custom-moods', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

const first = { id: 'm1', emoji: '🫠', name: 'Melting', author: 'Alex', createdAt: '2026-11-29T10:00:00.000Z' };
const second = { id: 'm2', emoji: '🥹', name: 'Holding it together', author: 'Chloe', createdAt: '2026-11-30T10:00:00.000Z' };

test('GET returns moods in the order they were added', async () => {
  const { fetchStub } = makeFetch({ moods: [first, second] });
  const ctx = context(fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.moods.map(m => m.id), ['m1', 'm2']);
  } finally { ctx.restore(); }
});

test('GET returns an empty list when there are no custom moods', async () => {
  const { fetchStub } = makeFetch({ moods: [] });
  const ctx = context(fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.moods, []);
  } finally { ctx.restore(); }
});

test('GET drops stored moods with a bad emoji or name', async () => {
  const { fetchStub } = makeFetch({ moods: [first, { id: 'bad', emoji: 'ab', name: 'Not an emoji', author: 'Alex' }, { id: 'bad2', emoji: '😀', name: '', author: 'Alex' }] });
  const ctx = context(fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: getRequest() });
    const json = await res.json();
    assert.deepEqual(json.moods.map(m => m.id), ['m1']);
  } finally { ctx.restore(); }
});

test('GET reports missing GitHub configuration', async () => {
  const res = await onRequestGet({ env: {}, request: getRequest() });
  const json = await res.json();
  assert.equal(res.status, 500);
  assert.match(json.error, /Missing GitHub configuration/);
});

test('add stores a new custom mood and saves the store', async () => {
  const made = makeFetch({ moods: [first] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'add', user: 'Chloe', mood: { emoji: '🫶', name: 'Loved and safe' } }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.mood.emoji, '🫶');
    assert.equal(json.mood.name, 'Loved and safe');
    assert.equal(json.mood.author, 'Chloe');
    assert.equal(json.moods.length, 2);
    assert.equal(json.moods[1].id, json.mood.id);
    const saved = made.savedStore();
    assert.equal(saved.moods[1].name, 'Loved and safe');
  } finally { ctx.restore(); }
});

test('add normalises an unknown author', async () => {
  const made = makeFetch({ moods: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'add', user: 'Nobody', mood: { emoji: '🫶', name: 'Okay' } }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.mood.author, 'Unknown');
  } finally { ctx.restore(); }
});

test('add rejects a missing or multi-emoji face', async () => {
  for (const emoji of ['', '   ', 'ab', '12', '😀😀']) {
    const made = makeFetch({ moods: [] });
    const ctx = context(made.fetchStub);
    try {
      const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'add', user: 'Alex', mood: { emoji, name: 'Test' } }) });
      assert.equal(res.status, 400, `emoji ${JSON.stringify(emoji)} should be rejected`);
      const json = await res.json();
      assert.match(json.error, /single emoji/);
    } finally { ctx.restore(); }
  }
});

test('add rejects an empty or over-long name', async () => {
  for (const name of ['', '   ', 'x'.repeat(31)]) {
    const made = makeFetch({ moods: [] });
    const ctx = context(made.fetchStub);
    try {
      const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'add', user: 'Alex', mood: { emoji: '🫶', name } }) });
      assert.equal(res.status, 400, `name ${JSON.stringify(name)} should be rejected`);
    } finally { ctx.restore(); }
  }
});

test('add rejects an emoji that is already a mood', async () => {
  const made = makeFetch({ moods: [first] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'add', user: 'Chloe', mood: { emoji: '🫠', name: 'Also melting' } }) });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.match(json.error, /already a mood/);
  } finally { ctx.restore(); }
});

test('add rejects one of the 13 built-in emoji', async () => {
  for (const emoji of BUILT_IN_EMOJIS) {
    const made = makeFetch({ moods: [] });
    const ctx = context(made.fetchStub);
    try {
      const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'add', user: 'Alex', mood: { emoji, name: 'Copy' } }) });
      assert.equal(res.status, 400, `built-in ${emoji} should be rejected`);
    } finally { ctx.restore(); }
  }
});

test('add stops at 50 custom moods', async () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ id: `m${i}`, emoji: '🫠', name: `Mood ${i}`, author: 'Alex', createdAt: '2026-11-30T10:00:00.000Z' }));
  const made = makeFetch({ moods: many });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'add', user: 'Alex', mood: { emoji: '🫶', name: 'One too many' } }) });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.match(json.error, /Too many custom moods/);
  } finally { ctx.restore(); }
});

test('delete removes your own mood', async () => {
  const made = makeFetch({ moods: [first, second] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'delete', user: 'Alex', id: 'm1' }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.deepEqual(json.moods.map(m => m.id), ['m2']);
    assert.deepEqual(made.savedStore().moods.map(m => m.id), ['m2']);
  } finally { ctx.restore(); }
});

test('delete rejects someone else\'s mood', async () => {
  const made = makeFetch({ moods: [first, second] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'delete', user: 'Chloe', id: 'm1' }) });
    assert.equal(res.status, 403);
    const json = await res.json();
    assert.match(json.error, /only delete your own/);
  } finally { ctx.restore(); }
});

test('delete reports a missing mood', async () => {
  const made = makeFetch({ moods: [first] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'delete', user: 'Alex', id: 'nope' }) });
    assert.equal(res.status, 404);
  } finally { ctx.restore(); }
});

test('unknown action is rejected', async () => {
  const made = makeFetch({ moods: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'edit', user: 'Alex', id: 'm1' }) });
    assert.equal(res.status, 400);
  } finally { ctx.restore(); }
});

test('isValidEmoji accepts single emoji and rejects the rest', () => {
  assert.equal(isValidEmoji('🥰'), true);
  assert.equal(isValidEmoji('😶‍🌫️'), true);
  assert.equal(isValidEmoji('❤️'), true);
  assert.equal(isValidEmoji('🫶'), true);
  assert.equal(isValidEmoji(''), false);
  assert.equal(isValidEmoji('ab'), false);
  assert.equal(isValidEmoji('12'), false);
  assert.equal(isValidEmoji('😀😀'), false);
  assert.equal(isValidEmoji('😀 😀'), false);
  assert.equal(isValidEmoji(null), false);
});

test('isValidMoodName accepts a short name and rejects the rest', () => {
  assert.equal(isValidMoodName('Anxious but hopeful'), true);
  assert.equal(isValidMoodName('x'), true);
  assert.equal(isValidMoodName(''), false);
  assert.equal(isValidMoodName('   '), false);
  assert.equal(isValidMoodName('x'.repeat(31)), false);
  assert.equal(isValidMoodName('two\nlines'), false);
});

test('BUILT_IN_EMOJIS holds the 13 moods from the tracker', () => {
  assert.equal(BUILT_IN_EMOJIS.length, 13);
  assert.ok(BUILT_IN_EMOJIS.includes('🥰'));
  assert.ok(BUILT_IN_EMOJIS.includes('😭'));
});
