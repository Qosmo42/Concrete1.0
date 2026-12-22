import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import '../assets/js/format-time.js';
import {
  daysTogether,
  nextOccurrence,
  isStoryCalendarEvent,
  normalizeMoodMap,
  firstMoodPerMonth,
  buildStoryEntries,
  groupEntriesByMonth,
  buildShareText
} from '../assets/js/story.js';

// Wednesday 21 Jan 2027 — 709 days after 11 Feb 2025, when they started dating.
function now() {
  return new Date(2027, 0, 21, 12, 0, 0);
}

test('days together counts from 11 Feb 2025', () => {
  assert.equal(daysTogether(now()), 709);
  assert.equal(daysTogether(new Date(2025, 1, 11, 12, 0, 0)), 0);
  assert.equal(daysTogether(new Date(2026, 1, 11, 12, 0, 0)), 365);
});

test('next anniversary rolls to next year', () => {
  assert.equal(nextOccurrence('12-20', now()).getFullYear(), 2027);
  assert.equal(nextOccurrence('12-20', now()).getMonth(), 11);
  assert.equal(nextOccurrence('06-15', now()).getFullYear(), 2027);
  assert.equal(nextOccurrence('12-20', new Date(2027, 11, 20, 12, 0, 0)).getFullYear(), 2027);
});

test('calendar curation keeps real plans and skips the rest', () => {
  assert.equal(isStoryCalendarEvent({ title: 'Chloe kisses Alex' }), true);
  assert.equal(isStoryCalendarEvent({ title: 'TikTok: Dance🙃' }), true);
  assert.equal(isStoryCalendarEvent({ title: 'Love promise: Morning kiss (for Chloe)' }), true);
  assert.equal(isStoryCalendarEvent({ title: 'WhatsApp video call', kind: 'whatsapp-call' }), false);
  assert.equal(isStoryCalendarEvent({ title: 'Quiet day', quietDay: true }), false);
  assert.equal(isStoryCalendarEvent({ title: 'Alexs Job' }), false);
  assert.equal(isStoryCalendarEvent({ title: "Alex's job shift" }), false);
  assert.equal(isStoryCalendarEvent({ title: 'Alex Job (Not training)' }), false);
  assert.equal(isStoryCalendarEvent({ title: 'Testing 1 2' }), false);
  assert.equal(isStoryCalendarEvent({ title: 'test 1 2' }), false);
  assert.equal(isStoryCalendarEvent({ title: 'Wash Hair' }), false);
  assert.equal(isStoryCalendarEvent({ title: 'Check eu.org domain approval' }), false);
  assert.equal(isStoryCalendarEvent({ title: '' }), false);
  assert.equal(isStoryCalendarEvent(null), false);
});

test('mood map normalises per-user and flat shapes', () => {
  const perUser = normalizeMoodMap({ entries: { Alex: { '2026-11-02': [{ mood: '😊', intensity: 3 }] } } });
  assert.equal(perUser.Alex['2026-11-02'][0].mood, '😊');
  const flat = normalizeMoodMap({ '2026-11-02': [{ mood: '🥰', intensity: 4 }] }, 'Chloe');
  assert.equal(flat.Chloe['2026-11-02'][0].mood, '🥰');
  assert.deepEqual(normalizeMoodMap(null), {});
  assert.deepEqual(normalizeMoodMap({ entries: {} }), {});
});

test('first mood per month takes the earliest entry that month', () => {
  const markers = firstMoodPerMonth({
    Alex: {
      '2026-11-10': [{ mood: '😊', intensity: 3 }],
      '2026-11-02': [{ mood: '🥰', intensity: 4 }]
    },
    Chloe: { '2026-10-30': [{ mood: '🌙', intensity: 2 }] }
  });
  assert.equal(markers.length, 2);
  assert.equal(markers[0].dateKey, '2026-10-30');
  assert.equal(markers[0].person, 'Chloe');
  assert.equal(markers[1].dateKey, '2026-11-02');
  assert.equal(markers[1].entry.mood, '🥰');
});

test('builder merges every source and sorts oldest first', () => {
  const entries = buildStoryEntries({
    moments: [{ id: 'm1', date: '2026-11-10', title: 'Our First Hand hold', body: 'Held hands', author: 'Alex' }],
    calendarEvents: {
      '2026-11-30': [{ id: 'e1', title: 'Chloe kisses Alex', author: 'Alex' }],
      '2026-11-03': [{ id: 'e2', title: 'WhatsApp video call', kind: 'whatsapp-call' }],
      '2026-11-04': [{ id: 'e3', title: 'Love promise: Morning kiss (for Chloe)', startTime: '07:30' }]
    },
    moodsByPerson: { Alex: { '2026-11-02': [{ mood: '🥰', intensity: 4 }] } },
    photos: [{ id: 'p1', name: 'us.jpg', caption: 'Us at the park', uploadedAt: '2026-11-15T10:00:00.000Z', uploadedBy: 'Alex', url: 'https://example.test/thumb.jpg' }],
    now: now()
  });
  const kinds = entries.map((entry) => entry.kind);
  assert.ok(kinds.includes('moment'));
  assert.ok(kinds.includes('event'));
  assert.ok(kinds.includes('mood'));
  assert.ok(kinds.includes('photo'));
  assert.ok(kinds.includes('milestone'));
  // The WhatsApp call was skipped.
  assert.equal(entries.some((entry) => entry.title === 'WhatsApp video call'), false);
  // Sorted oldest first.
  const keys = entries.map((entry) => entry.dateKey);
  assert.deepEqual(keys, [...keys].sort());
  // The kiss plan keeps its time, and 11 Feb 2025 appears exactly once:
  // no moment marks that day here, so the together-since milestone fills in.
  const kiss = entries.find((entry) => entry.title === 'Chloe kisses Alex');
  assert.equal(kiss.dateKey, '2026-11-30');
  const promise = entries.find((entry) => entry.title.startsWith('Love promise'));
  assert.equal(promise.time, '07:30');
  assert.equal(entries.filter((entry) => entry.dateKey === '2025-02-11').length, 1);
});

test('moments resolve their gallery photo reference on the story', () => {
  const entries = buildStoryEntries({
    moments: [
      { id: 'm1', date: '2026-11-10', title: 'Hand hold', photo: '', photoRef: { id: 'p1', provider: 'b2' } },
      { id: 'm2', date: '2026-11-12', title: 'Old photo moment', photo: 'https://example.test/legacy.jpg', photoRef: null },
      { id: 'm3', date: '2026-11-14', title: 'Missing photo', photo: '', photoRef: { id: 'gone', provider: 'b2' } }
    ],
    calendarEvents: {},
    moodsByPerson: {},
    photos: [{ id: 'p1', name: 'us.jpg', uploadedAt: '2026-11-10T10:00:00.000Z', url: 'https://example.test/thumb.jpg', fullUrl: 'https://example.test/full.jpg' }],
    now: now()
  });
  const handHold = entries.find((entry) => entry.title === 'Hand hold');
  assert.equal(handHold.photo, 'https://example.test/full.jpg');
  const legacy = entries.find((entry) => entry.title === 'Old photo moment');
  assert.equal(legacy.photo, 'https://example.test/legacy.jpg');
  const missing = entries.find((entry) => entry.title === 'Missing photo');
  assert.equal(missing.photo, null);
});

test('empty data gives only the fixed milestones, nothing invented', () => {
  const entries = buildStoryEntries({ moments: [], calendarEvents: {}, moodsByPerson: {}, photos: [], now: now() });
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((entry) => entry.kind), ['milestone', 'milestone']);
  assert.deepEqual(entries.map((entry) => entry.title), [
    'We started dating',
    'Our anniversary'
  ]);
  assert.equal(entries[0].dateKey, '2025-02-11');
  assert.equal(entries[1].dateKey, '2027-02-11');
  assert.equal(entries[1].comingUp, true);
});

test('builder skips entries with bad dates and keeps the rest', () => {
  const entries = buildStoryEntries({
    moments: [{ id: 'bad', date: 'not-a-date', title: 'Bad moment' }],
    calendarEvents: { 'garbage': [{ title: 'Bad event' }] },
    moodsByPerson: {},
    photos: [{ id: 'bad-photo', uploadedAt: 'not-a-date', url: 'https://example.test/x.jpg' }],
    now: now()
  });
  assert.equal(entries.some((entry) => entry.title === 'Bad moment'), false);
  assert.equal(entries.some((entry) => entry.title === 'Bad event'), false);
  assert.equal(entries.length, 2);
});

test('month groups are oldest first with en-AU labels', () => {
  const entries = buildStoryEntries({
    moments: [
      { id: 'm1', date: '2026-11-10', title: 'Hand hold' },
      { id: 'm2', date: '2026-12-20', title: 'We started Dating' }
    ],
    calendarEvents: {},
    moodsByPerson: {},
    photos: [],
    now: now()
  });
  const groups = groupEntriesByMonth(entries);
  assert.deepEqual(groups.map((group) => group.label), ['February 2025', 'November 2026', 'December 2026', 'February 2027']);
  assert.equal(groups[0].entries.length, 1);
  assert.deepEqual(groupEntriesByMonth([]), []);
});

test('share text names the day count and the moment count', () => {
  assert.equal(
    buildShareText({ now: now(), momentCount: 0 }),
    'Alex & Chloe — together since 11 Feb 2025, 709 days and counting 💛'
  );
  assert.equal(
    buildShareText({ now: now(), momentCount: 5 }),
    'Alex & Chloe — together since 11 Feb 2025, 709 days and counting 💛 · 5 moments in our story'
  );
  assert.equal(
    buildShareText({ now: new Date(2026, 11, 21, 12, 0, 0), momentCount: 1 }),
    'Alex & Chloe — together since 11 Feb 2025, 678 days and counting 💛 · 1 moment in our story'
  );
});

test('the story renders before Google photo URLs resolve', async () => {
  // Load the module source with its exports stripped (it is an ES module;
  // the vm runs it as a classic script) under a fake DOM + fetch, so the
  // real boot path runs: five fetches, render, then Google resolution.
  const source = readFileSync(new URL('../assets/js/story.js', import.meta.url), 'utf8')
    .replace(/^export /gm, '');
  const elements = {};
  function fakeElement() {
    return { textContent: '', innerHTML: '', addEventListener: () => {} };
  }
  let domReadyHandler = null;
  const googlePhoto = { id: 'g1', provider: 'google-photos', mediaItemId: 'AF1QipOgoogle', url: '', fullUrl: '' };
  const b2Photo = { id: 'b1', provider: 'b2', url: 'https://example.b2/photo.jpg', fullUrl: 'https://example.b2/photo.jpg', uploadedAt: '2026-11-29T10:00:00.000Z', caption: 'Beach walk' };
  let releaseGoogle;
  const googlePending = new Promise(resolve => { releaseGoogle = resolve; });
  const sandbox = {
    window: {
      GooglePhotos: {
        resolvePhotoUrls: async (photos) => {
          await googlePending;
          photos.filter(photo => photo.provider === 'google-photos').forEach(photo => {
            photo.url = 'https://lh3.googleusercontent.com/AF1QipOgoogle=w400-h400';
            photo.fullUrl = 'https://lh3.googleusercontent.com/AF1QipOgoogle=d';
          });
          return 1;
        }
      }
    },
    document: {
      getElementById: (id) => (elements[id] ||= fakeElement()),
      addEventListener: (event, handler) => { if (event === 'DOMContentLoaded') domReadyHandler = handler; },
      createElement: () => fakeElement(),
      body: { appendChild: () => {}, removeChild: () => {} },
      execCommand: () => true
    },
    fetch: async (url) => {
      const body = String(url).includes('/api/timeline')
        ? { moments: [{ id: 'm1', date: '2026-11-30', title: 'Beach day', body: '', photo: '', photoRef: { id: 'g1', provider: 'google-photos', mediaItemId: 'AF1QipOgoogle' }, author: 'Alex' }] }
        : String(url).includes('/api/calendar') ? { events: {} }
        : String(url).includes('/api/gallery') ? { photos: [googlePhoto, b2Photo] }
        : {};
      return { json: async () => body };
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  assert.ok(domReadyHandler, 'story.js hooks DOMContentLoaded');
  domReadyHandler();
  // Let the five fetches and the first render run while Google
  // resolution is still pending.
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  const list = elements['story-timeline'];
  assert.ok(list.innerHTML.includes('Beach day'), 'the moment renders before Google URLs resolve');
  assert.ok(list.innerHTML.includes('https://example.b2/photo.jpg'), 'the B2 photo shows at once');
  assert.ok(!list.innerHTML.includes('lh3.googleusercontent.com'), 'the Google photo is not there yet');
  // Now let the Google resolution land and re-render.
  releaseGoogle();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(list.innerHTML.includes('lh3.googleusercontent.com'), 'the Google photo fills in after resolution');
});
