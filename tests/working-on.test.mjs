import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequestGet, onRequestPost, normalizeStore } from '../functions/api/working-on.js';
import { sortEntries, statusLabel, formatAddedDate, entryRow, escapeHtml, isSafeTestUrl } from '../assets/js/working-on.js';

// The working-on API talks to GitHub; here fetch is stubbed so
// the handler can be exercised end to end.
function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeFetch(initialStore) {
  let saved = null;
  let putCalls = 0;
  let getCalls = 0;
  let current = initialStore;
  let servedSha = 'abc123';
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      getCalls += 1;
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha: servedSha
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls += 1;
    saved = JSON.parse(options.body);
    // The PUT must carry the sha from the last GET, the right
    // branch and a Working on commit message — a missing or stale
    // sha is rejected as a conflict, like GitHub would.
    if (saved.sha !== servedSha) {
      return new Response(JSON.stringify({ message: 'sha mismatch' }), {
        status: 409, headers: { 'content-type': 'application/json' }
      });
    }
    if (saved.branch !== 'main') {
      return new Response(JSON.stringify({ message: 'wrong branch' }), {
        status: 400, headers: { 'content-type': 'application/json' }
      });
    }
    if (typeof saved.message !== 'string' || !saved.message.startsWith('Working on: ')) {
      return new Response(JSON.stringify({ message: 'bad commit message' }), {
        status: 400, headers: { 'content-type': 'application/json' }
      });
    }
    current = JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    servedSha = 'newsha';
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  return {
    fetchStub,
    putCount: function () { return putCalls; },
    getCount: function () { return getCalls; },
    savedStore: function () {
      return JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    },
    currentStore: function () { return current; }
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
  return new Request('https://example.com/api/working-on', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/working-on', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

function postRequestRaw(payload, contentType) {
  return new Request('https://example.com/api/working-on', {
    method: 'POST',
    headers: { 'content-type': contentType },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload)
  });
}

function entry(overrides) {
  return {
    id: 'e1',
    title: 'Our songs',
    description: 'Dedicate songs to each other.',
    testUrl: 'https://idea-our-songs.chloe-and-alex.pages.dev/',
    status: 'testing',
    addedAt: '2026-12-20T00:20:00+08:00',
    ...(overrides || {})
  };
}

function starterStore() {
  return { entries: [entry(), entry({ id: 'e2', title: 'Second thing', testUrl: 'https://example.com/preview', status: 'done', addedAt: '2026-12-19T10:00:00+08:00' })] };
}

test('GET returns the stored entries with their test links and statuses, and no sha', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.entries.length, 2);
    assert.equal(json.entries[0].testUrl, 'https://idea-our-songs.chloe-and-alex.pages.dev/');
    assert.equal(json.entries[0].status, 'testing');
    assert.equal(json.entries[1].status, 'done');
    assert.equal(json.sha, undefined);
  } finally {
    ctx.restore();
  }
});

test('GET returns an empty list when the store file does not exist yet', async function () {
  const fetchStub = async function (url, options) {
    return new Response(JSON.stringify({ message: 'Not Found' }), {
      status: 404, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.entries.length, 0);
    assert.equal(json.sha, undefined);
  } finally {
    ctx.restore();
  }
});

test('Alex can remove an entry, and it is gone from the saved store', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Alex' })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.id, 'e1');
    assert.equal(mock.savedStore().entries.length, 1);
    assert.equal(mock.savedStore().entries[0].id, 'e2');
  } finally {
    ctx.restore();
  }
});

test('removing an entry that is not there is a 404 and saves nothing', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'nope', by: 'Alex' })
    });
    assert.equal(res.status, 404);
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('remove succeeds on retry when the entry is already gone', async function () {
  let getCalls = 0;
  let putCalls = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      getCalls += 1;
      const store = getCalls === 1
        ? starterStore()
        : { entries: [entry({ id: 'e2', title: 'Second thing', testUrl: 'https://example.com/preview', status: 'done', addedAt: '2026-12-19T10:00:00+08:00' })] };
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(store)),
        sha: getCalls === 1 ? 'abc123' : 'def456'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls += 1;
    // Someone else saved between our read and our write.
    return new Response(JSON.stringify({ message: 'sha mismatch' }), {
      status: 409, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Alex' })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.id, 'e1');
    // Only the first PUT happened — the retry found the entry
    // already gone and counted that as success.
    assert.equal(putCalls, 1);
  } finally {
    ctx.restore();
  }
});

test('Chloe cannot remove or mark done — only Alex can change the board', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const remove = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Chloe' })
    });
    assert.equal(remove.status, 403);
    const mark = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'set-status', id: 'e1', status: 'done', by: 'Chloe' })
    });
    assert.equal(mark.status, 403);
    const stranger = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Sam' })
    });
    assert.equal(stranger.status, 403);
    // Nothing was saved by any of those — and the validation runs
    // before any GitHub read, so no read happened either.
    assert.equal(mock.putCount(), 0);
    assert.equal(mock.getCount(), 0);
    assert.equal(mock.currentStore().entries.length, 2);
  } finally {
    ctx.restore();
  }
});

test('a non-Alex caller sending an unknown action gets 403, not 400', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'dance', by: 'Chloe' })
    });
    assert.equal(res.status, 403);
    assert.equal(mock.putCount(), 0);
    assert.equal(mock.getCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('a POST that is not application/json is rejected before any GitHub read', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequestRaw({ action: 'remove', id: 'e1', by: 'Alex' }, 'text/plain')
    });
    assert.equal(res.status, 400);
    assert.equal(mock.putCount(), 0);
    assert.equal(mock.getCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('Alex can mark an entry done and back to testing', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const done = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'set-status', id: 'e1', status: 'done', by: 'Alex' })
    });
    const doneJson = await done.json();
    assert.equal(done.status, 200);
    assert.equal(doneJson.status, 'done');
    assert.equal(mock.savedStore().entries.find(e => e.id === 'e1').status, 'done');

    const back = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'set-status', id: 'e1', status: 'testing', by: 'Alex' })
    });
    assert.equal(back.status, 200);
    assert.equal(mock.savedStore().entries.find(e => e.id === 'e1').status, 'testing');
  } finally {
    ctx.restore();
  }
});

test('marking an entry with the status it already has saves nothing', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'set-status', id: 'e1', status: 'testing', by: 'Alex' })
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).status, 'testing');
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('set-status rejects a bad status, an unknown entry and an unknown action', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const badStatus = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'set-status', id: 'e1', status: 'soon', by: 'Alex' })
    });
    assert.equal(badStatus.status, 400);
    const missing = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'set-status', id: 'nope', status: 'done', by: 'Alex' })
    });
    assert.equal(missing.status, 404);
    const unknown = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', title: 'Sneaky', by: 'Alex' })
    });
    assert.equal(unknown.status, 400);
    // None of those saved anything.
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('a damaged store fails loudly instead of being wiped by the next save', async function () {
  const mock = makeFetch({ nope: true });
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 500);
    // The client sees a generic message; the real error is logged
    // server-side instead of leaking GitHub details.
    assert.equal(json.error, 'The list could not load right now');
  } finally {
    ctx.restore();
  }
});

test('an entry that fails validation fails the read instead of being dropped and erased', async function () {
  const badLink = starterStore();
  badLink.entries.push(entry({ id: 'e-bad', testUrl: 'javascript:alert(1)' }));
  const mockLink = makeFetch(badLink);
  const ctxLink = context(mockLink.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxLink.env, request: getRequest() });
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error, 'The list could not load right now');
  } finally {
    ctxLink.restore();
  }

  const badStatus = starterStore();
  badStatus.entries.push(entry({ id: 'e-bad', status: 'soon' }));
  const mockStatus = makeFetch(badStatus);
  const ctxStatus = context(mockStatus.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxStatus.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxStatus.restore();
  }

  const noLink = starterStore();
  noLink.entries.push(entry({ id: 'e-bad', testUrl: '' }));
  const mockNoLink = makeFetch(noLink);
  const ctxNoLink = context(mockNoLink.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxNoLink.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxNoLink.restore();
  }
});

test('an entry with a missing id or a missing or invalid addedAt fails the read', async function () {
  const noId = starterStore();
  noId.entries.push(entry({ id: undefined, title: 'No id' }));
  const mockNoId = makeFetch(noId);
  const ctxNoId = context(mockNoId.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxNoId.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxNoId.restore();
  }

  const noDate = starterStore();
  noDate.entries.push(entry({ id: 'e-bad', addedAt: undefined }));
  const mockNoDate = makeFetch(noDate);
  const ctxNoDate = context(mockNoDate.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxNoDate.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxNoDate.restore();
  }

  const badDate = starterStore();
  badDate.entries.push(entry({ id: 'e-bad', addedAt: 'not-a-date' }));
  const mockBadDate = makeFetch(badDate);
  const ctxBadDate = context(mockBadDate.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxBadDate.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxBadDate.restore();
  }
});

test('over-length titles and descriptions are rejected, not truncated', async function () {
  const longTitle = starterStore();
  longTitle.entries.push(entry({ id: 'e-bad', title: 'x'.repeat(121) }));
  const mockTitle = makeFetch(longTitle);
  const ctxTitle = context(mockTitle.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxTitle.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxTitle.restore();
  }

  const longDescription = starterStore();
  longDescription.entries.push(entry({ id: 'e-bad', description: 'y'.repeat(301) }));
  const mockDescription = makeFetch(longDescription);
  const ctxDescription = context(mockDescription.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxDescription.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxDescription.restore();
  }
});

test('ftp: and data: test URLs are rejected', async function () {
  const ftp = starterStore();
  ftp.entries.push(entry({ id: 'e-bad', testUrl: 'ftp://example.com/preview' }));
  const mockFtp = makeFetch(ftp);
  const ctxFtp = context(mockFtp.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxFtp.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxFtp.restore();
  }

  const data = starterStore();
  data.entries.push(entry({ id: 'e-bad', testUrl: 'data:text/html,<h1>hi</h1>' }));
  const mockData = makeFetch(data);
  const ctxData = context(mockData.fetchStub);
  try {
    const res = await onRequestGet({ env: ctxData.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctxData.restore();
  }
});

test('a test URL over 500 characters is rejected', async function () {
  const long = starterStore();
  long.entries.push(entry({ id: 'e-bad', testUrl: 'https://example.com/' + 'a'.repeat(490) }));
  const mock = makeFetch(long);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctx.restore();
  }
});

test('extra fields on an entry survive a save', async function () {
  const store = starterStore();
  store.entries[0].prLink = 'https://github.com/DinoLL288/Couples-Relationships/pull/1';
  store.entries[0].notes = 'Ask Chloe what she thinks of the new page.';
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    const getRes = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal((await getRes.json()).entries[0].prLink, 'https://github.com/DinoLL288/Couples-Relationships/pull/1');
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e2', by: 'Alex' })
    });
    assert.equal(res.status, 200);
    const saved = mock.savedStore().entries[0];
    assert.equal(saved.prLink, 'https://github.com/DinoLL288/Couples-Relationships/pull/1');
    assert.equal(saved.notes, 'Ask Chloe what she thinks of the new page.');
  } finally {
    ctx.restore();
  }
});

test('a GitHub error other than 404 on read gives a 500', async function () {
  const fetchStub = async function (url, options) {
    return new Response(JSON.stringify({ message: 'Server Error' }), {
      status: 500, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const getRes = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(getRes.status, 500);
    assert.equal((await getRes.json()).error, 'The list could not load right now');
    const postRes = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Alex' })
    });
    assert.equal(postRes.status, 500);
    assert.equal((await postRes.json()).error, 'Could not save — please try again');
  } finally {
    ctx.restore();
  }
});

test('two entries with the same id fail the read', async function () {
  const dup = starterStore();
  dup.entries.push(entry({ id: 'e1', title: 'Copy?' }));
  const mock = makeFetch(dup);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 500);
  } finally {
    ctx.restore();
  }
});

test('missing GitHub configuration gives a generic error, not the config detail', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const noConfig = { GITHUB_REPO: '', GITHUB_TOKEN: '', GITHUB_BRANCH: 'main' };
    const getRes = await onRequestGet({ env: noConfig, request: getRequest() });
    assert.equal(getRes.status, 500);
    assert.equal((await getRes.json()).error, 'The list could not load right now');
    const postRes = await onRequestPost({
      env: noConfig,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Alex' })
    });
    assert.equal(postRes.status, 500);
    assert.equal((await postRes.json()).error, 'Could not save — please try again');
  } finally {
    ctx.restore();
  }
});

test('a stale write retries after re-reading, so the other person\'s save survives', async function () {
  let current = starterStore();
  let putCalls = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls += 1;
    if (putCalls === 1) {
      // Someone else saved between our read and our write: the PUT
      // is rejected as stale, and the other save lands meanwhile.
      current = {
        entries: [...current.entries, entry({ id: 'e3', title: 'New thing', testUrl: 'https://example.com/new' })]
      };
      return new Response(JSON.stringify({ message: 'sha mismatch' }), {
        status: 409, headers: { 'content-type': 'application/json' }
      });
    }
    const saved = JSON.parse(options.body);
    assert.equal(saved.sha, 'abc123');
    assert.equal(saved.branch, 'main');
    assert.ok(saved.message.startsWith('Working on: '));
    current = JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Alex' })
    });
    assert.equal(res.status, 200);
    assert.equal(putCalls, 2);
    // Both the remove and the other save survived the clash.
    assert.equal(current.entries.find(e => e.id === 'e1'), undefined);
    assert.equal(current.entries.find(e => e.id === 'e3').title, 'New thing');
  } finally {
    ctx.restore();
  }
});

test('the first write retries after a 422, carrying the fresh sha', async function () {
  let getCalls = 0;
  let putCalls = 0;
  const putBodies = [];
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      getCalls += 1;
      if (getCalls === 1) {
        // The first read came back without a sha, so the first PUT
        // is a create with no sha.
        return new Response(JSON.stringify({
          content: b64(JSON.stringify(starterStore()))
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(starterStore())),
        sha: 'firstsha'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls += 1;
    const body = JSON.parse(options.body);
    putBodies.push(body);
    if (putCalls === 1) {
      assert.equal(body.sha, undefined);
      // The file was created between our read and our write.
      return new Response(JSON.stringify({ message: 'sha must be empty for a new file' }), {
        status: 422, headers: { 'content-type': 'application/json' }
      });
    }
    assert.equal(body.sha, 'firstsha');
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Alex' })
    });
    assert.equal(res.status, 200);
    assert.equal(putCalls, 2);
    assert.equal(putBodies[1].branch, 'main');
    assert.ok(putBodies[1].message.startsWith('Working on: '));
  } finally {
    ctx.restore();
  }
});

test('three consecutive conflicts give a 500', async function () {
  let putCalls = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(starterStore())),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls += 1;
    return new Response(JSON.stringify({ message: 'sha mismatch' }), {
      status: 409, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', id: 'e1', by: 'Alex' })
    });
    assert.equal(res.status, 500);
    assert.equal(putCalls, 3);
  } finally {
    ctx.restore();
  }
});

test('normalizeStore accepts the real committed data/working-on.json', function () {
  // The Couples board starts empty: the Charlotte- entries were about
  // Luke & Charlotte's testing, not Alex & Chloe's. The point of this
  // test is that a bad commit cannot take the board down, so pin the
  // empty committed state normalizes cleanly.
  const raw = readFileSync(new URL('../data/working-on.json', import.meta.url), 'utf8');
  const store = normalizeStore(JSON.parse(raw));
  assert.equal(store.entries.length, 0);
});

test('sortEntries puts testing first, then done, newest first within each group', function () {
  const input = [
    entry({ id: 'old-test', status: 'testing', addedAt: '2026-12-19T10:00:00+08:00' }),
    entry({ id: 'new-done', status: 'done', addedAt: '2026-12-20T00:20:00+08:00' }),
    entry({ id: 'new-test', status: 'testing', addedAt: '2026-12-20T00:20:00+08:00' }),
    entry({ id: 'nodate', status: 'testing', addedAt: '' })
  ];
  const sorted = sortEntries(input);
  assert.deepEqual(sorted.map(e => e.id), ['new-test', 'old-test', 'nodate', 'new-done']);
  // The input order is untouched.
  assert.deepEqual(input.map(e => e.id), ['old-test', 'new-done', 'new-test', 'nodate']);
  assert.deepEqual(sortEntries(null), []);
});

test('statusLabel names the two statuses, and falls back to Testing', function () {
  assert.equal(statusLabel('testing'), 'Testing');
  assert.equal(statusLabel('done'), 'Done');
  assert.equal(statusLabel('soon'), 'Testing');
  assert.equal(statusLabel(undefined), 'Testing');
});

test('formatAddedDate shows the day-first Perth date', function () {
  assert.equal(formatAddedDate('2026-12-20T00:20:00+08:00'), '20 Dec 2026');
  assert.equal(formatAddedDate('2026-09-15T10:00:00+08:00'), '15 Sept 2026');
  assert.equal(formatAddedDate(''), '');
  assert.equal(formatAddedDate('not-a-date'), '');
});

test('escapeHtml escapes markup, and entryRow escapes a hostile title', function () {
  assert.equal(escapeHtml('<a href="x">&"'), '&lt;a href=&quot;x&quot;&gt;&amp;&quot;');
  assert.equal(escapeHtml(null), '');
  const row = entryRow(entry({ title: '<script>alert(1)</script>' }), true);
  assert.ok(!row.includes('<script>'));
  assert.ok(row.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('entryRow shows Alex-only controls to Alex and none to Chloe', function () {
  const lukeRow = entryRow(entry(), true);
  assert.ok(lukeRow.includes('data-status='));
  assert.ok(lukeRow.includes('data-remove='));
  const charlotteRow = entryRow(entry(), false);
  assert.ok(!charlotteRow.includes('data-status='));
  assert.ok(!charlotteRow.includes('data-remove='));
  assert.ok(charlotteRow.includes('Try it'));
});

test('entryRow renders no link for a hostile or non-http testUrl', function () {
  assert.equal(isSafeTestUrl('https://example.com/preview'), true);
  assert.equal(isSafeTestUrl('http://example.com/preview'), true);
  assert.equal(isSafeTestUrl('javascript:alert(1)'), false);
  assert.equal(isSafeTestUrl('ftp://example.com/x'), false);
  assert.equal(isSafeTestUrl('data:text/html,<h1>x</h1>'), false);
  assert.equal(isSafeTestUrl(''), false);
  assert.equal(isSafeTestUrl(null), false);
  assert.ok(!entryRow(entry({ testUrl: 'javascript:alert(1)' }), true).includes('<a '));
  assert.ok(!entryRow(entry({ testUrl: 'ftp://example.com/x' }), true).includes('<a '));
  const safeRow = entryRow(entry({ testUrl: 'https://example.com/preview' }), true);
  assert.ok(safeRow.includes('href="https://example.com/preview"'));
  assert.ok(safeRow.includes('aria-label="Try Our songs (opens in a new tab)"'));
});
