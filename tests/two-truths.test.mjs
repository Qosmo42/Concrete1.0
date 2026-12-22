import test from 'node:test';
import assert from 'node:assert/strict';
import {
  otherUser,
  normalizePerson,
  defaultState,
  normalizeState,
  validateStatements,
  randomOrder,
  displayStatements,
  applyLocalSet,
  applyLocalGuess,
  CORRECT_GUESS_TOKENS
} from '../assets/js/two-truths.js';

const TRUTHS = ['I can whistle', 'I have a pet fish', 'I once met a parrot'];

test('otherUser swaps Alex and Chloe', () => {
  assert.equal(otherUser('Alex'), 'Chloe');
  assert.equal(otherUser('Chloe'), 'Alex');
  assert.equal(otherUser('Bob'), null);
  assert.equal(normalizePerson('Alex'), 'Alex');
  assert.equal(normalizePerson('nobody'), 'Unknown');
});

test('validateStatements needs three different short ones', () => {
  assert.deepEqual(validateStatements(TRUTHS), { ok: true, statements: TRUTHS });
  assert.equal(validateStatements(['a', 'b']).ok, false);
  assert.equal(validateStatements(['a', 'b', '']).ok, false);
  assert.equal(validateStatements(['dup', 'DUP', 'x']).ok, false);
});

test('randomOrder shuffles 0, 1, 2', () => {
  assert.deepEqual(randomOrder(() => 0.99), [0, 1, 2]);
  assert.deepEqual(randomOrder(() => 0), [1, 2, 0]);
});

test('displayStatements follows the stored order', () => {
  const set = { statements: TRUTHS, lie: 0, order: [1, 2, 0], at: '', guessed: null };
  assert.deepEqual(displayStatements(set), ['I have a pet fish', 'I once met a parrot', 'I can whistle']);
});

test('demo mode: write a set, guess it, and score', () => {
  const state = defaultState();
  const saved = applyLocalSet(state, 'Alex', TRUTHS, 2, '2026-12-09T00:00:00.000Z', () => 0.99);
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.state.sets.Alex.order, [0, 1, 2]);
  // A second set while one waits is refused.
  assert.equal(applyLocalSet(saved.state, 'Alex', TRUTHS, 0).ok, false);
  // Wrong guess: display position 0 is a truth.
  const wrong = applyLocalGuess(saved.state, 'Chloe', 0, '2026-12-09T00:05:00.000Z');
  assert.equal(wrong.ok, true);
  assert.equal(wrong.correct, false);
  assert.equal(wrong.lieStatement, TRUTHS[2]);
  assert.equal(wrong.state.score.Chloe, 0);
  // A right guess on a fresh set scores, with the token amount.
  const fresh = applyLocalSet(defaultState(), 'Chloe', TRUTHS, 0, '2026-12-09T00:00:00.000Z', () => 0.99);
  const right = applyLocalGuess(fresh.state, 'Alex', 0, '2026-12-09T00:05:00.000Z');
  assert.equal(right.correct, true);
  assert.equal(right.state.score.Alex, 1);
  assert.equal(CORRECT_GUESS_TOKENS, 3);
  // No guessing your own set, and no guessing twice.
  assert.equal(applyLocalGuess(fresh.state, 'Chloe', 0).ok, false);
  assert.equal(applyLocalGuess(right.state, 'Alex', 0).ok, false);
});

test('demo mode keeps the lie hidden in a stripped state', () => {
  const state = defaultState();
  const saved = applyLocalSet(state, 'Alex', TRUTHS, 1, '2026-12-09T00:00:00.000Z', () => 0.99);
  // The API strips the lie for the guesser; the client must not drop
  // the set just because the lie is null.
  const stripped = normalizeState({
    ...saved.state,
    sets: { ...saved.state.sets, Alex: { ...saved.state.sets.Alex, lie: null } }
  });
  assert.equal(stripped.sets.Alex.lie, null);
  assert.deepEqual(displayStatements(stripped.sets.Alex), TRUTHS);
});
