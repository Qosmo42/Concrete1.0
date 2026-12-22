import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onRequestGet,
  onRequestPost,
  perthToday,
  defaultState,
  normalizeState,
  canPick,
  applyPick,
  isValidChoice
} from '../functions/api/would-you-rather.js';

// The API talks to GitHub; here fetch is stubbed so the handler can
// be exercised end to end.
function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeFetch(initialStore) {
  let saved = null;
  let current = initialStore;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      if (current === null) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    saved = JSON.parse(options.body);
    current = JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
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
  return new Request('https://example.com/api/would-you-rather', { method: 'GET' });
}

function postRequest(body) {
  return new Request('https://example.com/api/would-you-rather', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
}

test('perthToday is a YYYY-MM-DD Perth date', function () {
  assert.match(perthToday(new Date('2026-12-01T20:00:00Z')), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(perthToday(new Date('2026-12-01T20:00:00Z')), '2026-12-02');
});

test('isValidChoice accepts only a or b', function () {
  assert.equal(isValidChoice('a'), true);
  assert.equal(isValidChoice('b'), true);
  assert.equal(isValidChoice('c'), false);
  assert.equal(isValidChoice('A'), false);
  assert.equal(isValidChoice(''), false);
  assert.equal(isValidChoice(null), false);
});

test('normalizeState keeps valid picks and drops the rest', function () {
  assert.deepEqual(normalizeState(null), { days: {} });
  assert.deepEqual(normalizeState({ days: 'nope' }), { days: {} });
  assert.deepEqual(normalizeState({
    days: {
      '2026-12-02': { Alex: 'a', Chloe: 'b', Mallory: 'a' },
      '2026-12-01': { Alex: 'x' },
      '2026-06-01': { Alex: 'a', Chloe: 'a' },
    }
  }, '2026-12-02'), {
    days: { '2026-12-02': { Alex: 'a', Chloe: 'b' } }
  });
});

test('canPick and applyPick enforce one pick per person per day', function () {
  const today = '2026-12-02';
  const state = defaultState();
  assert.equal(canPick(state, 'Alex', today), true);
  assert.equal(canPick(state, 'Nobody', today), false);
  const after = applyPick(state, 'Alex', today, 'a');
  assert.deepEqual(after.days[today], { Alex: 'a' });
  assert.equal(canPick(after, 'Alex', today), false);
  assert.equal(canPick(after, 'Chloe', today), true);
  // A second pick from the same person is ignored.
  assert.deepEqual(applyPick(after, 'Alex', today, 'b'), after);
  // A bad choice or a bad person changes nothing.
  assert.deepEqual(applyPick(after, 'Chloe', today, 'c'), after);
  assert.deepEqual(applyPick(after, 'Mallory', today, 'a'), after);
  // The other person can still pick, and the original state is untouched.
  const both = applyPick(after, 'Chloe', today, 'b');
  assert.deepEqual(both.days[today], { Alex: 'a', Chloe: 'b' });
  assert.deepEqual(after.days[today], { Alex: 'a' });
});

test('GET returns the stored picks', async function () {
  const store = { days: { '2026-12-01': { Alex: 'a', Chloe: 'a' } } };
  const made = makeFetch(store);
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: getRequest() });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.deepEqual(data.days, store.days);
    assert.equal(data.sha, 'abc123');
  } finally {
    ctx.restore();
  }
});

test('GET returns an empty state when the file does not exist yet', async function () {
  const made = makeFetch(null);
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: getRequest() });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.deepEqual(data.days, {});
  } finally {
    ctx.restore();
  }
});

test('GET fails cleanly without GitHub configuration', async function () {
  const res = await onRequestGet({ env: {}, request: getRequest() });
  assert.equal(res.status, 500);
  const data = await res.json();
  assert.match(data.error, /GitHub/);
});

test('POST pick saves one pick per person and both can pick the same day', async function () {
  const made = makeFetch({ days: {} });
  const ctx = context(made.fetchStub);
  try {
    const first = await onRequestPost({ ...ctx, request: postRequest({ action: 'pick', user: 'Alex', choice: 'a' }) });
    assert.equal(first.status, 200);
    const firstData = await first.json();
    assert.equal(firstData.ok, true);
    const today = perthToday();
    assert.equal(firstData.days[today].Alex, 'a');

    const second = await onRequestPost({ ...ctx, request: postRequest({ action: 'pick', user: 'Chloe', choice: 'a' }) });
    assert.equal(second.status, 200);
    const secondData = await second.json();
    assert.equal(secondData.days[today].Chloe, 'a');
    assert.deepEqual(made.savedStore().days[today], { Alex: 'a', Chloe: 'a' });
  } finally {
    ctx.restore();
  }
});

test('POST pick rejects a second pick the same day', async function () {
  const today = perthToday();
  const made = makeFetch({ days: { [today]: { Alex: 'a' } } });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'pick', user: 'Alex', choice: 'b' }) });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.match(data.error, /Already picked/);
  } finally {
    ctx.restore();
  }
});

test('POST pick rejects an unknown person or a bad choice', async function () {
  const made = makeFetch({ days: {} });
  const ctx = context(made.fetchStub);
  try {
    const badUser = await onRequestPost({ ...ctx, request: postRequest({ action: 'pick', user: 'Mallory', choice: 'a' }) });
    assert.equal(badUser.status, 400);
    const badChoice = await onRequestPost({ ...ctx, request: postRequest({ action: 'pick', user: 'Alex', choice: 'c' }) });
    assert.equal(badChoice.status, 400);
    const unknown = await onRequestPost({ ...ctx, request: postRequest({ action: 'dance', user: 'Alex' }) });
    assert.equal(unknown.status, 400);
  } finally {
    ctx.restore();
  }
});

test('POST rejects malformed JSON', async function () {
  const made = makeFetch({ days: {} });
  const ctx = context(made.fetchStub);
  try {
    const req = new Request('https://example.com/api/would-you-rather', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json'
    });
    const res = await onRequestPost({ ...ctx, request: req });
    assert.equal(res.status, 400);
  } finally {
    ctx.restore();
  }
});
