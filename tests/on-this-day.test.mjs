import test from 'node:test';
import assert from 'node:assert/strict';
import { pickOnThisDay, describeWhen, normalizeMoods, photoCaption } from '../assets/js/on-this-day.js';

// Friday 27 Nov 2026 — the day the feature was built.
function today() {
  return new Date(2026, 10, 27, 12, 0, 0);
}

test('picks the same-date mood and photo from a past year', function () {
  const picked = pickOnThisDay({
    today: today(),
    moods: {
      Alex: {
        '2025-11-27': [{ mood: '😊', intensity: 4, note: 'Great day', time: '' }],
        '2024-11-27': [{ mood: '🌙', intensity: 2, note: '', time: '' }]
      },
      Chloe: {
        '2025-11-27': [{ mood: '🥰', intensity: 5, note: '', time: '' }]
      }
    },
    photos: [
      { uploadedAt: '2025-11-27T08:00:00.000Z', url: 'https://example.com/beach.jpg', name: 'Beach day', uploadedBy: 'Alex' },
      { uploadedAt: '2026-11-01T08:00:00.000Z', url: 'https://example.com/newer.jpg', name: 'Newer photo', uploadedBy: 'Chloe' }
    ]
  });
  assert.equal(picked.kind, 'same-day');
  assert.equal(picked.heading, 'a year ago today');
  // Most recent same-day year (2025), one mood per person.
  assert.equal(picked.moods.length, 2);
  assert.equal(picked.moods.find(m => m.person === 'Alex').emoji, '😊');
  assert.equal(picked.moods.find(m => m.person === 'Chloe').emoji, '🥰');
  assert.equal(picked.moods.find(m => m.person === 'Alex').note, 'Great day');
  // The same-day photo wins over the newer one.
  assert.equal(picked.photo.url, 'https://example.com/beach.jpg');
  assert.equal(picked.photo.when, 'a year ago today');
});

test('falls back to the most recent past mood and photo, labelled honestly', function () {
  const picked = pickOnThisDay({
    today: today(),
    moods: {
      Alex: { '2026-08-27': [{ mood: '😊', intensity: 3, note: '', time: '' }] },
      Chloe: { '2026-08-27': [{ mood: '💛', intensity: 4, note: '', time: '' }] }
    },
    photos: [
      { uploadedAt: '2026-09-23T08:00:00.000Z', url: 'https://example.com/sep.jpg', name: 'September photo', uploadedBy: 'Chloe' }
    ]
  });
  assert.equal(picked.kind, 'recent');
  assert.equal(picked.moods.length, 2);
  assert.equal(picked.moods[0].when, '3 months ago');
  assert.equal(picked.photo.url, 'https://example.com/sep.jpg');
  assert.equal(picked.photo.when, '2 months ago');
});

test('returns nothing honestly when there is no past data', function () {
  assert.deepEqual(pickOnThisDay({ today: today(), moods: {}, photos: [] }), {
    kind: 'none', heading: '', moods: [], photo: null
  });
  // Entries dated today are not memories yet.
  assert.equal(pickOnThisDay({
    today: today(),
    moods: { Alex: { '2026-11-27': [{ mood: '😊', intensity: 3, note: '', time: '' }] } },
    photos: [{ uploadedAt: '2026-11-27T08:00:00.000Z', url: 'https://example.com/today.jpg', name: 'Today', uploadedBy: 'Alex' }]
  }).kind, 'none');
});

test('skips photos with no URL and moods with no emoji', function () {
  const picked = pickOnThisDay({
    today: today(),
    moods: { Alex: { '2026-08-14': [{ mood: '', intensity: 3, note: '', time: '' }] } },
    photos: [{ uploadedAt: '2026-10-01T08:00:00.000Z', url: '', name: 'No URL', uploadedBy: 'Alex' }]
  });
  assert.equal(picked.kind, 'none');
});

test('describeWhen labels past dates honestly', function () {
  const now = today();
  assert.equal(describeWhen(new Date(2025, 10, 27), now), 'a year ago today');
  assert.equal(describeWhen(new Date(2024, 10, 27), now), '2 years ago today');
  assert.equal(describeWhen(new Date(2026, 10, 26), now), 'yesterday');
  assert.equal(describeWhen(new Date(2026, 10, 24), now), '3 days ago');
  assert.equal(describeWhen(new Date(2026, 10, 20), now), 'last week');
  assert.equal(describeWhen(new Date(2026, 8, 23), now), '2 months ago');
  assert.equal(describeWhen(new Date(2025, 10, 26), now), 'last year');
});

test('the look-back photo caption never shows the stored filename', function () {
  const rawName = '1793471065323-d9ac0229-a7ca-4d6e-a1b9-3154042852b2.jpeg';
  const recent = photoCaption({ kind: 'recent', photo: { url: 'https://example.com/x.jpg', name: rawName, uploadedBy: 'Chloe', when: '5 weeks ago' } });
  assert.equal(recent, 'from 5 weeks ago · Chloe');
  assert.ok(!recent.includes(rawName));
  // Same-day: the heading already says when, so only who added it shows.
  assert.equal(photoCaption({ kind: 'same-day', photo: { url: 'https://example.com/x.jpg', name: rawName, uploadedBy: 'Alex', when: 'a year ago today' } }), 'Alex');
  assert.equal(photoCaption({ kind: 'recent', photo: { url: 'https://example.com/x.jpg', name: rawName, uploadedBy: '', when: '2 months ago' } }), 'from 2 months ago');
  assert.equal(photoCaption({ kind: 'same-day', photo: { url: 'https://example.com/x.jpg', name: rawName, uploadedBy: '', when: 'a year ago today' } }), 'A photo from our gallery');
  assert.equal(photoCaption({ kind: 'none', photo: null }), '');
});

test('normalizeMoods handles the per-user and flat shapes', function () {
  const perUser = normalizeMoods({
    Alex: { '2026-11-27': [{ mood: '😊', intensity: 4, note: 'Hi', time: '' }] }
  }, 'Alex');
  assert.equal(perUser.Alex['2026-11-27'][0].mood, '😊');
  const flat = normalizeMoods({ '2026-11-27': '😊' }, 'Chloe');
  assert.equal(flat.Chloe['2026-11-27'][0].mood, '😊');
  assert.deepEqual(normalizeMoods(null, 'Alex'), {});
});
