import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequestPost } from '../functions/api/notes.js';

// The notes API talks to GitHub; here fetch is stubbed so the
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

function postRequest(payload) {
  return new Request('https://example.com/api/notes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

// "31/10/2026, 5:46:55 pm" -> epoch ms, treating the wall time as Perth (UTC+8).
const AU_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4}), (\d{1,2}):(\d{2}):(\d{2}) (am|pm)$/;
function parseAuDate(text) {
  const m = AU_DATE.exec(text || '');
  if (!m) return null;
  let [, day, month, year, hour, minute, second, meridiem] = m;
  hour = parseInt(hour, 10);
  if (meridiem === 'pm' && hour !== 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  return Date.UTC(+year, +month - 1, +day, hour, +minute, +second) - 8 * 3600 * 1000;
}

const NOTE = {
  id: '1793437788830-xbqf3l8e38s',
  title: 'I love you',
  body: 'I love you so much baby',
  date: '31/10/2026, 5:09:48 pm',
  author: 'Chloe'
};

test('an edited note is stamped with a day-first Australian date in Perth time', async () => {
  const { fetchStub, savedStore } = makeFetch({ notes: [NOTE] });
  const ctx = context(fetchStub);
  try {
    const before = Date.now();
    const res = await onRequestPost({
      request: postRequest({
        action: 'edit', id: NOTE.id, currentUser: 'Chloe',
        note: { title: 'I love you', body: 'I love you so much baby x' }
      }),
      env: ctx.env
    });
    const after = Date.now();
    assert.equal(res.status, 200);
    const saved = savedStore();
    const editedAt = saved.notes[0].editedAt;
    // Day first: 31/10/2026, not 10/31/2026. A bare toLocaleString()
    // on Cloudflare's servers stamps the American month-first form,
    // and messages.html shows this stamp as "edited <date>".
    assert.match(editedAt, AU_DATE, `editedAt should be day-first Australian, got ${editedAt}`);
    const when = parseAuDate(editedAt);
    assert.ok(when >= before - 2000 && when <= after + 2000,
      `editedAt should be about now in Perth time, got ${editedAt}`);
  } finally {
    ctx.restore();
  }
});

test('a locked note is stamped with a day-first Australian date in Perth time', async () => {
  const { fetchStub, savedStore } = makeFetch({ notes: [NOTE] });
  const ctx = context(fetchStub);
  try {
    const before = Date.now();
    const res = await onRequestPost({
      request: postRequest({
        action: 'lock', id: NOTE.id, currentUser: 'Alex'
      }),
      env: ctx.env
    });
    const after = Date.now();
    assert.equal(res.status, 200);
    const saved = savedStore();
    const lockedAt = saved.notes[0].lockedAt;
    assert.match(lockedAt, AU_DATE, `lockedAt should be day-first Australian, got ${lockedAt}`);
    const when = parseAuDate(lockedAt);
    assert.ok(when >= before - 2000 && when <= after + 2000,
      `lockedAt should be about now in Perth time, got ${lockedAt}`);
  } finally {
    ctx.restore();
  }
});

test('stored notes are empty for a fresh couple', () => {
  const data = JSON.parse(readFileSync(new URL('../data/notes.json', import.meta.url), 'utf8'));
  assert.deepEqual(data.notes || [], [], 'no stored notes: Alex and Chloe\'s notes were removed');
});