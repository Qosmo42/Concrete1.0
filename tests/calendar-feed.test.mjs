import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/calendar-feed.ics.js';

// The feed's timed events are Australia/Perth wall times. They must be
// emitted as absolute UTC times (Z suffix): the old floating DTSTART
// (e.g. 20261204T160000) was imported by Google into a UTC calendar as
// 16:00 UTC, so a 4pm Perth shift showed as midnight in Perth.
function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeEnv(events) {
  const fetchStub = async function (url) {
    const path = String(url);
    const payload = path.includes('data/apart.json')
      ? { entries: [] }
      : { events };
    return new Response(JSON.stringify({ content: b64(JSON.stringify(payload)) }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  };
  return {
    fetchStub,
    env: {
      GITHUB_REPO: 'DinoLL288/Couples-Relationships',
      GITHUB_BRANCH: 'main',
      GALLERY_INTERNAL_SECRET: 'test-secret',
      QUESTION_ROOM: {
        idFromName: () => 'room',
        get: () => ({
          fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 })
        })
      }
    }
  };
}

async function feedText(events) {
  const { fetchStub, env } = makeEnv(events);
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchStub;
  try {
    const request = new Request(`https://couples-relationships.pages.dev/api/calendar-feed.ics?token=${'a'.repeat(64)}`);
    const response = await onRequestGet({ request, env });
    assert.equal(response.status, 200);
    return await response.text();
  } finally {
    globalThis.fetch = realFetch;
  }
}

test('timed events are emitted as UTC times, not floating Perth times', async () => {
  const text = await feedText({
    '2026-12-06': [{ id: 'shift-1', title: "Alex's job shift", startTime: '16:00', endTime: '20:30' }]
  });
  // 16:00 Perth (UTC+08:00) is 08:00 UTC; 20:30 Perth is 12:30 UTC.
  assert.match(text, /DTSTART:20261206T080000Z/);
  assert.match(text, /DTEND:20261206T123000Z/);
  assert.doesNotMatch(text, /DTSTART:20261206T160000[^Z]/);
});

test('an overnight end rolls over to the next day in UTC', async () => {
  const text = await feedText({
    '2026-12-06': [{ id: 'late-1', title: 'Late shift', startTime: '23:00', endTime: '01:00' }]
  });
  // 23:00 Perth on 6 Dec is 15:00 UTC on 6 Dec; the 01:00 end rolls to
  // 01:00 Perth on 7 Dec, which is 17:00 UTC on 6 Dec.
  assert.match(text, /DTSTART:20261206T150000Z/);
  assert.match(text, /DTEND:20261206T170000Z/);
});

test('all-day events stay date-only', async () => {
  const text = await feedText({
    '2026-12-07': [{ id: 'kiss-1', title: 'Chloe kisses Alex' }]
  });
  assert.match(text, /DTSTART;VALUE=DATE:20261207/);
  assert.match(text, /DTEND;VALUE=DATE:20261208/);
});
