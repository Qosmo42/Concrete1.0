import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onRequestGet,
  onRequestPost,
  defaultState,
  normalizeState,
  createNotification,
  markNotificationRead,
  markAllRead,
  removeNotification,
  unreadCount,
  sortNotifications,
  isValidKind,
  isValidLink
} from '../functions/api/notifications.js';

// The notifications API talks to GitHub; here fetch is stubbed so the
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

function getRequest(user) {
  return new Request(`https://example.com/api/notifications?user=${user}`, { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/notifications', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

const hug = {
  kind: 'hug',
  from: 'Alex',
  to: 'Chloe',
  title: 'Alex sent you a hug 🤗',
  body: 'Tap to open hugs and hug them back.',
  link: 'hugs.html'
};

test('isValidKind and isValidLink accept only safe values', () => {
  assert.equal(isValidKind('hug'), true);
  assert.equal(isValidKind('two-truths'), true);
  assert.equal(isValidKind(''), false);
  assert.equal(isValidKind('Hug'), false);
  assert.equal(isValidKind('hug bomb'), false);
  assert.equal(isValidKind('a'.repeat(31)), false);
  assert.equal(isValidLink(''), true);
  assert.equal(isValidLink('hugs.html'), true);
  assert.equal(isValidLink('/wishes'), true);
  assert.equal(isValidLink('https://example.com'), false);
  assert.equal(isValidLink('//evil.com'), false);
  assert.equal(isValidLink('javascript:alert(1)'), false);
});

test('createNotification builds an unread item, and rejects bad input', () => {
  const result = createNotification(defaultState(), hug, '2026-12-15T00:00:00.000Z');
  assert.ok(result.item);
  assert.equal(result.item.kind, 'hug');
  assert.equal(result.item.to, 'Chloe');
  assert.equal(result.item.read, false);
  assert.equal(result.item.createdAt, '2026-12-15T00:00:00.000Z');
  assert.equal(result.state.items.length, 1);
  // Bad kind, bad link, unknown people and a missing title all fail.
  assert.equal(createNotification(defaultState(), { ...hug, kind: 'Hug!' }).item, null);
  assert.equal(createNotification(defaultState(), { ...hug, link: 'https://x.com' }).item, null);
  assert.equal(createNotification(defaultState(), { ...hug, from: 'Bob' }).item, null);
  assert.equal(createNotification(defaultState(), { ...hug, to: 'Bob' }).item, null);
  assert.equal(createNotification(defaultState(), { ...hug, title: '   ' }).item, null);
  // A long title is trimmed, not rejected.
  const long = createNotification(defaultState(), { ...hug, title: 'x'.repeat(200) });
  assert.equal(long.item.title.length, 120);
  // The original state is untouched.
  assert.equal(defaultState().items.length, 0);
});

test('createNotification caps the store, dropping oldest read first', () => {
  const read = Array.from({ length: 199 }, (_, i) => ({
    id: `read-${i}`, kind: 'general', from: 'Alex', to: 'Chloe',
    title: `old ${i}`, body: '', link: '', createdAt: '2026-12-01T00:00:00.000Z', read: true, readAt: '2026-12-01T01:00:00.000Z'
  }));
  const unread = {
    id: 'keep-me', kind: 'hug', from: 'Alex', to: 'Chloe',
    title: 'unread', body: '', link: '', createdAt: '2026-12-02T00:00:00.000Z', read: false, readAt: null
  };
  const state = { items: [...read, unread] };
  const result = createNotification(state, hug, '2026-12-15T00:00:00.000Z');
  assert.equal(result.state.items.length, 200);
  // The unread one survived; an old read one was dropped instead.
  assert.ok(result.state.items.some(item => item.id === 'keep-me'));
  assert.ok(!result.state.items.some(item => item.id === 'read-0'));
});

test('mark, read-all and remove only touch the recipient’s own items', () => {
  const created = createNotification(defaultState(), hug, '2026-12-15T00:00:00.000Z');
  const other = createNotification(created.state, { ...hug, from: 'Chloe', to: 'Alex' }, '2026-12-15T01:00:00.000Z');
  let state = other.state;
  const id = created.item.id;

  // Alex cannot mark Chloe's notification read.
  assert.equal(markNotificationRead(state, id, 'Alex').changed, false);
  // Chloe can, once; a second time changes nothing.
  const first = markNotificationRead(state, id, 'Chloe');
  assert.equal(first.changed, true);
  state = first.state;
  assert.equal(markNotificationRead(state, id, 'Chloe').changed, false);

  // One unread left for Alex, none for Chloe.
  assert.equal(unreadCount(state.items, 'Alex'), 1);
  assert.equal(unreadCount(state.items, 'Chloe'), 0);
  const all = markAllRead(state, 'Alex');
  assert.equal(all.count, 1);
  state = all.state;
  assert.equal(unreadCount(state.items, 'Alex'), 0);

  // Alex cannot remove Chloe's item; Chloe can remove her own.
  assert.equal(removeNotification(state, id, 'Alex').removed, false);
  const removed = removeNotification(state, id, 'Chloe');
  assert.equal(removed.removed, true);
  assert.equal(removed.state.items.length, 1);
});

test('sortNotifications is newest first and never mutates', () => {
  const a = { id: 'a', createdAt: '2026-12-15T01:00:00.000Z' };
  const b = { id: 'b', createdAt: '2026-12-15T03:00:00.000Z' };
  const c = { id: 'c', createdAt: '2026-12-15T02:00:00.000Z' };
  const list = [a, b, c];
  assert.deepEqual(sortNotifications(list).map(item => item.id), ['b', 'c', 'a']);
  assert.deepEqual(list.map(item => item.id), ['a', 'b', 'c']);
});

test('GET returns only that person’s notifications, newest first', async () => {
  const seeded = { items: [
    { ...hug, id: 'n1', createdAt: '2026-12-15T01:00:00.000Z', read: false, readAt: null },
    { ...hug, id: 'n2', from: 'Chloe', to: 'Alex', createdAt: '2026-12-15T02:00:00.000Z', read: false, readAt: null },
    { ...hug, id: 'n3', createdAt: '2026-12-15T03:00:00.000Z', read: true, readAt: '2026-12-15T04:00:00.000Z' }
  ] };
  const stub = makeFetch(seeded);
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: getRequest('Chloe') });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(data.items.map(item => item.id), ['n3', 'n1']);
    assert.equal(data.unread, 1);
    assert.equal(data.sha, 'abc123');
  } finally {
    ctx.restore();
  }

  const missing = makeFetch(null);
  const ctx2 = context(missing.fetchStub);
  try {
    const res = await onRequestGet({ ...ctx2, request: getRequest('Alex') });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(data.items, []);
    assert.equal(data.unread, 0);
  } finally {
    ctx2.restore();
  }
});

test('GET without a valid user is a 400', async () => {
  const stub = makeFetch(defaultState());
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: new Request('https://example.com/api/notifications', { method: 'GET' }) });
    assert.equal(res.status, 400);
    const res2 = await onRequestGet({ ...ctx, request: getRequest('Bob') });
    assert.equal(res2.status, 400);
  } finally {
    ctx.restore();
  }
});

test('POST create saves a notification and returns it', async () => {
  const stub = makeFetch(defaultState());
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'create', ...hug }) });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.item.kind, 'hug');
    assert.equal(data.item.to, 'Chloe');
    assert.equal(data.item.read, false);
    const saved = stub.savedStore();
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].title, hug.title);
  } finally {
    ctx.restore();
  }
});

test('POST create rejects bad input without saving', async () => {
  const stub = makeFetch(defaultState());
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'create', ...hug, title: '' }) });
    assert.equal(res.status, 400);
    const res2 = await onRequestPost({ ...ctx, request: postRequest({ action: 'create', ...hug, link: 'https://x.com' }) });
    assert.equal(res2.status, 400);
  } finally {
    ctx.restore();
  }
});

test('POST read, read-all and remove round-trip through the store', async () => {
  const seeded = { items: [
    { ...hug, id: 'n1', createdAt: '2026-12-15T01:00:00.000Z', read: false, readAt: null },
    { ...hug, id: 'n2', createdAt: '2026-12-15T02:00:00.000Z', read: false, readAt: null }
  ] };
  const stub = makeFetch(seeded);
  const ctx = context(stub.fetchStub);
  try {
    const read = await onRequestPost({ ...ctx, request: postRequest({ action: 'read', id: 'n1', user: 'Chloe' }) });
    assert.equal(read.status, 200);
    assert.equal(stub.savedStore().items.find(item => item.id === 'n1').read, true);

    // The wrong person gets a 404.
    const wrong = await onRequestPost({ ...ctx, request: postRequest({ action: 'read', id: 'n2', user: 'Alex' }) });
    assert.equal(wrong.status, 404);

    const all = await onRequestPost({ ...ctx, request: postRequest({ action: 'read-all', user: 'Chloe' }) });
    const allData = await all.json();
    assert.equal(all.status, 200);
    assert.equal(allData.read, 1);
    assert.equal(stub.savedStore().items.every(item => item.read), true);

    const removed = await onRequestPost({ ...ctx, request: postRequest({ action: 'remove', id: 'n2', user: 'Chloe' }) });
    assert.equal(removed.status, 200);
    assert.equal(stub.savedStore().items.length, 1);
    const gone = await onRequestPost({ ...ctx, request: postRequest({ action: 'remove', id: 'n2', user: 'Chloe' }) });
    assert.equal(gone.status, 404);
  } finally {
    ctx.restore();
  }
});

test('POST rejects unknown actions and bad JSON', async () => {
  const stub = makeFetch(defaultState());
  const ctx = context(stub.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'shout' }) });
    assert.equal(res.status, 400);
    const bad = new Request('https://example.com/api/notifications', { method: 'POST', body: 'not json' });
    const res2 = await onRequestPost({ ...ctx, request: bad });
    assert.equal(res2.status, 400);
  } finally {
    ctx.restore();
  }
});

test('GET without GitHub config reports the problem', async () => {
  const res = await onRequestGet({ env: {}, request: getRequest('Alex') });
  assert.equal(res.status, 500);
  const data = await res.json();
  assert.match(data.error, /Missing GitHub/);
});
