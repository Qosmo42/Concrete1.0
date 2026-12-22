import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onRequestGet,
  onRequestPost,
  perthToday,
  defaultState,
  normalizeState,
  applyHug
} from '../functions/api/hugs.js';

// The hugs API talks to GitHub; here fetch is stubbed so the
// handler can be exercised end to end.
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
  return new Request('https://example.com/api/hugs', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/hugs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

test('perthToday is a YYYY-MM-DD date in Perth', () => {
  assert.equal(perthToday(new Date('2026-11-30T15:00:00Z')), '2026-11-30');
  assert.equal(perthToday(new Date('2026-11-30T17:00:00Z')), '2026-12-01');
});

test('applyHug records a hug with no daily limit', () => {
  const state = defaultState();
  const once = applyHug(state, 'Alex', '2026-12-06T01:00:00.000Z');
  assert.equal(once.totalHugs, 1);
  assert.equal(once.log.length, 1);
  assert.equal(once.log[0].by, 'Alex');
  // A second hug straight away counts too — hugs are unlimited.
  const twice = applyHug(once, 'Alex', '2026-12-06T01:01:00.000Z');
  assert.equal(twice.totalHugs, 2);
  assert.equal(twice.log.length, 2);
  // Unknown users cannot hug.
  assert.equal(applyHug(state, 'Bob', '2026-12-06T01:00:00.000Z').totalHugs, 0);
  // The original state is untouched.
  assert.equal(state.totalHugs, 0);
});

test('normalizeState fills gaps and caps the log', () => {
  assert.deepEqual(normalizeState(null), { totalHugs: 0, log: [] });
  assert.equal(normalizeState({ totalHugs: 5 }).totalHugs, 5);
  assert.equal(normalizeState({ totalHugs: -1 }).totalHugs, 0);
  const long = Array.from({ length: 250 }, () => ({ by: 'Alex', at: '2026-12-05T04:00:00.000Z' }));
  assert.equal(normalizeState({ totalHugs: 250, log: long }).log.length, 200);
});

test('GET returns the stored hugs, and fresh hugs when GitHub has none', async () => {
  const seeded = { totalHugs: 7, log: [{ by: 'Chloe', at: '2026-12-05T04:00:00.000Z' }] };
  const stub = makeFetch(seeded);
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestGet(ctx);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.totalHugs, 7);
    assert.equal(data.log.length, 1);
    assert.equal(data.sha, 'abc123');
  } finally {
    ctx.restore();
  }

  const missing = makeFetch(null);
  const ctx2 = context(missing.fetchStub);
  try {
    const res = await onRequestGet(ctx2);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.totalHugs, 0);
    assert.deepEqual(data.log, []);
  } finally {
    ctx2.restore();
  }
});

test('POST hug records a hug and saves it', async () => {
  const stub = makeFetch(defaultState());
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'hug', user: 'Chloe' }) });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.totalHugs, 1);
    assert.equal(data.log.length, 1);
    assert.equal(data.log[0].by, 'Chloe');
    const saved = stub.savedStore();
    assert.equal(saved.totalHugs, 1);
    assert.equal(saved.log[0].by, 'Chloe');

    // Another hug straight away works too.
    const res2 = await onRequestPost({ ...ctx, request: postRequest({ action: 'hug', user: 'Chloe' }) });
    const data2 = await res2.json();
    assert.equal(res2.status, 200);
    assert.equal(data2.totalHugs, 2);
  } finally {
    ctx.restore();
  }
});

test('POST hug rejects an unknown user', async () => {
  const stub = makeFetch(defaultState());
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'hug', user: 'Bob' }) });
    assert.equal(res.status, 400);
  } finally {
    ctx.restore();
  }
});

test('POST rejects unknown actions and bad JSON', async () => {
  const stub = makeFetch(defaultState());
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'squeeze' }) });
    assert.equal(res.status, 400);
    const bad = new Request('https://example.com/api/hugs', { method: 'POST', body: 'not json' });
    const res2 = await onRequestPost({ ...ctx, request: bad });
    assert.equal(res2.status, 400);
  } finally {
    ctx.restore();
  }
});

test('GET without GitHub config reports the problem', async () => {
  const res = await onRequestGet({ env: {} });
  assert.equal(res.status, 500);
  const data = await res.json();
  assert.match(data.error, /Missing GitHub/);
});
