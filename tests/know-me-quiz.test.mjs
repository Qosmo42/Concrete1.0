import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERFECT_TOKENS,
  MIN_TOKENS_TOTAL,
  STARTER_QUESTIONS,
  normalizePerson,
  isOptionIndex,
  questionsAbout,
  answeredQuestions,
  unansweredQuestions,
  scorePicks,
  bestScores,
  isValidQuestion,
  isTokenEligible
} from '../assets/js/know-me-quiz.js';

const QUESTIONS = STARTER_QUESTIONS;
const ANSWERS = {
  Alex: { 'q-alex-colour': 1, 'q-alex-holiday': 0, 'q-alex-food': 2 },
  Chloe: { 'q-chloe-movie': 3 }
};
// What the server sends back: only the ids each person answered,
// never the other person's answer values.
const ANSWERED = {
  Alex: ['q-alex-colour', 'q-alex-holiday', 'q-alex-food'],
  Chloe: ['q-chloe-movie']
};

test('the starter set is 8 questions, 4 about each person, each with 4 options', function () {
  assert.equal(QUESTIONS.length, 8);
  assert.equal(questionsAbout(QUESTIONS, 'Alex').length, 4);
  assert.equal(questionsAbout(QUESTIONS, 'Chloe').length, 4);
  for (const q of QUESTIONS) {
    assert.equal(q.options.length, 4);
    assert.ok(q.options.every(o => typeof o === 'string' && o.trim() !== ''));
  }
  assert.equal(new Set(QUESTIONS.map(q => q.id)).size, 8);
});

test('a perfect score is worth 5 tokens', function () {
  assert.equal(PERFECT_TOKENS, 5);
});

test('isOptionIndex only accepts 0 to 3', function () {
  assert.equal(isOptionIndex(0), true);
  assert.equal(isOptionIndex(3), true);
  assert.equal(isOptionIndex(4), false);
  assert.equal(isOptionIndex(-1), false);
  assert.equal(isOptionIndex('1'), false);
  assert.equal(isOptionIndex(null), false);
});

test('answered and unanswered questions split on the answered ids list', function () {
  assert.deepEqual(
    answeredQuestions(QUESTIONS, ANSWERED, 'Alex').map(q => q.id),
    ['q-alex-colour', 'q-alex-holiday', 'q-alex-food']
  );
  assert.deepEqual(
    unansweredQuestions(QUESTIONS, ANSWERED, 'Alex').map(q => q.id),
    ['q-alex-song']
  );
  assert.deepEqual(
    answeredQuestions(QUESTIONS, ANSWERED, 'Chloe').map(q => q.id),
    ['q-chloe-movie']
  );
  // No answers at all: everything is unanswered, nothing is asked.
  assert.equal(answeredQuestions(QUESTIONS, { Alex: [], Chloe: [] }, 'Alex').length, 0);
  assert.equal(unansweredQuestions(QUESTIONS, { Alex: [], Chloe: [] }, 'Alex').length, 4);
  // Missing or junk answered maps behave like no answers.
  assert.equal(answeredQuestions(QUESTIONS, null, 'Alex').length, 0);
  assert.equal(unansweredQuestions(QUESTIONS, null, 'Alex').length, 4);
});

test('scoring only counts questions the about-person answered', function () {
  const picks = {
    'q-alex-colour': 1,
    'q-alex-holiday': 2,
    'q-alex-food': 2,
    // Picking the unanswered song question must not count either way.
    'q-alex-song': 0
  };
  assert.deepEqual(scorePicks(QUESTIONS, ANSWERS, 'Alex', picks), { score: 2, total: 3 });
  assert.deepEqual(
    scorePicks(QUESTIONS, ANSWERS, 'Alex', { 'q-alex-colour': 1, 'q-alex-holiday': 0, 'q-alex-food': 2 }),
    { score: 3, total: 3 }
  );
  assert.deepEqual(scorePicks(QUESTIONS, ANSWERS, 'Alex', {}), { score: 0, total: 3 });
});

test('best scores keep only the best per (user, about) pair and allow retakes', function () {
  const attempts = [
    { user: 'Alex', about: 'Chloe', score: 1, total: 4, at: '2026-12-19T00:00:00.000Z' },
    { user: 'Alex', about: 'Chloe', score: 3, total: 4, at: '2026-12-19T01:00:00.000Z' },
    { user: 'Alex', about: 'Chloe', score: 2, total: 4, at: '2026-12-19T02:00:00.000Z' },
    { user: 'Chloe', about: 'Alex', score: 4, total: 4, at: '2026-12-19T03:00:00.000Z' }
  ];
  const best = bestScores(attempts);
  assert.deepEqual(best['Alex|Chloe'], { user: 'Alex', about: 'Chloe', score: 3, total: 4, at: '2026-12-19T01:00:00.000Z' });
  assert.deepEqual(best['Chloe|Alex'], { user: 'Chloe', about: 'Alex', score: 4, total: 4, at: '2026-12-19T03:00:00.000Z' });
  // A later worse retake never lowers the best.
  assert.equal(bestScores([...attempts, { user: 'Chloe', about: 'Alex', score: 0, total: 4 }])['Chloe|Alex'].score, 4);
  // Junk attempts are ignored, not kept.
  assert.deepEqual(bestScores([{ user: 'Alex', about: 'Alex', score: 4, total: 4 }]), {});
  assert.deepEqual(bestScores([{ user: 'Alex', about: 'Chloe', score: 5, total: 4 }]), {});
  assert.deepEqual(bestScores(null), {});
});

test('best scores compare ratios, and the newest wins a tie on ratio', function () {
  // 3/3 beats 4/6 even though 4 is the bigger raw score.
  const attempts = [
    { user: 'Alex', about: 'Chloe', score: 4, total: 6, at: '2026-12-19T00:00:00.000Z' },
    { user: 'Alex', about: 'Chloe', score: 3, total: 3, at: '2026-12-19T01:00:00.000Z' }
  ];
  assert.deepEqual(bestScores(attempts)['Alex|Chloe'], { user: 'Alex', about: 'Chloe', score: 3, total: 3, at: '2026-12-19T01:00:00.000Z' });
  // The other way round, the 3/3 still wins.
  assert.deepEqual(bestScores([...attempts].reverse())['Alex|Chloe'], { user: 'Alex', about: 'Chloe', score: 3, total: 3, at: '2026-12-19T01:00:00.000Z' });
  // An equal ratio is a tie, and the newest attempt wins it.
  const tied = [
    { user: 'Alex', about: 'Chloe', score: 2, total: 4, at: '2026-12-19T00:00:00.000Z' },
    { user: 'Alex', about: 'Chloe', score: 4, total: 8, at: '2026-12-19T01:00:00.000Z' }
  ];
  assert.deepEqual(bestScores(tied)['Alex|Chloe'], { user: 'Alex', about: 'Chloe', score: 4, total: 8, at: '2026-12-19T01:00:00.000Z' });
});

test('tokens need a perfect score on at least 3 questions', function () {
  assert.equal(MIN_TOKENS_TOTAL, 3);
  assert.equal(isTokenEligible(3, 3), true);
  assert.equal(isTokenEligible(4, 4), true);
  // A perfect score on 1 or 2 questions is mostly a guess.
  assert.equal(isTokenEligible(2, 2), false);
  assert.equal(isTokenEligible(1, 1), false);
  // Not perfect, no tokens however many were asked.
  assert.equal(isTokenEligible(2, 3), false);
  assert.equal(isTokenEligible(0, 0), false);
});

test('a custom question is only valid with text, four options, about yourself', function () {
  const options = ['One', 'Two', 'Three', 'Four'];
  assert.equal(isValidQuestion('What is my favourite?', options, 'Alex', 'Alex'), true);
  assert.equal(isValidQuestion('What is my favourite?', options, 'Alex', 'Chloe'), false);
  assert.equal(isValidQuestion('   ', options, 'Alex', 'Alex'), false);
  assert.equal(isValidQuestion('What?', ['One', 'Two', 'Three'], 'Alex', 'Alex'), false);
  assert.equal(isValidQuestion('What?', ['One', 'Two', '', 'Four'], 'Alex', 'Alex'), false);
  assert.equal(isValidQuestion('What?', options, 'Unknown', 'Unknown'), false);
  // Two identical options would make the right answer ambiguous.
  assert.equal(isValidQuestion('What?', ['One', 'Two', 'One', 'Four'], 'Alex', 'Alex'), false);
  assert.equal(isValidQuestion('What?', ['One ', 'Two', 'One', 'Four'], 'Alex', 'Alex'), false);
});

test('normalizePerson only knows Alex and Chloe', function () {
  assert.equal(normalizePerson('Alex'), 'Alex');
  assert.equal(normalizePerson('Chloe'), 'Chloe');
  assert.equal(normalizePerson('alex'), 'Unknown');
  assert.equal(normalizePerson(null), 'Unknown');
});
