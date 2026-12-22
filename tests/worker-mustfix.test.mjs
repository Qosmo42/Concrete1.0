import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { QuestionNightRoom } from '../question-room-worker/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const workerSrc = readFileSync(join(root, 'question-room-worker/index.js'), 'utf8');

// Fake of the Durable Object storage API backed by a Map.
// list() mirrors the real behaviour: returns a Map, sorted by key,
// filtered by prefix/start/end, with optional limit and reverse.
function makeStorage(map) {
  return {
    async get(keyOrKeys) {
      if (Array.isArray(keyOrKeys)) {
        const out = new Map();
        for (const key of keyOrKeys) if (map.has(key)) out.set(key, map.get(key));
        return out;
      }
      return map.get(keyOrKeys);
    },
    async put(keyOrEntries, value) {
      if (keyOrEntries && typeof keyOrEntries === 'object') {
        for (const [key, val] of Object.entries(keyOrEntries)) map.set(key, val);
        return;
      }
      map.set(keyOrEntries, value);
    },
    async delete(keyOrKeys) {
      if (Array.isArray(keyOrKeys)) {
        let count = 0;
        for (const key of keyOrKeys) if (map.delete(key)) count++;
        return count;
      }
      return map.delete(keyOrKeys);
    },
    async deleteAll() {
      map.clear();
    },
    async list(options = {}) {
      const { prefix, start, end, limit, reverse } = options;
      let keys = [...map.keys()].sort();
      if (prefix !== undefined) keys = keys.filter(key => key.startsWith(prefix));
      if (start !== undefined) keys = keys.filter(key => key >= start);
      if (end !== undefined) keys = keys.filter(key => key < end);
      if (reverse) keys.reverse();
      if (limit !== undefined) keys = keys.slice(0, limit);
      return new Map(keys.map(key => [key, map.get(key)]));
    }
  };
}

function makeContext(storage) {
  let gate = Promise.resolve();
  return {
    storage: makeStorage(storage),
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

async function get(room, query) {
  const response = await room.fetch(new Request(`${origin}/api/question-room?${query}`));
  return { status: response.status, json: await response.json() };
}

test('a finished bouncy-balls wave reads back as 0 remaining, not 40', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const saved = await post(room, { action: 'bouncy-balls', user: 'Alex', state: { wave: 2, waveRemaining: 0 } });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.state.waveRemaining, 0);
  const read = await get(room, 'view=bouncy-balls&user=Alex');
  assert.equal(read.status, 200);
  assert.equal(read.json.waveRemaining, 0);
});

test('a missing waveRemaining still defaults to a full wave', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const saved = await post(room, { action: 'bouncy-balls', user: 'Alex', state: { wave: 1 } });
  assert.equal(saved.json.state.waveRemaining, 40);
  const read = await get(room, 'view=bouncy-balls&user=Alex');
  assert.equal(read.json.waveRemaining, 40);
});

test('a null or empty waveRemaining still defaults to a full wave, not 0', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const savedNull = await post(room, { action: 'bouncy-balls', user: 'Alex', state: { wave: 1, waveRemaining: null } });
  assert.equal(savedNull.json.state.waveRemaining, 40);
  const savedEmpty = await post(room, { action: 'bouncy-balls', user: 'Chloe', state: { wave: 1, waveRemaining: '' } });
  assert.equal(savedEmpty.json.state.waveRemaining, 40);
});

test('a sticker can be moved to the exact left and top edge (x 0, y 0)', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const placed = await post(room, { action: 'sticker-place', user: 'Alex', placement: { stickerId: '🌟', kind: 'emoji', page: 'stickers', size: 1, x: 50, y: 50 } });
  assert.equal(placed.status, 200);
  const moved = await post(room, { action: 'sticker-move', user: 'Alex', placementId: placed.json.placementId, x: 0, y: 0 });
  assert.equal(moved.status, 200);
  const view = await get(room, 'view=stickers&user=Alex');
  assert.equal(view.json.placements.length, 1);
  assert.equal(view.json.placements[0].x, 0);
  assert.equal(view.json.placements[0].y, 0);
});

test('a sticker move with no x or y keeps the old position', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const placed = await post(room, { action: 'sticker-place', user: 'Alex', placement: { stickerId: '🌟', kind: 'emoji', page: 'stickers', size: 1, x: 30, y: 40 } });
  await post(room, { action: 'sticker-move', user: 'Alex', placementId: placed.json.placementId, size: 2 });
  const view = await get(room, 'view=stickers&user=Alex');
  assert.equal(view.json.placements[0].x, 30);
  assert.equal(view.json.placements[0].y, 40);
  assert.equal(view.json.placements[0].size, 2);
});

test('a sticker move with a null x keeps the old position instead of moving to 0', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const placed = await post(room, { action: 'sticker-place', user: 'Alex', placement: { stickerId: '🌟', kind: 'emoji', page: 'stickers', size: 1, x: 30, y: 40 } });
  await post(room, { action: 'sticker-move', user: 'Alex', placementId: placed.json.placementId, x: null, y: 5 });
  const view = await get(room, 'view=stickers&user=Alex');
  assert.equal(view.json.placements[0].x, 30);
  assert.equal(view.json.placements[0].y, 5);
});

test('the dead reaction branch is gone', () => {
  assert.doesNotMatch(workerSrc, /broadcastReaction/, 'no broadcastReaction call or definition remains');
  assert.doesNotMatch(workerSrc, /payload\.type === 'reaction'/, 'no reaction socket branch remains');
});

test('a reaction socket message is ignored instead of throwing', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const socket = {
    deserializeAttachment: () => ({ user: 'Alex', sessionDate: '2000-01-01' }),
    send: () => {}
  };
  await room.webSocketMessage(socket, JSON.stringify({ type: 'reaction', emoji: '❤️' }));
});

test('a truth-dare storage failure comes back as a JSON 500, not a bare rejection', async () => {
  const storage = new Map();
  const ctx = makeContext(storage);
  const realGet = ctx.storage.get;
  ctx.storage.get = async key => {
    if (key === 'truthDareData') throw new Error('storage boom');
    return realGet(key);
  };
  const room = new QuestionNightRoom(ctx, {});
  const result = await post(room, { action: 'truth-dare', user: 'Alex', operation: 'rules', rules: { maxDaresInRow: 3, dareAfterTruths: 5 } });
  assert.equal(result.status, 500);
  assert.match(result.json.error, /storage boom/);
});
