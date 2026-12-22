import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeActor, isActor, isPartner } from '../functions/api/_gallery-auth.js';
import { onRequestPost as bucketPost } from '../functions/api/bucket-list.js';
import { onRequestPost as wishesPost } from '../functions/api/wishes.js';
import { onRequestPost as notesPost } from '../functions/api/notes.js';
import { onRequestPost as quizPost } from '../functions/api/know-me-quiz.js';
import { onRequestPost as openWhenPost } from '../functions/api/open-when.js';

// The dev test login can act on the site, but only ever on its own
// records. These tests exercise the GitHub-backed endpoints with the
// body-supplied actor (no session secret in the test env, so the
// session path is not in play here — see dev-clear.test.mjs for the
// session-authenticated half).

function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeFetch(initialStore) {
  let saved = null;
  let puts = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(initialStore)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    puts += 1;
    saved = JSON.parse(options.body);
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  return {
    fetchStub,
    puts: () => puts,
    savedStore: function () {
      return JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    }
  };
}

function context(mock) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = mock.fetchStub;
  return {
    env: { GITHUB_REPO: 'DinoLL288/Couples-Relationships', GITHUB_TOKEN: 'test-token', GITHUB_BRANCH: 'main' },
    restore: function () { globalThis.fetch = realFetch; }
  };
}

function postRequest(payload) {
  return new Request('https://example.com/api/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

test('actor model: normalizeActor, isActor and isPartner', () => {
  assert.equal(normalizeActor('Alex'), 'Alex');
  assert.equal(normalizeActor('Chloe'), 'Chloe');
  assert.equal(normalizeActor('dev'), 'dev');
  assert.equal(normalizeActor('Mallory'), 'Unknown');
  assert.equal(normalizeActor(null), 'Unknown');
  assert.equal(isActor('Alex'), true);
  assert.equal(isActor('Chloe'), true);
  assert.equal(isActor('dev'), true);
  assert.equal(isActor('Unknown'), false);
  assert.equal(isActor('Mallory'), false);
  assert.equal(isPartner('Alex'), true);
  assert.equal(isPartner('Chloe'), true);
  assert.equal(isPartner('dev'), false);
  assert.equal(isPartner('Unknown'), false);
});

test('dev can add a bucket-list item attributed to dev', async () => {
  const mock = makeFetch({ items: [] });
  const ctx = context(mock);
  try {
    const res = await bucketPost({
      env: ctx.env,
      request: postRequest({ action: 'add', text: 'Test the test login', addedBy: 'dev' })
    });
    assert.equal(res.status, 200);
    const saved = mock.savedStore();
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].addedBy, 'dev');
  } finally {
    ctx.restore();
  }
});

test('dev can add a wish and a note attributed to dev', async () => {
  const wishMock = makeFetch({ items: [] });
  const wishCtx = context(wishMock);
  try {
    const res = await wishesPost({
      env: wishCtx.env,
      request: postRequest({ action: 'add', text: 'A test wish', addedBy: 'dev' })
    });
    assert.equal(res.status, 200);
    assert.equal(wishMock.savedStore().items[0].addedBy, 'dev');
  } finally {
    wishCtx.restore();
  }

  const notesMock = makeFetch({ notes: [] });
  const notesCtx = context(notesMock);
  try {
    const res = await notesPost({
      env: notesCtx.env,
      request: postRequest({ note: { title: 'Test note', body: 'Hello from dev', author: 'dev' } })
    });
    assert.equal(res.status, 200);
    assert.equal(notesMock.savedStore().notes[0].author, 'dev');
  } finally {
    notesCtx.restore();
  }
});

test('dev cannot delete or toggle Alex’s bucket-list item, but can delete its own', async () => {
  const store = {
    items: [
      { id: 'a', text: 'Alex’s item', addedBy: 'Alex', addedAt: '2026-12-01T00:00:00.000Z', done: false, doneAt: null, doneBy: 'Unknown' },
      { id: 'd', text: 'Dev’s item', addedBy: 'dev', addedAt: '2026-12-01T00:00:00.000Z', done: false, doneAt: null, doneBy: 'Unknown' }
    ]
  };

  const removeMock = makeFetch(store);
  const removeCtx = context(removeMock);
  try {
    const res = await bucketPost({
      env: removeCtx.env,
      request: postRequest({ action: 'remove', id: 'a', by: 'dev' })
    });
    assert.equal(res.status, 403);
    assert.equal(removeMock.puts(), 0);
  } finally {
    removeCtx.restore();
  }

  const toggleMock = makeFetch(store);
  const toggleCtx = context(toggleMock);
  try {
    const res = await bucketPost({
      env: toggleCtx.env,
      request: postRequest({ action: 'toggle', id: 'a', done: true, doneBy: 'dev' })
    });
    assert.equal(res.status, 403);
    assert.equal(toggleMock.puts(), 0);
  } finally {
    toggleCtx.restore();
  }

  const ownMock = makeFetch(store);
  const ownCtx = context(ownMock);
  try {
    const res = await bucketPost({
      env: ownCtx.env,
      request: postRequest({ action: 'remove', id: 'd', by: 'dev' })
    });
    assert.equal(res.status, 200);
    const saved = ownMock.savedStore();
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].id, 'a');
  } finally {
    ownCtx.restore();
  }
});

test('dev cannot remove or grant Alex’s wish, but can remove its own', async () => {
  const store = {
    items: [
      { id: 'a', text: 'Alex’s wish', addedBy: 'Alex', addedAt: '2026-12-01T00:00:00.000Z', x: 10, y: 10, granted: false, grantedAt: null, grantedBy: 'Unknown' },
      { id: 'd', text: 'Dev’s wish', addedBy: 'dev', addedAt: '2026-12-01T00:00:00.000Z', x: 20, y: 20, granted: false, grantedAt: null, grantedBy: 'Unknown' }
    ]
  };

  const grantMock = makeFetch(store);
  const grantCtx = context(grantMock);
  try {
    const res = await wishesPost({
      env: grantCtx.env,
      request: postRequest({ action: 'grant', id: 'a', grantedBy: 'dev' })
    });
    assert.equal(res.status, 403);
    assert.equal(grantMock.puts(), 0);
  } finally {
    grantCtx.restore();
  }

  const removeMock = makeFetch(store);
  const removeCtx = context(removeMock);
  try {
    const denied = await wishesPost({
      env: removeCtx.env,
      request: postRequest({ action: 'remove', id: 'a', by: 'dev' })
    });
    assert.equal(denied.status, 403);
    const allowed = await wishesPost({
      env: removeCtx.env,
      request: postRequest({ action: 'remove', id: 'd', by: 'dev' })
    });
    assert.equal(allowed.status, 200);
    assert.equal(removeMock.savedStore().items.length, 1);
    assert.equal(removeMock.savedStore().items[0].id, 'a');
  } finally {
    removeCtx.restore();
  }
});

test('dev cannot delete Alex’s note, but can delete its own', async () => {
  const store = {
    notes: [
      { id: 'a', title: 'Alex’s note', body: 'Mine', author: 'Alex' },
      { id: 'd', title: 'Dev’s note', body: 'Test', author: 'dev' }
    ]
  };

  const deniedMock = makeFetch(store);
  const deniedCtx = context(deniedMock);
  try {
    const res = await notesPost({
      env: deniedCtx.env,
      request: postRequest({ action: 'delete', id: 'a', currentUser: 'dev' })
    });
    assert.equal(res.status, 403);
    assert.equal(deniedMock.puts(), 0);
  } finally {
    deniedCtx.restore();
  }

  const allowedMock = makeFetch(store);
  const allowedCtx = context(allowedMock);
  try {
    const res = await notesPost({
      env: allowedCtx.env,
      request: postRequest({ action: 'delete', id: 'd', currentUser: 'dev' })
    });
    assert.equal(res.status, 200);
    assert.equal(allowedMock.savedStore().notes.length, 1);
    assert.equal(allowedMock.savedStore().notes[0].id, 'a');
  } finally {
    allowedCtx.restore();
  }
});

test('dev cannot answer the know-me-quiz or edit open-when letters', async () => {
  const quizStore = {
    questions: [{ id: 'q1', text: 'Favourite colour?', options: ['Red', 'Blue', 'Green', 'Yellow'], about: 'Alex' }],
    answers: { Alex: { q1: 1 }, Chloe: {} },
    attempts: []
  };
  const quizMock = makeFetch(quizStore);
  const quizCtx = context(quizMock);
  try {
    const res = await quizPost({
      env: quizCtx.env,
      request: postRequest({ action: 'answer', id: 'q1', about: 'dev', by: 'dev', optionIndex: 0 })
    });
    assert.equal(res.status, 400);
    assert.equal(quizMock.puts(), 0);
  } finally {
    quizCtx.restore();
  }

  const lettersMock = makeFetch({ letters: [{ id: 'l1', title: 'When you miss me', body: 'Hi' }] });
  const lettersCtx = context(lettersMock);
  try {
    const res = await openWhenPost({
      env: lettersCtx.env,
      request: postRequest({ action: 'edit', id: 'l1', body: 'Rewritten by dev', user: 'dev' })
    });
    assert.equal(res.status, 403);
    assert.equal(lettersMock.puts(), 0);
  } finally {
    lettersCtx.restore();
  }
});
