import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost, starPosition as endpointStarPosition } from '../functions/api/wishes.js';
import { starPosition, sortWishes } from '../assets/js/wishes.js';

// The wishes API talks to GitHub; here fetch is stubbed so the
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
  return new Request('https://example.com/api/wishes', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/wishes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

test('star positions are deterministic and inside the sky', function () {
  for (const id of ['a', 'b', 'wish-1', '550e8400-e29b-41d4-a716-446655440000', '']) {
    const first = starPosition(id);
    const second = starPosition(id);
    assert.deepEqual(first, second, `position moved for ${id}`);
    assert.ok(first.x >= 4 && first.x <= 96, `x out of bounds for ${id}: ${first.x}`);
    assert.ok(first.y >= 6 && first.y <= 88, `y out of bounds for ${id}: ${first.y}`);
  }
  // Different wishes land in different spots.
  const positions = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(id => JSON.stringify(starPosition(id))));
  assert.ok(positions.size > 1, 'every wish landed in the same spot');
});

test('client and endpoint agree on a wish star position', function () {
  for (const id of ['wish-1', 'wish-2', '550e8400-e29b-41d4-a716-446655440000']) {
    assert.deepEqual(starPosition(id), endpointStarPosition(id), `mismatch for ${id}`);
  }
});

test('sortWishes puts ungranted wishes first, then granted most recent first', function () {
  const items = [
    { id: 'g1', text: 'old granted', granted: true, grantedAt: '2026-11-27T01:00:00.000Z', addedAt: '2026-11-27T00:00:00.000Z' },
    { id: 'u1', text: 'first wish', granted: false, addedAt: '2026-11-27T00:00:00.000Z' },
    { id: 'g2', text: 'new granted', granted: true, grantedAt: '2026-11-28T01:00:00.000Z', addedAt: '2026-11-27T00:00:00.000Z' },
    { id: 'u2', text: 'second wish', granted: false, addedAt: '2026-11-28T00:00:00.000Z' }
  ];
  assert.deepEqual(sortWishes(items).map(v => v.id), ['u1', 'u2', 'g2', 'g1']);
  assert.equal(items[0].id, 'g1', 'sortWishes mutated its input');
});

test('GET returns the stored wishes', async function () {
  const store = {
    items: [
      { id: 'a', text: 'Dance in the rain', addedBy: 'Alex', addedAt: '2026-11-27T00:00:00.000Z', x: 12.3, y: 45.6, granted: false, grantedAt: null, grantedBy: 'Unknown' },
      { id: 'b', text: 'See the northern lights', addedBy: 'Chloe', addedAt: '2026-11-27T00:00:00.000Z', x: 70, y: 20, granted: true, grantedAt: '2026-11-27T01:00:00.000Z', grantedBy: 'Alex' }
    ]
  };
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.items.length, 2);
    assert.equal(json.items[0].text, 'Dance in the rain');
    assert.equal(json.items[1].granted, true);
    assert.equal(json.items[1].grantedBy, 'Alex');
  } finally {
    ctx.restore();
  }
});

test('add stores a wish with a server-side star position, ungranted', async function () {
  const mock = makeFetch({ items: [] });
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', text: '  Dance in the rain  ', addedBy: 'Chloe' })
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    const saved = mock.savedStore();
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].text, 'Dance in the rain');
    assert.equal(saved.items[0].addedBy, 'Chloe');
    assert.equal(saved.items[0].granted, false);
    assert.equal(saved.items[0].grantedAt, null);
    assert.deepEqual(
      { x: saved.items[0].x, y: saved.items[0].y },
      endpointStarPosition(saved.items[0].id),
      'stored position does not match the deterministic position for the id'
    );
  } finally {
    ctx.restore();
  }
});

test('grant marks a wish granted with who granted it, and ungrant clears it', async function () {
  const store = {
    items: [{ id: 'a', text: 'Dance in the rain', addedBy: 'Alex', addedAt: '2026-11-27T00:00:00.000Z', x: 12.3, y: 45.6, granted: false, grantedAt: null, grantedBy: 'Unknown' }]
  };
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    const grantRes = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'grant', id: 'a', grantedBy: 'Chloe' })
    });
    assert.equal(grantRes.status, 200);
    const granted = mock.savedStore().items[0];
    assert.equal(granted.granted, true);
    assert.equal(granted.grantedBy, 'Chloe');
    assert.ok(granted.grantedAt);

    const ungrantRes = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'ungrant', id: 'a' })
    });
    assert.equal(ungrantRes.status, 200);
    const ungranted = mock.savedStore().items[0];
    assert.equal(ungranted.granted, false);
    assert.equal(ungranted.grantedAt, null);
    assert.equal(ungranted.grantedBy, 'Unknown');
  } finally {
    ctx.restore();
  }
});

test('remove deletes the wish', async function () {
  const store = {
    items: [
      { id: 'a', text: 'Dance in the rain', addedBy: 'Alex', addedAt: '2026-11-27T00:00:00.000Z', x: 12.3, y: 45.6, granted: false, grantedAt: null, grantedBy: 'Unknown' },
      { id: 'b', text: 'See the northern lights', addedBy: 'Chloe', addedAt: '2026-11-27T00:00:00.000Z', x: 70, y: 20, granted: false, grantedAt: null, grantedBy: 'Unknown' }
    ]
  };
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'a' })
    });
    assert.equal(res.status, 200);
    const saved = mock.savedStore();
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].id, 'b');
  } finally {
    ctx.restore();
  }
});

test('add rejects empty text and unknown actions return 400; missing ids return 404', async function () {
  const cases = [
    { payload: { action: 'add', text: '   ' }, status: 400 },
    { payload: { action: 'add' }, status: 400 },
    { payload: { action: 'dance' }, status: 400 },
    { payload: { action: 'grant', id: 'missing', grantedBy: 'Alex' }, status: 404 },
    { payload: { action: 'ungrant', id: 'missing' }, status: 404 },
    { payload: { action: 'remove', id: 'missing' }, status: 404 }
  ];
  for (const { payload, status } of cases) {
    const mock = makeFetch({ items: [] });
    const ctx = context(mock.fetchStub);
    try {
      const res = await onRequestPost({ env: ctx.env, request: postRequest(payload) });
      assert.equal(res.status, status, JSON.stringify(payload));
    } finally {
      ctx.restore();
    }
  }
});

test('GET returns an empty list when the store file does not exist yet', async function () {
  const fetchStub = async function () {
    return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchStub;
  try {
    const res = await onRequestGet({ env: { GITHUB_REPO: 'DinoLL288/Couples-Relationships', GITHUB_TOKEN: 'test-token' }, request: getRequest() });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.deepEqual(json.items, []);
  } finally {
    globalThis.fetch = realFetch;
  }
});
