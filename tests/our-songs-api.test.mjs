import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/our-songs.js';

// The our-songs API talks to GitHub; here fetch is stubbed so
// the handler can be exercised end to end.
function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeFetch(initialStore) {
  let saved = null;
  let putCalls = 0;
  let current = initialStore;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls += 1;
    saved = JSON.parse(options.body);
    current = JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  return {
    fetchStub,
    putCount: function () { return putCalls; },
    savedStore: function () {
      return JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    },
    lastPutBody: function () { return saved; }
  };
}

function context(stub) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = stub;
  return {
    env: { GITHUB_REPO: 'DinoLL288/Chloe-', GITHUB_TOKEN: 'test-token', GITHUB_BRANCH: 'main' },
    restore: function () { globalThis.fetch = realFetch; }
  };
}

// The handler logs server-side errors; silence them in the tests
// that deliberately cause a 500 so the output stays readable.
function silenceConsoleError() {
  const original = console.error;
  console.error = function () {};
  return function () { console.error = original; };
}

function getRequest() {
  return new Request('https://example.com/api/our-songs', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/our-songs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

function starterStore() {
  return {
    songs: [
      { id: 's1', title: 'First Song', artist: 'Singer One', note: 'Our first dance', from: 'Alex', at: '2026-12-18T10:00:00.000Z' },
      { id: 's2', title: 'Second Song', artist: 'Singer Two', note: '', from: 'Chloe', at: '2026-12-19T10:00:00.000Z' }
    ]
  };
}

test('GET returns the stored songs', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.songs.length, 2);
    assert.equal(json.songs[0].title, 'First Song');
    assert.equal(json.songs[1].from, 'Chloe');
    assert.equal(json.sha, 'abc123');
    // A read never writes.
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('GET starts empty when the store file does not exist yet', async function () {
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
    assert.deepEqual(json.songs, []);
    assert.equal(json.sha, null);
  } finally {
    ctx.restore();
  }
});

test('adding a song saves it with the dedicator and the time', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Chloe', title: 'New Song', artist: 'New Singer', note: 'For the drive' })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    const saved = mock.savedStore();
    assert.equal(saved.songs.length, 3);
    const added = saved.songs[2];
    assert.equal(added.title, 'New Song');
    assert.equal(added.artist, 'New Singer');
    assert.equal(added.note, 'For the drive');
    assert.equal(added.from, 'Chloe');
    assert.ok(added.id);
    assert.ok(added.at);
    assert.equal(json.id, added.id);
    assert.equal(json.song.title, 'New Song');
  } finally {
    ctx.restore();
  }
});

test('adding a song works without a note, and trims the fields', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: '  Spaced Song  ', artist: '  The Band  ' })
    });
    assert.equal(res.status, 200);
    const added = mock.savedStore().songs[2];
    assert.equal(added.title, 'Spaced Song');
    assert.equal(added.artist, 'The Band');
    assert.equal(added.note, '');
  } finally {
    ctx.restore();
  }
});

test('adding a song rejects a missing title, a missing artist and an unknown person', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const noTitle = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: '   ', artist: 'Singer' })
    });
    assert.equal(noTitle.status, 400);
    const noArtist = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: 'Song', artist: '' })
    });
    assert.equal(noArtist.status, 400);
    const stranger = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Sam', title: 'Song', artist: 'Singer' })
    });
    assert.equal(stranger.status, 400);
    const unknown = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'mystery', by: 'Alex' })
    });
    assert.equal(unknown.status, 400);
    // Nothing above was saved — no PUT landed at all.
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('adding a song stops at 100 songs', async function () {
  const many = Array.from({ length: 100 }, (_, i) => ({
    id: 's-cap-' + i, title: 'Song ' + i, artist: 'Singer', note: '', from: 'Alex', at: '2026-12-19T00:00:00.000Z'
  }));
  const mock = makeFetch({ songs: many });
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: 'One too many', artist: 'Singer' })
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /100/);
    // The rejected add saved nothing.
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('removing a song works for the dedicator, and nobody else can', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', by: 'Chloe', id: 's2' })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.deepEqual(mock.savedStore().songs.map(s => s.id), ['s1']);

    // Alex removes his own song too — the list is empty now.
    const own = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', by: 'Alex', id: 's1' })
    });
    assert.equal(own.status, 200);
    assert.deepEqual(mock.savedStore().songs.map(s => s.id), []);
  } finally {
    ctx.restore();
  }
});

test('removing someone else\'s song fails, and a missing song is a 404', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const notYours = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', by: 'Alex', id: 's2' })
    });
    assert.equal(notYours.status, 400);
    const missing = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', by: 'Alex', id: 'nope' })
    });
    assert.equal(missing.status, 404);
    // Neither failed remove saved anything.
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('a damaged store fails loudly instead of being wiped by the next save', async function () {
  const mock = makeFetch({ nope: true });
  const ctx = context(mock.fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 500);
    // The client sees a generic message; the real error is logged
    // server-side instead of leaking GitHub details.
    assert.equal(json.error, 'The songs could not load right now');
    // A read never writes.
    assert.equal(mock.putCount(), 0);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('a song that fails validation fails the read instead of being dropped and erased', async function () {
  const bad = starterStore();
  bad.songs.push({ id: 's-bad', title: '', artist: 'X', from: 'Alex', at: '' });
  const mock = makeFetch(bad);
  const ctx = context(mock.fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error, 'The songs could not load right now');
    assert.equal(mock.putCount(), 0);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('two songs with the same id fail the read', async function () {
  const dup = starterStore();
  dup.songs.push({ id: 's1', title: 'Copy', artist: 'X', note: '', from: 'Alex', at: '' });
  const mock = makeFetch(dup);
  const ctx = context(mock.fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 500);
    assert.equal(mock.putCount(), 0);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('missing GitHub configuration gives a generic error, not the config detail', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const noConfig = { GITHUB_REPO: '', GITHUB_TOKEN: '', GITHUB_BRANCH: 'main' };
    const getRes = await onRequestGet({ env: noConfig, request: getRequest() });
    assert.equal(getRes.status, 500);
    assert.equal((await getRes.json()).error, 'The songs could not load right now');
    const postRes = await onRequestPost({
      env: noConfig,
      request: postRequest({ action: 'add', by: 'Alex', title: 'Song', artist: 'Singer' })
    });
    assert.equal(postRes.status, 500);
    assert.equal((await postRes.json()).error, 'Could not save — please try again');
  } finally {
    unsilence();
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
        songs: [...current.songs, { id: 's3', title: 'Their Song', artist: 'Singer', note: '', from: 'Chloe', at: '2026-12-19T11:00:00.000Z' }]
      };
      return new Response(JSON.stringify({ message: 'sha mismatch' }), {
        status: 409, headers: { 'content-type': 'application/json' }
      });
    }
    const saved = JSON.parse(options.body);
    current = JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: 'My Song', artist: 'Singer' })
    });
    assert.equal(res.status, 200);
    assert.equal(putCalls, 2);
    // Both saves survived the clash.
    assert.deepEqual(current.songs.map(s => s.title), ['First Song', 'Second Song', 'Their Song', 'My Song']);
  } finally {
    ctx.restore();
  }
});

test('a POST against a damaged store saves nothing', async function () {
  const mock = makeFetch({ nope: true });
  const ctx = context(mock.fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: 'Song', artist: 'Singer' })
    });
    assert.equal(res.status, 500);
    // The damaged file is still there, untouched — no PUT landed.
    assert.equal(mock.putCount(), 0);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('a POST against a duplicate-id store saves nothing', async function () {
  const dup = starterStore();
  dup.songs.push({ id: 's1', title: 'Copy', artist: 'X', note: '', from: 'Alex', at: '' });
  const mock = makeFetch(dup);
  const ctx = context(mock.fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', by: 'Alex', id: 's1' })
    });
    assert.equal(res.status, 500);
    assert.equal(mock.putCount(), 0);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('an over-long stored title fails the read instead of being shortened on save', async function () {
  const bad = starterStore();
  bad.songs.push({ id: 's-long', title: 'T'.repeat(121), artist: 'X', note: '', from: 'Alex', at: '' });
  const mock = makeFetch(bad);
  const ctx = context(mock.fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 500);
    assert.equal(mock.putCount(), 0);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('the first save after a missing file PUTs without a sha', async function () {
  let putBody = null;
  let putCalls = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({ message: 'Not Found' }), {
        status: 404, headers: { 'content-type': 'application/json' }
      });
    }
    putCalls += 1;
    putBody = JSON.parse(options.body);
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: 'First Song', artist: 'Singer' })
    });
    assert.equal(res.status, 200);
    assert.equal(putCalls, 1);
    // No sha on a create — the file does not exist yet.
    assert.ok(!('sha' in putBody));
    assert.equal(JSON.parse(Buffer.from(putBody.content, 'base64').toString('utf8')).songs.length, 1);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('the PUT carries the sha from the read', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: 'Song', artist: 'Singer' })
    });
    assert.equal(res.status, 200);
    assert.equal(mock.lastPutBody().sha, 'abc123');
    assert.equal(mock.lastPutBody().branch, 'main');
  } finally {
    ctx.restore();
  }
});

test('a 422 with no sha is retried', async function () {
  let putCalls = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({ message: 'Not Found' }), {
        status: 404, headers: { 'content-type': 'application/json' }
      });
    }
    putCalls += 1;
    if (putCalls === 1) {
      return new Response(JSON.stringify({ message: 'Unprocessable Entity' }), {
        status: 422, headers: { 'content-type': 'application/json' }
      });
    }
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: 'Song', artist: 'Singer' })
    });
    assert.equal(res.status, 200);
    assert.equal(putCalls, 2);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('three clashes in a row give an honest 409 message', async function () {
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
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'add', by: 'Alex', title: 'Song', artist: 'Singer' })
    });
    assert.equal(res.status, 409);
    assert.match((await res.json()).error, /same moment/);
    assert.equal(putCalls, 3);
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('an invalid JSON body and an array body give 400', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const badJson = new Request('https://example.com/api/our-songs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'not json{'
    });
    const res = await onRequestPost({ env: ctx.env, request: badJson });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /Invalid JSON/);

    const arrayBody = new Request('https://example.com/api/our-songs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify([1, 2])
    });
    const res2 = await onRequestPost({ env: ctx.env, request: arrayBody });
    assert.equal(res2.status, 400);
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('a GitHub read failure that is not a 404 gives a 500', async function () {
  const fetchStub = async function (url, options) {
    return new Response(JSON.stringify({ message: 'Internal Server Error' }), {
      status: 500, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  const unsilence = silenceConsoleError();
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error, 'The songs could not load right now');
  } finally {
    unsilence();
    ctx.restore();
  }
});

test('removing a song with an unknown person fails', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', by: 'Sam', id: 's1' })
    });
    assert.equal(res.status, 400);
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});
