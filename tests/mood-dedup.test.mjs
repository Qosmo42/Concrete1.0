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

function entriesFor(storage, user, date) {
  const all = storage.get('moodData') || {};
  return (all[user] && all[user][date]) || [];
}

test('posting the same clientId twice saves only one mood entry', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const body = { action: 'mood', user: 'Alex', date: '2026-12-17', mood: '😊', intensity: 4, note: 'good day', clientId: 'client-1' };
  const first = await post(room, body);
  assert.equal(first.status, 200);
  assert.equal(first.json.ok, true);
  // The retry: same attempt, reply was lost, client sends the same clientId.
  const second = await post(room, body);
  assert.equal(second.status, 200);
  assert.equal(second.json.ok, true);
  assert.equal(second.json.deduped, true);
  assert.equal(entriesFor(storage, 'Alex', '2026-12-17').length, 1);
  assert.equal(entriesFor(storage, 'Alex', '2026-12-17')[0].clientId, 'client-1');
});

test('different clientIds save separate entries', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  await post(room, { action: 'mood', user: 'Alex', date: '2026-12-17', mood: '😊', intensity: 4, note: '', clientId: 'client-1' });
  await post(room, { action: 'mood', user: 'Alex', date: '2026-12-17', mood: '😴', intensity: 2, note: '', clientId: 'client-2' });
  assert.equal(entriesFor(storage, 'Alex', '2026-12-17').length, 2);
});

test('no clientId keeps the old behaviour (two entries)', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const body = { action: 'mood', user: 'Chloe', date: '2026-12-17', mood: '🥰', intensity: 5, note: '' };
  await post(room, body);
  await post(room, body);
  assert.equal(entriesFor(storage, 'Chloe', '2026-12-17').length, 2);
});

test('the same clientId on a different date is a separate entry', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  await post(room, { action: 'mood', user: 'Alex', date: '2026-12-17', mood: '😊', intensity: 4, note: '', clientId: 'client-1' });
  await post(room, { action: 'mood', user: 'Alex', date: '2026-12-16', mood: '😊', intensity: 4, note: '', clientId: 'client-1' });
  assert.equal(entriesFor(storage, 'Alex', '2026-12-17').length, 1);
  assert.equal(entriesFor(storage, 'Alex', '2026-12-16').length, 1);
});

test('a deduped retry does not broadcast a refresh', async () => {
  let broadcasts = 0;
  const storage = new Map();
  const ctx = makeContext(storage);
  const room = new QuestionNightRoom(ctx, {});
  room.broadcastRefresh = async () => { broadcasts += 1; };
  const body = { action: 'mood', user: 'Alex', date: '2026-12-17', mood: '😊', intensity: 4, note: '', clientId: 'client-1' };
  await post(room, body);
  assert.equal(broadcasts, 1);
  await post(room, body);
  assert.equal(broadcasts, 1);
});
