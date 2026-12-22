import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  JOURNEY_KEY,
  JOURNEY_STOPS,
  FINAL_MESSAGE,
  normalizeAnswer,
  isCorrectAnswer,
  createJourneyState,
  loadJourney,
  saveJourney,
  markStopSolved,
  solvedCount,
  isJourneyComplete,
  collectedWords,
  stopForPage,
  nextUnsolvedStop,
} from '../assets/js/journey.js';
import {
  SECRETS_KEY,
  WHISPERS,
  STARS,
  RIDDLE_ANSWERS,
  isRiddleAnswer,
  createSecretsState,
  loadSecretsState,
  saveSecretsState,
  mergeFound,
  secretsProgress,
  stageLabel,
} from '../assets/js/secrets.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

function fakeStorage(initial) {
  const store = new Map(Object.entries(initial || {}));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => {
      store.set(key, String(value));
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

/* ---------------- The journey trail ---------------- */

test('the journey has five stops on five different pages, spelling the final message', () => {
  assert.equal(JOURNEY_STOPS.length, 5);
  assert.equal(new Set(JOURNEY_STOPS.map((s) => s.id)).size, 5);
  assert.equal(new Set(JOURNEY_STOPS.map((s) => s.page)).size, 5);
  assert.equal(new Set(JOURNEY_STOPS.map((s) => s.word)).size, 5);
  assert.equal(FINAL_MESSAGE, 'YOU ARE MY FAVOURITE ADVENTURE');
  for (const stop of JOURNEY_STOPS) {
    assert.equal(stop.hints.length, 2, stop.id + ' needs exactly two nudges');
    assert.ok(stop.answers.length >= 1, stop.id + ' needs an answer');
    assert.ok(stop.riddle.length > 20, stop.id + ' riddle is too short to solve from');
    assert.ok(stop.next.length > 0, stop.id + ' needs a next-stop pointer');
  }
});

test('answers are checked case- and punctuation-insensitively', () => {
  const hub = JOURNEY_STOPS[0];
  assert.equal(isCorrectAnswer(hub, 'you'), true);
  assert.equal(isCorrectAnswer(hub, ' YOU '), true);
  assert.equal(isCorrectAnswer(hub, 'You!'), true);
  assert.equal(isCorrectAnswer(hub, 'me'), false);
  assert.equal(isCorrectAnswer(hub, ''), false);
  assert.equal(isCorrectAnswer(hub, 'yours'), false);
  // Favourite accepts both spellings.
  const calendar = JOURNEY_STOPS[3];
  assert.equal(isCorrectAnswer(calendar, 'favourite'), true);
  assert.equal(isCorrectAnswer(calendar, 'favorite'), true);
  assert.equal(isCorrectAnswer(calendar, 'favourite!'), true);
  assert.equal(isCorrectAnswer(calendar, 'favourites'), false);
});

test('journey state round-trips through storage and survives bad data', () => {
  const storage = fakeStorage();
  assert.deepEqual(loadJourney(storage), createJourneyState());
  let state = markStopSolved(createJourneyState(), 'journey-2');
  saveJourney(storage, state);
  assert.equal(loadJourney(storage).solved['journey-2'], true);
  assert.equal(loadJourney(storage).completed, false);

  const broken = fakeStorage({ [JOURNEY_KEY]: 'not json{' });
  assert.deepEqual(loadJourney(broken), createJourneyState());
  const wrongShape = fakeStorage({ [JOURNEY_KEY]: JSON.stringify({ solved: 'nope' }) });
  assert.deepEqual(loadJourney(wrongShape), createJourneyState());
  // Unknown ids in storage are ignored.
  const stray = fakeStorage({ [JOURNEY_KEY]: JSON.stringify({ solved: { 'journey-1': true, bogus: true } }) });
  assert.deepEqual(Object.keys(loadJourney(stray).solved), ['journey-1']);
});

test('solving stops in any order still completes the journey with words in trail order', () => {
  let state = createJourneyState();
  assert.equal(solvedCount(state), 0);
  assert.equal(isJourneyComplete(state), false);
  assert.deepEqual(collectedWords(state), [null, null, null, null, null]);
  assert.equal(nextUnsolvedStop(state).id, 'journey-1');

  state = markStopSolved(state, 'journey-5');
  state = markStopSolved(state, 'journey-1');
  assert.equal(solvedCount(state), 2);
  assert.deepEqual(collectedWords(state), ['YOU', null, null, null, 'ADVENTURE']);
  assert.equal(nextUnsolvedStop(state).id, 'journey-2');

  // Solving the same stop twice changes nothing.
  state = markStopSolved(state, 'journey-1');
  assert.equal(solvedCount(state), 2);

  for (const id of ['journey-2', 'journey-3', 'journey-4']) state = markStopSolved(state, id);
  assert.equal(isJourneyComplete(state), true);
  assert.equal(state.completed, true);
  assert.ok(state.completedAt);
  assert.deepEqual(collectedWords(state), ['YOU', 'ARE', 'MY', 'FAVOURITE', 'ADVENTURE']);
  assert.equal(nextUnsolvedStop(state), null);
});

test('stopForPage finds the right stop for each page and none for other pages', () => {
  assert.equal(stopForPage('/index.html').id, 'journey-1');
  assert.equal(stopForPage('/').id, 'journey-1');
  assert.equal(stopForPage('/games.html').id, 'journey-2');
  assert.equal(stopForPage('/story.html').id, 'journey-3');
  assert.equal(stopForPage('/calendar.html').id, 'journey-4');
  assert.equal(stopForPage('/milestones.html').id, 'journey-5');
  assert.equal(stopForPage('/secrets.html'), null);
  assert.equal(stopForPage('/whiteboard.html'), null);
  assert.equal(stopForPage('/login.html'), null);
});

/* ---------------- The Secrets page ---------------- */

test('the riddle accepts memory or memories, and nothing else close', () => {
  assert.equal(isRiddleAnswer('memory'), true);
  assert.equal(isRiddleAnswer('Memories'), true);
  assert.equal(isRiddleAnswer(' MEMORY '), true);
  assert.equal(isRiddleAnswer('memories!'), true);
  assert.equal(isRiddleAnswer('memorie'), false);
  assert.equal(isRiddleAnswer('remember'), false);
  assert.equal(isRiddleAnswer(''), false);
  assert.equal(RIDDLE_ANSWERS.length, 2);
});

test('secrets progress moves through the three stages to complete', () => {
  let state = createSecretsState();
  assert.deepEqual(secretsProgress(state), { whispers: 0, stars: 0, riddleSolved: false, stage: 1, complete: false });
  assert.equal(stageLabel(secretsProgress(state)), 'Stage 1 of 3 · Find the three hidden whispers');

  mergeFound(state, ['w1', 'w2']);
  assert.equal(secretsProgress(state).stage, 1);
  mergeFound(state, ['w3']);
  assert.equal(secretsProgress(state).stage, 2);
  assert.equal(stageLabel(secretsProgress(state)), 'Stage 2 of 3 · Solve the riddle');

  mergeFound(state, ['riddle']);
  const p = secretsProgress(state);
  assert.equal(p.riddleSolved, true);
  assert.equal(p.stage, 3);
  assert.equal(p.complete, false);
  assert.equal(stageLabel(p), 'Stage 3 of 3 · Catch the five glimmers of starlight');

  mergeFound(state, ['1', '2', '3', '4', '5']);
  assert.equal(secretsProgress(state).complete, true);
  assert.equal(stageLabel(secretsProgress(state)), 'All secrets found! 🎉');
});

test('secrets progress survives a round-trip through localStorage and dedupes', () => {
  const storage = fakeStorage();
  const state = createSecretsState();
  assert.equal(mergeFound(state, ['w1', 'w2']), true);
  assert.equal(mergeFound(state, ['w1']), false);
  assert.equal(mergeFound(state, []), false);
  saveSecretsState(storage, state);
  assert.deepEqual(loadSecretsState(storage), { found: ['w1', 'w2'] });
  assert.deepEqual(loadSecretsState(fakeStorage()), createSecretsState());
  assert.deepEqual(loadSecretsState(fakeStorage({ [SECRETS_KEY]: 'garbage' })), createSecretsState());
  assert.deepEqual(loadSecretsState(fakeStorage({ [SECRETS_KEY]: JSON.stringify({ found: 'nope' }) })), createSecretsState());
});

/* ---------------- Wiring: pages, hints, precache ---------------- */

test('the secrets page has the journey section, the fixed hint, and no inline puzzle script', () => {
  const html = read('secrets.html');
  assert.ok(html.includes('id="journey"'), 'journey section missing');
  assert.ok(html.includes('id="journeyStops"'), 'journey trail list missing');
  assert.ok(html.includes('id="journeyReveal"'), 'final reveal missing');
  assert.ok(html.includes('id="stageBanner"'), 'stage banner missing');
  assert.ok(html.includes('assets/js/secrets.js'), 'secrets module not loaded');
  assert.ok(!html.includes('seven letters'), 'the riddle hint still claims seven letters (memory is six, memories is eight)');
  assert.ok(html.includes('six letters, or eight'), 'fixed riddle hint missing');
  assert.ok(html.includes('href="#journey"'), 'secret box should link on to the journey');
  assert.ok(html.includes('tabindex="0"'), 'hotspots should be keyboard-focusable');
});

test('every journey stop page loads the journey script', () => {
  for (const stop of JOURNEY_STOPS) {
    const html = read(stop.page);
    assert.ok(html.includes('assets/js/journey.js'), stop.page + ' does not load journey.js');
  }
  const secrets = read('secrets.html');
  assert.ok(!secrets.includes('assets/js/journey.js'), 'secrets page gets journey logic via secrets.js, not a second tag');
});

test('the service worker precaches the new secrets and journey scripts', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("'/assets/js/journey.js'"), 'journey.js not precached');
  assert.ok(sw.includes("'/assets/js/secrets.js'"), 'secrets.js not precached');
  assert.match(sw, /CACHE_NAME = 'couples-v\d+'/);
});

test('the journey key floats above the stickers button', () => {
  // The draggable stickers button (52px at bottom:16px) lives in the
  // bottom-left corner. The key used to sit there too, underneath it,
  // so tapping it did nothing. (The old reactions button that used to
  // share the corner is gone since Slice 2.)
  const src = read('assets/js/journey.js');
  const rule = src.match(/\.journey-marker\{[^}]*\}/);
  assert.ok(rule, 'journey marker style missing');
  const bottom = Number(rule[0].match(/bottom:(\d+)px/)?.[1]);
  // 16px + 52px button, plus room: the key must start clear of it.
  assert.ok(bottom >= 90, 'journey key bottom is ' + bottom + 'px, inside the stickers corner');
  assert.ok(rule[0].includes('left:14px'), 'journey key should stay on the left');
});
