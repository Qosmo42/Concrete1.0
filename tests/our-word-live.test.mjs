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

function todayKey() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Perth', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = type => parts.find(part => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

async function guess(room, user, word, status = 'playing') {
  return post(room, { action: 'our-word-guess', user, guess: word, status });
}

test('our word: each player guesses on their own slot and sees the other live', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const first = await guess(room, 'Alex', 'heart');
  assert.equal(first.status, 200);
  assert.deepEqual(first.json.players.Alex.guesses, ['heart']);
  assert.equal(first.json.players.Alex.status, 'playing');
  assert.deepEqual(first.json.players.Chloe.guesses, []);
  assert.equal(first.json.date, todayKey());
  const second = await guess(room, 'Chloe', 'smile');
  assert.equal(second.status, 200);
  assert.deepEqual(second.json.players.Chloe.guesses, ['smile']);
  assert.deepEqual(second.json.players.Alex.guesses, ['heart']);
});

test('our word: a win ends your day and starts your streak, and you cannot guess again', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const won = await guess(room, 'Alex', 'heart', 'won');
  assert.equal(won.status, 200);
  assert.equal(won.json.players.Alex.status, 'won');
  assert.equal(won.json.streaks.Alex.current, 1);
  assert.equal(won.json.streaks.Alex.best, 1);
  assert.equal(won.json.streaks.Alex.lastWonDate, todayKey());
  const again = await guess(room, 'Alex', 'smile');
  assert.equal(again.status, 400);
  assert.match(again.json.error, /already finished/);
  // Chloe is untouched by Alex's win.
  assert.equal(won.json.players.Chloe.status, 'playing');
  assert.equal(won.json.streaks.Chloe.current, 0);
});

test('our word: a loss breaks the streak and six guesses is the limit', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const words = ['heart', 'smile', 'dream', 'happy', 'honey', 'candy'];
  for (let i = 0; i < 2; i++) {
    const res = await guess(room, 'Chloe', words[i]);
    assert.equal(res.status, 200);
  }
  // Claiming a loss after two guesses is rejected — the word is not lost yet.
  const early = await guess(room, 'Chloe', words[2], 'lost');
  assert.equal(early.status, 400);
  assert.match(early.json.error, /not lost yet/);
  for (let i = 2; i < 5; i++) {
    const res = await guess(room, 'Chloe', words[i]);
    assert.equal(res.status, 200);
  }
  const sixth = await guess(room, 'Chloe', words[5], 'lost');
  assert.equal(sixth.status, 200); // sixth guess: a loss is honest here
  assert.equal(sixth.json.players.Chloe.status, 'lost');
  assert.equal(sixth.json.streaks.Chloe.current, 0);
  const over = await guess(room, 'Chloe', 'roses');
  assert.equal(over.status, 400);
});

test('our word: bad guesses and strangers are rejected', async () => {
  const storage = new Map();
  const room = new QuestionNightRoom(makeContext(storage), {});
  const short = await guess(room, 'Alex', 'hey');
  assert.equal(short.status, 400);
  const stranger = await guess(room, 'Mallory', 'heart');
  assert.equal(stranger.status, 403);
  await guess(room, 'Alex', 'heart');
  const dupe = await guess(room, 'Alex', 'heart');
  assert.equal(dupe.status, 400);
  assert.match(dupe.json.error, /already on the board/);
});

test('our word: the shared view reports who is online', async () => {
  const storage = new Map();
  const bothOnline = [fakeSocket('Alex', '2000-01-04'), fakeSocket('Chloe', '2000-01-04')];
  const room = new QuestionNightRoom(makeContext(storage, bothOnline), {});
  const view = await getView(room, 'our-word');
  assert.equal(view.status, 200);
  assert.deepEqual(view.json.online.sort(), ['Alex', 'Chloe']);
  assert.equal(view.json.date, todayKey());
});
