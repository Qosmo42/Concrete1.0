import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost, normalizeBody, applyLetterEdit } from '../functions/api/open-when.js';

// The open-when API talks to GitHub; here fetch is stubbed so the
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
  return new Request('https://example.com/api/open-when', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/open-when', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

// Fixture letters written for this test only — the built-in letters are
// empty now (Alex writes his own), so the API is exercised with these.
const FIXTURE_LETTERS = [
  { id: 'miss-me', emoji: '💌', title: 'Open when you miss me', body: ['I miss you.', 'Second para here.', 'Third para here.'], written: '' },
  { id: 'bad-day', emoji: '🌧️', title: 'Open when you’re having a bad day', body: ['Bad day, huh?', 'Second para here.', 'Third para here.'], written: '' },
];
function seedStore() {
  return { letters: JSON.parse(JSON.stringify(FIXTURE_LETTERS)) };
}

test('normalizeBody splits textarea text on blank lines and trims', function () {
  assert.deepEqual(normalizeBody('Hi love.\n\nMiss you lots.'), ['Hi love.', 'Miss you lots.']);
  assert.deepEqual(normalizeBody('  One para with spaces.  '), ['One para with spaces.']);
  assert.deepEqual(normalizeBody(['  A  ', '', 'B']), ['A', 'B']);
  assert.equal(normalizeBody(''), null);
  assert.equal(normalizeBody('   \n\n   '), null);
  assert.deepEqual(normalizeBody('one'), ['one']);
  assert.equal(normalizeBody(new Array(11).fill('para')), null);
  assert.equal(normalizeBody('x'.repeat(2001)), null);
});

test('applyLetterEdit replaces only that letter, without mutating the original', function () {
  const letters = seedStore().letters;
  const updated = applyLetterEdit(letters, 'miss-me', 'My own words.\n\nSecond para.');
  assert.ok(updated);
  assert.equal(updated.find(function (l) { return l.id === 'miss-me'; }).body.join(' '), 'My own words. Second para.');
  assert.equal(letters.find(function (l) { return l.id === 'miss-me'; }).body[0], 'I miss you.');
  assert.equal(updated.length, letters.length);
  assert.equal(updated.find(function (l) { return l.id === 'bad-day'; }).body[0], letters.find(function (l) { return l.id === 'bad-day'; }).body[0]);
  assert.equal(applyLetterEdit(letters, 'no-such-letter', 'Hi'), null);
  assert.equal(applyLetterEdit(letters, 'miss-me', ''), null);
  assert.equal(applyLetterEdit(letters, 'miss-me', '   '), null);
});

test('GET returns the stored letters', async function () {
  const mock = makeFetch(seedStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.letters.length, 2);
    assert.equal(json.letters[0].id, 'miss-me');
  } finally {
    ctx.restore();
  }
});

test('Alex can rewrite a letter in his own words', async function () {
  const mock = makeFetch(seedStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'edit', id: 'bad-day', body: 'Rough day, huh?\n\nI love you, that is all.', user: 'Alex' })
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    const saved = mock.savedStore();
    const letter = saved.letters.find(function (l) { return l.id === 'bad-day'; });
    assert.deepEqual(letter.body, ['Rough day, huh?', 'I love you, that is all.']);
    assert.equal(letter.title, 'Open when you\u2019re having a bad day');
    assert.equal(saved.letters.length, 2);
  } finally {
    ctx.restore();
  }
});

test('Chloe cannot edit the letters, and bad edits are refused', async function () {
  const mock = makeFetch(seedStore());
  const ctx = context(mock.fetchStub);
  try {
    const forbidden = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'edit', id: 'miss-me', body: 'Not mine to write.', user: 'Chloe' })
    });
    assert.equal(forbidden.status, 403);

    const cases = [
      { action: 'edit', id: 'no-such-letter', body: 'Hi', user: 'Alex' },
      { action: 'edit', id: 'miss-me', body: '', user: 'Alex' },
      { action: 'edit', id: 'miss-me', body: '   ', user: 'Alex' },
      { action: 'edit', user: 'Alex' },
      { action: 'dance', id: 'miss-me', body: 'Hi', user: 'Alex' }
    ];
    for (const payload of cases) {
      const res = await onRequestPost({ env: ctx.env, request: postRequest(payload) });
      assert.equal(res.status === 400 || res.status === 404, true, JSON.stringify(payload));
    }
  } finally {
    ctx.restore();
  }
});
