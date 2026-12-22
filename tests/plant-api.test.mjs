import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onRequestGet,
  onRequestPost,
  perthToday,
  defaultState,
  normalizeState,
  canWaterToday,
  applyWater,
  isValidName
} from '../functions/api/plant.js';

// The plant API talks to GitHub; here fetch is stubbed so the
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
  return new Request('https://example.com/api/plant', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/plant', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

test('perthToday is a YYYY-MM-DD date in Perth', () => {
  assert.equal(perthToday(new Date('2026-11-30T15:00:00Z')), '2026-11-30');
  assert.equal(perthToday(new Date('2026-11-30T17:00:00Z')), '2026-12-01');
});

test('canWaterToday allows one water per person per day', () => {
  const state = defaultState('2026-12-01');
  assert.equal(canWaterToday(state, 'Alex', '2026-12-01'), true);
  const watered = applyWater(state, 'Alex', '2026-12-01', '2026-12-01T01:00:00.000Z');
  assert.equal(watered.totalWaters, 1);
  assert.equal(watered.lastWatered.Alex, '2026-12-01');
  assert.equal(canWaterToday(watered, 'Alex', '2026-12-01'), false);
  assert.equal(canWaterToday(watered, 'Chloe', '2026-12-01'), true);
  assert.equal(canWaterToday(watered, 'Alex', '2026-12-02'), true);
  // A second water the same day changes nothing.
  assert.deepEqual(applyWater(watered, 'Alex', '2026-12-01'), watered);
  // Unknown users cannot water.
  assert.equal(canWaterToday(state, 'Bob', '2026-12-01'), false);
  assert.equal(applyWater(state, 'Bob', '2026-12-01').totalWaters, 0);
});

test('isValidName needs a short non-empty name', () => {
  assert.equal(isValidName('Fernie'), true);
  assert.equal(isValidName(''), false);
  assert.equal(isValidName('   '), false);
  assert.equal(isValidName('x'.repeat(31)), false);
  assert.equal(isValidName('x'.repeat(30)), true);
  assert.equal(isValidName(null), false);
});

test('GET returns the stored plant, and a fresh plant when GitHub has none', async () => {
  const seeded = { name: 'Fernie', plantedAt: '2026-12-01', totalWaters: 4, lastWatered: { Alex: '2026-12-01' }, log: [] };
  const stub = makeFetch(seeded);
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestGet(ctx);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.name, 'Fernie');
    assert.equal(data.totalWaters, 4);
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
    assert.equal(data.totalWaters, 0);
    assert.equal(data.name, '');
    assert.deepEqual(data.lastWatered, {});
  } finally {
    ctx2.restore();
  }
});

test('POST water records one watering and refuses a second the same day', async () => {
  const today = perthToday();
  const stub = makeFetch(defaultState('2026-12-01'));
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'water', user: 'Alex' }) });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.totalWaters, 1);
    assert.equal(data.lastWatered.Alex, today);
    const saved = stub.savedStore();
    assert.equal(saved.totalWaters, 1);
    assert.equal(saved.log.length, 1);
    assert.equal(saved.log[0].by, 'Alex');

    // Same person, same day: refused, and nothing is saved twice.
    const res2 = await onRequestPost({ ...ctx, request: postRequest({ action: 'water', user: 'Alex' }) });
    assert.equal(res2.status, 400);
    const data2 = await res2.json();
    assert.match(data2.error, /Already watered today/);
  } finally {
    ctx.restore();
  }
});

test('POST water rejects an unknown user', async () => {
  const stub = makeFetch(defaultState('2026-12-01'));
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'water', user: 'Bob' }) });
    assert.equal(res.status, 400);
  } finally {
    ctx.restore();
  }
});

test('POST rename saves a name and rejects an empty one', async () => {
  const stub = makeFetch(defaultState('2026-12-01'));
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'rename', user: 'Chloe', name: 'Fernie' }) });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.name, 'Fernie');
    assert.equal(stub.savedStore().name, 'Fernie');

    const bad = await onRequestPost({ ...ctx, request: postRequest({ action: 'rename', user: 'Chloe', name: '   ' }) });
    assert.equal(bad.status, 400);
  } finally {
    ctx.restore();
  }
});

test('POST rejects unknown actions and bad JSON', async () => {
  const stub = makeFetch(defaultState('2026-12-01'));
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'prune' }) });
    assert.equal(res.status, 400);
    const bad = new Request('https://example.com/api/plant', { method: 'POST', body: 'not json' });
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
