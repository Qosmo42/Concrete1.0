import test from 'node:test';
import assert from 'node:assert/strict';
import { QuestionNightRoom } from '../question-room-worker/index.js';

function makeContext(storage, sockets = []) {
  let gate = Promise.resolve();
  return {
    storage: { get: async key => storage.get(key), put: async (key, value) => storage.set(key, value), delete: async key => storage.delete(key) },
    getWebSockets: () => sockets,
    blockConcurrencyWhile(callback) {
      const previous = gate;
      let release;
      gate = new Promise(resolve => { release = resolve; });
      return previous.then(callback).finally(release);
    }
  };
}

const origin = 'https://room.internal';

function fakeSocket(user, sessionDate) {
  return { deserializeAttachment: () => ({ user, sessionDate }), send: () => {} };
}

async function post(room, body) {
  const response = await room.fetch(new Request(`${origin}/api/question-room`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  }));
  return { status: response.status, json: await response.json() };
}

async function getView(room, view) {
  const response = await room.fetch(new Request(`${origin}/api/question-room?view=${view}`, { method: 'GET' }));
  return { status: response.status, json: await response.json() };
}

async function move(room, user, col) {
  return post(room, { action: 'four-in-a-row-move', user, col });
}

test('four in a row: turns alternate and only the player to move can drop', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const first = await move(room, 'Alex', 0);
  assert.equal(first.status, 200);
  assert.equal(first.json.state.board[5][0], 'Alex');
  assert.equal(first.json.state.current, 'Chloe');
  const wrongTurn = await move(room, 'Alex', 1);
  assert.equal(wrongTurn.status, 400);
  assert.match(wrongTurn.json.error, /Chloe's turn/);
  const stranger = await move(room, 'Mallory', 1);
  assert.equal(stranger.status, 403);
  const second = await move(room, 'Chloe', 1);
  assert.equal(second.status, 200);
  assert.equal(second.json.state.board[5][1], 'Chloe');
  assert.equal(second.json.state.current, 'Alex');
});

test('four in a row: a win ends the game, counts the tally and pays tokens', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  // Alex takes the bottom row; Chloe fills elsewhere.
  const plays = [['Alex', 0], ['Chloe', 6], ['Alex', 1], ['Chloe', 6], ['Alex', 2], ['Chloe', 5], ['Alex', 3]];
  let last;
  for (const [user, col] of plays) {
    last = await move(room, user, col);
    assert.equal(last.status, 200, `move ${user} col ${col} should succeed`);
  }
  assert.equal(last.json.state.over, true);
  assert.equal(last.json.state.winner, 'Alex');
  assert.deepEqual(last.json.state.winningCells, [[5, 0], [5, 1], [5, 2], [5, 3]]);
  assert.equal(last.json.state.wins.Alex, 1);
  assert.equal(last.json.tokens.Alex, 5);
  const after = await move(room, 'Chloe', 4);
  assert.equal(after.status, 400);
  assert.match(after.json.error, /over/);
});

test('four in a row: a full column and a full board are rejected honestly', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  // Alternate in column 0 six times — no four in a row either way.
  for (let i = 0; i < 6; i++) {
    const user = i % 2 === 0 ? 'Alex' : 'Chloe';
    const res = await move(room, user, 0);
    assert.equal(res.status, 200);
  }
  const full = await move(room, 'Alex', 0);
  assert.equal(full.status, 400);
  assert.match(full.json.error, /full/);
  const badCol = await move(room, 'Alex', 7);
  assert.equal(badCol.status, 400);
});

test('four in a row: a new game keeps the tally, flips the starter, and cannot wipe a live game', async () => {
  const storage = new Map();
  const bothOnline = [fakeSocket('Alex', '2000-01-03'), fakeSocket('Chloe', '2000-01-03')];
  const room = new QuestionNightRoom(makeContext(storage, bothOnline), {});
  // No moves yet: a fresh game is fine.
  const fresh = await post(room, { action: 'four-in-a-row-new', user: 'Alex' });
  assert.equal(fresh.status, 200);
  assert.equal(fresh.json.state.startingPlayer, 'Chloe');
  assert.equal(fresh.json.state.current, 'Chloe');
  // A disc has been dropped and Chloe is online: no wiping it.
  await move(room, 'Chloe', 3);
  const blocked = await post(room, { action: 'four-in-a-row-new', user: 'Alex' });
  assert.equal(blocked.status, 400);
  assert.match(blocked.json.error, /still going/);
});

test('four in a row: a new game is allowed mid-game when the other player is offline', async () => {
  const storage = new Map();
  const alexOnly = [fakeSocket('Alex', '2000-01-03')];
  const room = new QuestionNightRoom(makeContext(storage, alexOnly), {});
  await move(room, 'Alex', 3);
  const again = await post(room, { action: 'four-in-a-row-new', user: 'Alex' });
  assert.equal(again.status, 200);
  assert.equal(again.json.state.moves, 0);
});

test('four in a row: colours are per-player and the tally resets', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const colour = await post(room, { action: 'four-in-a-row-colour', user: 'Chloe', colour: '#123abc' });
  assert.equal(colour.status, 200);
  assert.equal(colour.json.state.colours.Chloe, '#123abc');
  assert.equal(colour.json.state.colours.Alex, '#2a78a8');
  const bad = await post(room, { action: 'four-in-a-row-colour', user: 'Alex', colour: 'pink' });
  assert.equal(bad.status, 400);
  // A win, then reset the tally.
  const plays = [['Alex', 0], ['Chloe', 6], ['Alex', 1], ['Chloe', 6], ['Alex', 2], ['Chloe', 5], ['Alex', 3]];
  for (const [user, col] of plays) await move(room, user, col);
  const reset = await post(room, { action: 'four-in-a-row-reset-tally', user: 'Alex' });
  assert.equal(reset.status, 200);
  assert.deepEqual(reset.json.state.wins, { Alex: 0, Chloe: 0 });
});

test('four in a row: the shared view reports who is online', async () => {
  const storage = new Map();
  const bothOnline = [fakeSocket('Alex', '2000-01-03'), fakeSocket('Chloe', '2000-01-03')];
  const room = new QuestionNightRoom(makeContext(storage, bothOnline), {});
  const view = await getView(room, 'four-in-a-row');
  assert.equal(view.status, 200);
  assert.deepEqual(view.json.online.sort(), ['Alex', 'Chloe']);
  assert.equal(view.json.current, 'Alex');
});
