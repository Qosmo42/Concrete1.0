import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORDS,
  MAX_WRONG,
  WIN_TOKENS,
  pickWord,
  newGame,
  guessLetter,
  maskedWord,
  isWon,
  isLost,
  isOver,
  wrongLetters,
  livesLeft,
} from '../assets/js/hangman.js';

test('word list is the 30 love words, all five capital letters', () => {
  assert.equal(WORDS.length, 30);
  assert.ok(new Set(WORDS).size === WORDS.length, 'words should be unique');
  for (const word of WORDS) {
    assert.match(word, /^[A-Z]{5}$/, word);
  }
  assert.ok(WORDS.includes('HEART'));
});

test('pickWord always returns a word from the list', () => {
  for (let i = 0; i < 50; i++) {
    assert.ok(WORDS.includes(pickWord()));
  }
  // Deterministic with an injected random source.
  assert.equal(pickWord(() => 0), WORDS[0]);
  assert.equal(pickWord(() => 0.999), WORDS[WORDS.length - 1]);
});

test('a correct guess reveals the letter, a wrong guess costs a life', () => {
  const state = newGame('HEART');
  assert.equal(maskedWord(state), '_ _ _ _ _');
  assert.equal(livesLeft(state), MAX_WRONG);
  assert.equal(guessLetter(state, 'H'), 'correct');
  assert.equal(maskedWord(state), 'H _ _ _ _');
  assert.equal(guessLetter(state, 'h'), 'already');
  assert.equal(guessLetter(state, 'Z'), 'wrong');
  assert.equal(livesLeft(state), MAX_WRONG - 1);
  assert.deepEqual(wrongLetters(state), ['Z']);
  assert.equal(guessLetter(state, '1'), 'invalid');
  assert.equal(guessLetter(state, ''), 'invalid');
});

test('guessing every letter wins the game and awards the token prize', () => {
  const state = newGame('ROSES');
  for (const ch of ['R', 'O', 'S', 'E']) assert.equal(guessLetter(state, ch), 'correct');
  assert.ok(isWon(state));
  assert.ok(isOver(state));
  assert.equal(maskedWord(state), 'R O S E S');
  assert.equal(guessLetter(state, 'X'), 'over');
  assert.equal(WIN_TOKENS, 5);
});

test('six wrong guesses break the heart', () => {
  const state = newGame('HEART');
  for (const ch of ['B', 'C', 'D', 'F', 'G', 'I']) {
    assert.equal(guessLetter(state, ch), 'wrong');
  }
  assert.ok(isLost(state));
  assert.ok(isOver(state));
  assert.equal(livesLeft(state), 0);
  assert.equal(guessLetter(state, 'H'), 'over');
});

test('repeated letters only need one guess', () => {
  const state = newGame('SWEET');
  assert.equal(guessLetter(state, 'E'), 'correct');
  assert.equal(maskedWord(state), '_ _ E E _');
});
