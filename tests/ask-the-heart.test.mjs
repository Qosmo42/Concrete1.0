import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWERS, MOODS, REASSURING, isEndingQuestion, pickAnswer, pushRecent } from '../assets/js/ask-the-heart.js';

test('answer list has 24 answers, 8 of each mood, all unique', () => {
  assert.equal(ANSWERS.length, 24);
  const texts = ANSWERS.map((a) => a.text);
  assert.equal(new Set(texts).size, texts.length, 'answers should be unique');
  for (const mood of MOODS) {
    const count = ANSWERS.filter((a) => a.mood === mood).length;
    assert.equal(count, 8, `expected 8 ${mood} answers, got ${count}`);
  }
  for (const answer of ANSWERS) {
    assert.equal(typeof answer.text, 'string');
    assert.ok(answer.text.length > 0, 'answer text should not be empty');
    assert.ok(MOODS.includes(answer.mood), `unknown mood: ${answer.mood}`);
  }
});

test('pickAnswer always returns an answer from the list', () => {
  for (let i = 0; i < 50; i++) {
    const picked = pickAnswer();
    assert.ok(ANSWERS.includes(picked.answer));
  }
  // Deterministic with an injected random source.
  assert.equal(pickAnswer(() => 0).answer, ANSWERS[0]);
  assert.equal(pickAnswer(() => 0.999).answer, ANSWERS[ANSWERS.length - 1]);
});

test('pickAnswer never repeats the previous answer straight away', () => {
  for (const previous of ANSWERS) {
    const picked = pickAnswer(() => ANSWERS.indexOf(previous) / ANSWERS.length, previous.text);
    assert.notEqual(picked.answer.text, previous.text);
  }
});

test('isEndingQuestion spots break-up questions and leaves the rest alone', () => {
  const ending = [
    'will she break up with me',
    'will we break up',
    'is she going to leave me',
    'will he dump me',
    'is it over between us',
    'does she hate me',
    'will he cheat on me',
    'will she stop loving me',
    'are we going to split up',
  ];
  for (const q of ending) assert.equal(isEndingQuestion(q), true, q);
  const notEnding = [
    'will it rain tomorrow',
    'should we get pizza',
    'does she love me',
    'does she still love me',
    'will we watch a film tonight',
    '',
    '   ',
  ];
  for (const q of notEnding) assert.equal(isEndingQuestion(q), false, q);
  assert.equal(isEndingQuestion('WILL SHE BREAK UP WITH ME'), true, 'case-insensitive');
  assert.equal(isEndingQuestion(null), false);
  assert.equal(isEndingQuestion(undefined), false);
});

test('ending questions only ever get a reassuring no, never yes or maybe', () => {
  const allowed = new Set([
    ...REASSURING.map((a) => a.text),
    ...ANSWERS.filter((a) => a.mood === 'no').map((a) => a.text),
  ]);
  assert.ok(REASSURING.length > 0, 'needs reassuring answers');
  assert.ok(REASSURING.every((a) => a.mood === 'no'), 'reassuring answers must be no-answers');
  let previousText = '';
  for (let i = 0; i < 200; i++) {
    const picked = pickAnswer(Math.random, previousText, 'will she break up with me');
    assert.equal(picked.answer.mood, 'no', picked.answer.text);
    assert.ok(allowed.has(picked.answer.text), picked.answer.text);
    assert.notEqual(picked.answer.text, previousText, 'must not repeat straight away');
    previousText = picked.answer.text;
  }
});

test('ordinary questions still draw from all 24 answers', () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const picked = pickAnswer(Math.random, '', 'will it rain tomorrow');
    seen.add(picked.answer.mood);
  }
  assert.deepEqual([...seen].sort(), ['maybe', 'no', 'yes']);
});

test('pushRecent keeps only the newest three entries, newest first', () => {
  let recent = [];
  recent = pushRecent(recent, { q: 'one', a: 'Yes', mood: 'yes' }, 3);
  recent = pushRecent(recent, { q: 'two', a: 'No', mood: 'no' }, 3);
  recent = pushRecent(recent, { q: 'three', a: 'Maybe', mood: 'maybe' }, 3);
  recent = pushRecent(recent, { q: 'four', a: 'Yes', mood: 'yes' }, 3);
  assert.equal(recent.length, 3);
  assert.equal(recent[0].q, 'four');
  assert.equal(recent[2].q, 'two');
});
