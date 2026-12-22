import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/timeline.js';

// The timeline API talks to GitHub; here fetch is stubbed so the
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
  return new Request('https://example.com/api/timeline', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/timeline', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

const existing = { id: 'm1', date: '2026-12-20', title: 'We started Dating', body: '', photo: '', photoRef: null, author: 'Alex', createdAt: '2026-12-21T09:47:18.936Z' };
const GOOGLE_REF = { id: '11111111-2222-3333-4444-555555555555', provider: 'google-photos', mediaItemId: 'AF1QipOabc123_-xyz' };
const B2_REF = { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', provider: 'b2' };

test('GET returns moments', async () => {
  const { fetchStub } = makeFetch({ moments: [existing] });
  const ctx = context(fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.moments.map(m => m.id), ['m1']);
    assert.equal(json.sha, 'abc123');
  } finally { ctx.restore(); }
});

test('add stores a moment with a Google Photos reference', async () => {
  const made = makeFetch({ moments: [existing] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: 'Beach day', body: '', photo: '', photoRef: GOOGLE_REF, author: 'Chloe' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.moment.photoRef, GOOGLE_REF);
    assert.equal(json.moment.photo, '');
    assert.equal(made.savedStore().moments.length, 2);
  } finally { ctx.restore(); }
});

test('add stores a B2 reference without a media item id', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: '', body: '', photo: '', photoRef: { ...B2_REF, mediaItemId: 'should-be-dropped' }, author: 'Alex' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.moment.photoRef, B2_REF);
    assert.equal('mediaItemId' in json.moment.photoRef, false);
  } finally { ctx.restore(); }
});

test('add accepts a moment with only a photo reference', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: '', body: '', photo: '', photoRef: GOOGLE_REF, author: 'Alex' }
    }) });
    assert.equal(res.status, 200);
  } finally { ctx.restore(); }
});

test('add rejects a photo reference with an unknown provider', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: 'Beach day', body: '', photo: '', photoRef: { id: GOOGLE_REF.id, provider: 'imgur' }, author: 'Sam' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.match(json.error, /gallery/);
  } finally { ctx.restore(); }
});

test('add rejects a Google Photos reference without a media item id', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: 'Beach day', body: '', photo: '', photoRef: { id: GOOGLE_REF.id, provider: 'google-photos' }, author: 'Alex' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.match(json.error, /gallery/);
  } finally { ctx.restore(); }
});

test('add rejects a photo reference with a bad id', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: 'Beach day', body: '', photo: '', photoRef: { id: 'not-a-uuid', provider: 'b2' }, author: 'Alex' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.match(json.error, /gallery/);
  } finally { ctx.restore(); }
});

test('add keeps the legacy photo URL working', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: 'Beach day', body: '', photo: 'https://example.com/photo.jpg', author: 'Alex' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.moment.photo, 'https://example.com/photo.jpg');
    assert.equal(json.moment.photoRef, null);
  } finally { ctx.restore(); }
});

test('add drops a photo URL that is not a safe link', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: '', body: '', photo: 'javascript:alert(1)', author: 'Alex' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.match(json.error, /photo, a title/);
  } finally { ctx.restore(); }
});

test('add rejects an unknown author', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: 'Beach day', body: '', photo: '', photoRef: GOOGLE_REF, author: 'Sam' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.match(json.error, /Chloe, Alex or dev/);
  } finally { ctx.restore(); }
});

test('add rejects a moment with nothing in it', async () => {
  const made = makeFetch({ moments: [] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({
      moment: { date: '2026-11-29', title: '', body: '', photo: '', author: 'Alex' }
    }) });
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.match(json.error, /photo, a title/);
  } finally { ctx.restore(); }
});

test('delete removes your own moment', async () => {
  const made = makeFetch({ moments: [existing] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'delete', id: 'm1', currentUser: 'Alex' }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.deepEqual(made.savedStore().moments, []);
  } finally { ctx.restore(); }
});

test('delete rejects someone else’s moment', async () => {
  const made = makeFetch({ moments: [existing] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'delete', id: 'm1', currentUser: 'Chloe' }) });
    const json = await res.json();
    assert.equal(res.status, 403);
  } finally { ctx.restore(); }
});

test('delete reports a missing moment', async () => {
  const made = makeFetch({ moments: [existing] });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'delete', id: 'nope', currentUser: 'Alex' }) });
    const json = await res.json();
    assert.equal(res.status, 404);
  } finally { ctx.restore(); }
});
