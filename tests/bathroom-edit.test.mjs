import test from 'node:test';
import assert from 'node:assert/strict';
import { QuestionNightRoom } from '../question-room-worker/index.js';

function makeContext(storage) {
  let gate = Promise.resolve();
  return {
    storage: { get: async key => storage.get(key), put: async (key, value) => storage.set(key, value), delete: async key => storage.delete(key) },
    getWebSockets: () => [],
    blockConcurrencyWhile(callback) {
      const previous = gate;
      let release;
      gate = new Promise(resolve => { release = resolve; });
      return previous.then(callback).finally(release);
    }
  };
}

const origin = 'https://room.internal';

async function post(room, body) {
  const response = await room.fetch(new Request(`${origin}/api/question-room`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  }));
  return { status: response.status, json: await response.json() };
}

function seedBathroom(storage, events, status = {}) {
  // No stats: getBathroomData derives them from the events on first read.
  storage.set('bathroomData', { status, events });
}

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

test('adding a session within 10 minutes of its start gets no added-later tag', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  seedBathroom(storage, []);
  const { status, json } = await post(room, { action: 'bathroom-history-session', user: 'Alex', startAt: minutesAgo(5), returnAt: minutesAgo(2) });
  assert.equal(status, 200);
  assert.equal(json.events.length, 2);
  assert.equal(json.events[0].addedLater, undefined);
  assert.equal(json.events[1].addedLater, undefined);
  const saved = await storage.get('bathroomData');
  assert.equal(saved.events[0].addedLater, undefined);
  assert.equal(saved.events[1].addedLater, undefined);
});

test('adding a session more than 10 minutes after its start keeps the tag', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  seedBathroom(storage, []);
  const { status, json } = await post(room, { action: 'bathroom-history-session', user: 'Alex', startAt: hoursAgo(2), returnAt: hoursAgo(1) });
  assert.equal(status, 200);
  assert.equal(json.events[0].addedLater, true);
  assert.equal(json.events[1].addedLater, true);
});

test('adding a single event within 10 minutes gets no tag, an older one keeps it', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  seedBathroom(storage, []);
  const recent = await post(room, { action: 'bathroom-history', user: 'Alex', eventAction: 'start', at: minutesAgo(5) });
  assert.equal(recent.status, 200);
  assert.equal(recent.json.event.addedLater, undefined);
  const older = await post(room, { action: 'bathroom-history', user: 'Alex', eventAction: 'return', at: hoursAgo(2) });
  assert.equal(older.status, 200);
  assert.equal(older.json.event.addedLater, true);
});

test('editing a break start changes its time and the open check-in', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const startAt = hoursAgo(2);
  const returnAt = hoursAgo(1);
  seedBathroom(storage, [
    { id: 'start-1', user: 'Alex', action: 'start', at: startAt },
    { id: 'return-1', user: 'Alex', action: 'return', at: returnAt }
  ], { Alex: { active: false, startedAt: null, returnedAt: returnAt } });
  const newStart = hoursAgo(3);
  const { status, json } = await post(room, { action: 'bathroom-edit-session', user: 'Alex', startEventId: 'start-1', endEventId: 'return-1', startAt: newStart, returnAt });
  assert.equal(status, 200);
  assert.equal(json.ok, true);
  const saved = await storage.get('bathroomData');
  assert.equal(saved.events.find(event => event.id === 'start-1').at, newStart);
  assert.equal(saved.events.find(event => event.id === 'return-1').at, returnAt);
  // Same-day edit: the leaderboard totals do not move.
  assert.equal(saved.stats.allTime.Alex, 1);
  assert.equal(Object.values(saved.stats.daily).reduce((sum, day) => sum + (day.Alex || 0), 0), 1);
});

test('editing a start to another day moves its leaderboard count', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const startAt = hoursAgo(2);
  const returnAt = hoursAgo(1);
  seedBathroom(storage, [
    { id: 'start-1', user: 'Alex', action: 'start', at: startAt },
    { id: 'return-1', user: 'Alex', action: 'return', at: returnAt }
  ]);
  const movedStart = hoursAgo(26);
  const movedReturn = hoursAgo(25);
  const { status } = await post(room, { action: 'bathroom-edit-session', user: 'Alex', startEventId: 'start-1', endEventId: 'return-1', startAt: movedStart, returnAt: movedReturn });
  assert.equal(status, 200);
  const saved = await storage.get('bathroomData');
  assert.equal(saved.stats.allTime.Alex, 1);
  const dayKey = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Perth', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
  assert.equal(saved.stats.daily[dayKey(startAt)]?.Alex || 0, 0);
  assert.equal(saved.stats.daily[dayKey(movedStart)]?.Alex, 1);
});

test('editing only a return time leaves the start alone', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const startAt = hoursAgo(3);
  seedBathroom(storage, [
    { id: 'start-1', user: 'Alex', action: 'start', at: startAt },
    { id: 'return-1', user: 'Alex', action: 'return', at: hoursAgo(2) }
  ]);
  const newReturn = hoursAgo(1);
  const { status, json } = await post(room, { action: 'bathroom-edit-session', user: 'Alex', startEventId: 'start-1', endEventId: 'return-1', startAt, returnAt: newReturn });
  assert.equal(status, 200);
  assert.equal(json.events.find(event => event.id === 'return-1').at, newReturn);
  const saved = await storage.get('bathroomData');
  assert.equal(saved.events.find(event => event.id === 'start-1').at, startAt);
});

test('editing rejects another person’s break, bad order, clashes, and unknown ids', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const startAt = hoursAgo(3);
  const returnAt = hoursAgo(2);
  const otherStart = hoursAgo(5);
  seedBathroom(storage, [
    { id: 'start-1', user: 'Alex', action: 'start', at: startAt },
    { id: 'return-1', user: 'Alex', action: 'return', at: returnAt },
    { id: 'start-2', user: 'Alex', action: 'start', at: otherStart },
    { id: 'return-2', user: 'Alex', action: 'return', at: hoursAgo(4) }
  ]);
  const other = await post(room, { action: 'bathroom-edit-session', user: 'Chloe', startEventId: 'start-1', endEventId: 'return-1', startAt, returnAt });
  assert.equal(other.status, 403);
  const backwards = await post(room, { action: 'bathroom-edit-session', user: 'Alex', startEventId: 'start-1', endEventId: 'return-1', startAt: hoursAgo(1), returnAt });
  assert.equal(backwards.status, 400);
  const clash = await post(room, { action: 'bathroom-edit-session', user: 'Alex', startEventId: 'start-1', endEventId: 'return-1', startAt: otherStart, returnAt });
  assert.equal(clash.status, 400);
  const missing = await post(room, { action: 'bathroom-edit-session', user: 'Alex', startEventId: 'nope', endEventId: '', startAt, returnAt: '' });
  assert.equal(missing.status, 404);
  // Nothing changed after the rejections.
  const saved = await storage.get('bathroomData');
  assert.equal(saved.events.find(event => event.id === 'start-1').at, startAt);
  assert.equal(saved.events.find(event => event.id === 'return-1').at, returnAt);
});
