import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  WORD_LENGTH,
  MAX_GUESSES,
  WIN_TOKENS,
  ANSWERS,
  VALID_WORDS,
  isValidGuess,
  hashString,
  pickWordForDate,
  todayKey,
  dayNumber,
  isYesterday,
  formatDateKey,
  evaluateGuess,
  buildShareGrid,
  emptyStreak,
  loadStreak,
  saveStreak,
  recordWin,
  recordLoss,
  emptyState,
  loadState,
  saveState,
} from '../assets/js/our-word.js';

function fakeStorage(initial) {
  var store = new Map(Object.entries(initial || {}));
  return {
    getItem: function (key) { return store.has(key) ? store.get(key) : null; },
    setItem: function (key, value) { store.set(key, String(value)); },
    removeItem: function (key) { store.delete(key); },
  };
}

test('game constants: five letters, six guesses, five tokens for a win', function () {
  assert.equal(WORD_LENGTH, 5);
  assert.equal(MAX_GUESSES, 6);
  assert.equal(WIN_TOKENS, 5);
});

test('answer list is all clean five-letter words, no duplicates', function () {
  assert.ok(ANSWERS.length >= 100, 'expected a real answer list, got ' + ANSWERS.length);
  var seen = new Set();
  for (const word of ANSWERS) {
    assert.equal(word.length, 5, word);
    assert.match(word, /^[a-z]+$/, word);
    assert.ok(!seen.has(word), 'duplicate answer: ' + word);
    seen.add(word);
  }
});

test('valid guess list covers every answer and is all five-letter words', function () {
  var valid = new Set(VALID_WORDS);
  assert.ok(VALID_WORDS.length > ANSWERS.length);
  for (const word of ANSWERS) assert.ok(valid.has(word), word + ' not a valid guess');
  for (const word of VALID_WORDS) {
    assert.equal(word.length, 5, word);
    assert.match(word, /^[a-z]+$/, word);
  }
  assert.equal(valid.size, VALID_WORDS.length, 'duplicate in valid list');
});

test('isValidGuess accepts answers, rejects junk and wrong lengths', function () {
  assert.equal(isValidGuess(ANSWERS[0]), true);
  assert.equal(isValidGuess(ANSWERS[0].toUpperCase()), true);
  assert.equal(isValidGuess('zzzzz'), false);
  assert.equal(isValidGuess('heart'), true);
  assert.equal(isValidGuess('hear'), false);
  assert.equal(isValidGuess('hearts'), false);
  assert.equal(isValidGuess(''), false);
  assert.equal(isValidGuess(null), false);
});

test('the same date always picks the same word, and it is an answer', function () {
  assert.equal(pickWordForDate('2026-11-30'), pickWordForDate('2026-11-30'));
  assert.ok(ANSWERS.includes(pickWordForDate('2026-11-30')));
  assert.ok(ANSWERS.includes(pickWordForDate('2027-03-09')));
});

test('different dates spread across the answer list', function () {
  var picked = new Set();
  for (var d = 1; d <= 60; d++) {
    var key = '2026-11-' + String(d).padStart(2, '0');
    picked.add(pickWordForDate(key));
  }
  assert.ok(picked.size > 20, 'only ' + picked.size + ' distinct words over 60 days');
});

test('hashString is deterministic', function () {
  assert.equal(hashString('2026-11-30'), hashString('2026-11-30'));
  assert.notEqual(hashString('2026-11-30'), hashString('2026-12-01'));
});

test('todayKey formats a local date as YYYY-MM-DD', function () {
  assert.equal(todayKey(new Date(2026, 10, 30)), '2026-11-30');
  assert.equal(todayKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('day numbers and yesterday detection', function () {
  assert.equal(dayNumber('2026-11-30') - dayNumber('2026-11-29'), 1);
  assert.equal(isYesterday('2026-11-29', '2026-11-30'), true);
  assert.equal(isYesterday('2026-11-28', '2026-11-30'), false);
  assert.equal(isYesterday('2026-11-30', '2026-11-30'), false);
  assert.equal(isYesterday(null, '2026-11-30'), false);
  // Across a month boundary.
  assert.equal(isYesterday('2026-11-30', '2026-12-01'), true);
});

test('formatDateKey renders 30 Nov 2026', function () {
  assert.equal(formatDateKey('2026-11-30'), '30 Nov 2026');
  assert.equal(formatDateKey('2027-03-09'), '9 Mar 2027');
  assert.equal(formatDateKey('not-a-date'), 'not-a-date');
});

test('all correct letters score correct', function () {
  assert.deepEqual(evaluateGuess('heart', 'heart'), ['correct', 'correct', 'correct', 'correct', 'correct']);
});

test('no shared letters score absent', function () {
  assert.deepEqual(evaluateGuess('jumps', 'heart'), ['absent', 'absent', 'absent', 'absent', 'absent']);
});

test('a letter in the wrong spot scores present', function () {
  // 'trail' vs 'heart': T and R are in 'heart' but in other spots.
  assert.deepEqual(evaluateGuess('trail', 'heart'), ['present', 'present', 'correct', 'absent', 'absent']);
});

test('repeated guess letters are capped by the answer count', function () {
  // 'eaten' vs 'heart': the E and A and T are all in the answer, but the
  // second E in the guess has nothing left to match, so it is absent.
  assert.deepEqual(evaluateGuess('eaten', 'heart'), ['present', 'present', 'present', 'absent', 'absent']);
  // 'deeds' vs 'heart': the E in spot 2 is correct and uses up the only E,
  // so the second E scores absent.
  assert.deepEqual(evaluateGuess('deeds', 'heart'), ['absent', 'correct', 'absent', 'absent', 'absent']);
});

test('repeated answer letters score each occurrence', function () {
  // 'llama' vs 'llama'-style: guess 'label' vs answer 'llama' — L correct,
  // second L present, A present.
  assert.deepEqual(evaluateGuess('label', 'llama'), ['correct', 'present', 'absent', 'absent', 'present']);
});

test('share grid shows the score and emoji rows', function () {
  var grid = buildShareGrid(['crane', 'heart'], 'heart', '2026-11-30');
  assert.ok(grid.startsWith('Our Word — 30 Nov 2026\n2/6\n'));
  assert.ok(grid.includes('⬜🟨🟩⬜🟨'));
  assert.ok(grid.includes('🟩🟩🟩🟩🟩'));
  assert.ok(grid.includes('💙🩷 Chloe & Alex'));
});

test('share grid marks a loss as X/6', function () {
  var guesses = ['crane', 'piano', 'dance', 'music', 'light', 'dream'];
  var grid = buildShareGrid(guesses, 'heart', '2026-11-30');
  assert.ok(grid.includes('X/6'));
  assert.equal(grid.split('\n').filter(function (l) { return l.includes('⬜') || l.includes('🟨') || l.includes('🟩'); }).length, 6);
});

test('first win starts a streak of one', function () {
  var streak = recordWin(emptyStreak(), '2026-11-30');
  assert.deepEqual(streak, { current: 1, best: 1, lastWonDate: '2026-11-30' });
});

test('a win the next day extends the streak', function () {
  var streak = recordWin(emptyStreak(), '2026-11-29');
  streak = recordWin(streak, '2026-11-30');
  assert.equal(streak.current, 2);
  assert.equal(streak.best, 2);
});

test('a win after a gap restarts the streak at one', function () {
  var streak = recordWin(emptyStreak(), '2026-11-27');
  streak = recordWin(streak, '2026-11-30');
  assert.equal(streak.current, 1);
  assert.equal(streak.best, 1);
});

test('winning twice on the same day counts once', function () {
  var streak = recordWin(emptyStreak(), '2026-11-30');
  streak = recordWin(streak, '2026-11-30');
  assert.equal(streak.current, 1);
});

test('a loss breaks the streak but keeps the best', function () {
  var streak = { current: 4, best: 4, lastWonDate: '2026-11-29' };
  var next = recordLoss(streak);
  assert.deepEqual(next, { current: 0, best: 4, lastWonDate: '2026-11-29' });
});

test('streak saves and loads, and bad data falls back to zero', function () {
  var storage = fakeStorage();
  assert.deepEqual(loadStreak(storage), { current: 0, best: 0, lastWonDate: null });
  saveStreak(storage, { current: 3, best: 5, lastWonDate: '2026-11-30' });
  assert.deepEqual(loadStreak(storage), { current: 3, best: 5, lastWonDate: '2026-11-30' });
  var broken = fakeStorage({ 'our-word-streak': 'not json{' });
  assert.deepEqual(loadStreak(broken), { current: 0, best: 0, lastWonDate: null });
});

test('state starts empty for today and reloads saved guesses', function () {
  var storage = fakeStorage();
  assert.deepEqual(loadState(storage, '2026-11-30'), { date: '2026-11-30', guesses: [], status: 'playing' });
  saveState(storage, { date: '2026-11-30', guesses: ['crane', 'heart'], status: 'won' });
  assert.deepEqual(loadState(storage, '2026-11-30'), { date: '2026-11-30', guesses: ['crane', 'heart'], status: 'won' });
});

test('state from another day is ignored', function () {
  var storage = fakeStorage({ 'our-word-state': JSON.stringify({ date: '2026-11-29', guesses: ['crane'], status: 'playing' }) });
  assert.deepEqual(loadState(storage, '2026-11-30'), { date: '2026-11-30', guesses: [], status: 'playing' });
});

test('bad state data falls back to an empty game', function () {
  var storage = fakeStorage({ 'our-word-state': 'not json{' });
  assert.deepEqual(loadState(storage, '2026-11-30'), { date: '2026-11-30', guesses: [], status: 'playing' });
  var junk = fakeStorage({ 'our-word-state': JSON.stringify({ date: '2026-11-30', guesses: 'nope', status: 'won' }) });
  assert.deepEqual(loadState(junk, '2026-11-30'), { date: '2026-11-30', guesses: [], status: 'playing' });
});

test('the page shows today’s date under the heading', function () {
  const page = readFileSync(new URL('../our-word.html', import.meta.url), 'utf8');
  assert.ok(page.includes('id="wordDate"'), 'our-word.html needs a wordDate element');
  const script = readFileSync(new URL('../assets/js/our-word.js', import.meta.url), 'utf8');
  assert.ok(script.includes("getElementById('wordDate')"), 'our-word.js needs to find the date element');
  assert.ok(script.includes('wordDateEl.textContent = formatDateKey(dateKey)'), 'our-word.js needs to fill in today’s date');
});
