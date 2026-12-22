import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUESTIONS,
  EPOCH_DATE,
  perthDateKey,
  isDateKey,
  daysSinceEpoch,
  questionForDateKey,
  normalizePerson,
  cleanAnswer,
  findDay,
  answerFor,
  upsertAnswer,
  removeAnswer,
  pastDays
} from '../assets/js/daily-question.js';

test('the question list is 36 unique, non-empty questions', function () {
  assert.equal(QUESTIONS.length, 36);
  assert.equal(new Set(QUESTIONS).size, QUESTIONS.length, 'duplicate question in the list');
  for (const q of QUESTIONS) {
    assert.equal(typeof q, 'string');
    assert.ok(q.trim().length > 10, `question too short: ${q}`);
    assert.ok(q.endsWith('?'), `question does not end with ?: ${q}`);
  }
});

test('perthDateKey uses Perth time, not UTC', function () {
  // 16:00 UTC on 15 Dec is midnight in Perth — the next day there.
  assert.equal(perthDateKey(new Date('2026-12-15T16:00:00Z')), '2026-12-16');
  assert.equal(perthDateKey(new Date('2026-12-15T15:59:59Z')), '2026-12-15');
  assert.equal(perthDateKey(new Date('2026-12-15T00:00:00+08:00')), '2026-12-15');
  assert.equal(perthDateKey('not a date'), '');
});

test('isDateKey only accepts YYYY-MM-DD', function () {
  assert.equal(isDateKey('2026-12-16'), true);
  assert.equal(isDateKey('2026-12-6'), false);
  assert.equal(isDateKey('16/12/2026'), false);
  assert.equal(isDateKey(''), false);
  assert.equal(isDateKey(null), false);
});

test('daysSinceEpoch counts from the epoch date', function () {
  assert.equal(EPOCH_DATE, '2026-12-16');
  assert.equal(daysSinceEpoch('2026-12-16'), 0);
  assert.equal(daysSinceEpoch('2026-12-17'), 1);
  assert.equal(daysSinceEpoch('2026-12-15'), -1);
  assert.equal(daysSinceEpoch('2027-01-15'), 30);
});

test('questionForDateKey is deterministic and rotates daily', function () {
  assert.equal(questionForDateKey('2026-12-16'), QUESTIONS[0]);
  assert.equal(questionForDateKey('2026-12-17'), QUESTIONS[1]);
  assert.equal(questionForDateKey('2026-12-16'), questionForDateKey('2026-12-16'));
  // After the whole list it wraps back to the start.
  assert.equal(questionForDateKey('2027-01-21'), QUESTIONS[0]);
  // The day before the epoch gets the last question, not a crash.
  assert.equal(questionForDateKey('2026-12-15'), QUESTIONS[QUESTIONS.length - 1]);
  // Every day in a year gets a question from the list.
  const seen = new Set();
  for (let i = 0; i < 365; i++) {
    const d = new Date(Date.UTC(2026, 11, 16) + i * 86400000);
    seen.add(questionForDateKey(d.toISOString().slice(0, 10)));
  }
  assert.equal(seen.size, QUESTIONS.length, 'rotation never reaches some questions');
});

test('normalizePerson knows Alex, Chloe and the dev test login', function () {
  assert.equal(normalizePerson('Alex'), 'Alex');
  assert.equal(normalizePerson('Chloe'), 'Chloe');
  assert.equal(normalizePerson('dev'), 'dev');
  assert.equal(normalizePerson('alex'), 'Unknown');
  assert.equal(normalizePerson(''), 'Unknown');
});

test('cleanAnswer trims and caps at 500 characters', function () {
  assert.equal(cleanAnswer('  hello  '), 'hello');
  assert.equal(cleanAnswer('x'.repeat(600)).length, 500);
  assert.equal(cleanAnswer(null), '');
  // An emoji at the limit is dropped whole, never cut in half.
  const atLimit = cleanAnswer('x'.repeat(499) + '😀');
  assert.equal([...atLimit].length, 500);
  assert.ok(atLimit.endsWith('😀'), 'emoji split in half at the limit');
  assert.equal([...cleanAnswer('😀'.repeat(600))].length, 500);
});

test('upsertAnswer creates the day and both answers, and replaces your own', function () {
  const q = QUESTIONS[0];
  const days = upsertAnswer([], '2026-12-16', q, 'Alex', '  My answer  ');
  assert.equal(days.length, 1);
  assert.equal(days[0].date, '2026-12-16');
  assert.equal(days[0].question, q);
  assert.deepEqual(days[0].answers, [{ by: 'Alex', text: 'My answer', at: days[0].answers[0].at }]);

  const both = upsertAnswer(days, '2026-12-16', q, 'Chloe', 'Her answer');
  assert.equal(both.length, 1);
  assert.equal(both[0].answers.length, 2);
  assert.equal(answerFor(both, '2026-12-16', 'Chloe').text, 'Her answer');

  const edited = upsertAnswer(both, '2026-12-16', q, 'Alex', 'My new answer');
  assert.equal(edited[0].answers.length, 2, 'editing added a second answer instead of replacing');
  assert.equal(answerFor(edited, '2026-12-16', 'Alex').text, 'My new answer');
  assert.equal(answerFor(edited, '2026-12-16', 'Chloe').text, 'Her answer');

  // The day's question is fixed once created.
  const other = upsertAnswer(edited, '2026-12-16', 'A different question?', 'Alex', 'Again');
  assert.equal(other[0].question, q);
});

test('upsertAnswer does not mutate its input and rejects bad input', function () {
  const days = [{ date: '2026-12-16', question: QUESTIONS[0], answers: [{ by: 'Alex', text: 'Keep me', at: '2026-12-16T00:00:00.000Z' }] }];
  const snapshot = JSON.stringify(days);
  assert.deepEqual(upsertAnswer(days, '2026-12-16', QUESTIONS[0], 'Nobody', 'Nope'), days);
  assert.deepEqual(upsertAnswer(days, '2026-12-16', QUESTIONS[0], 'Alex', '   '), days);
  assert.deepEqual(upsertAnswer(days, '16/12/2026', QUESTIONS[0], 'Alex', 'Nope'), days);
  assert.equal(JSON.stringify(days), snapshot, 'upsertAnswer mutated its input');
  // Editing your own answer must not rewrite the input either.
  const edited = upsertAnswer(days, '2026-12-16', QUESTIONS[0], 'Alex', 'Changed');
  assert.equal(answerFor(edited, '2026-12-16', 'Alex').text, 'Changed');
  assert.equal(JSON.stringify(days), snapshot, 'upsertAnswer mutated its input while editing');
});

test('removeAnswer removes only that person and keeps the day', function () {
  const days = upsertAnswer(
    upsertAnswer([], '2026-12-16', QUESTIONS[0], 'Alex', 'Mine'),
    '2026-12-16', QUESTIONS[0], 'Chloe', 'Hers'
  );
  const removed = removeAnswer(days, '2026-12-16', 'Alex');
  assert.equal(removed.length, 1, 'the day entry was dropped');
  assert.equal(removed[0].answers.length, 1);
  assert.equal(removed[0].answers[0].by, 'Chloe');
  assert.equal(answerFor(days, '2026-12-16', 'Alex').text, 'Mine', 'removeAnswer mutated its input');

  const missing = removeAnswer(days, '2026-12-17', 'Alex');
  assert.deepEqual(missing, days);
});

test('pastDays lists answered past days newest first, never today', function () {
  const days = [
    { date: '2026-12-16', question: QUESTIONS[0], answers: [{ by: 'Alex', text: 'a', at: 'x' }] },
    { date: '2026-12-17', question: QUESTIONS[1], answers: [{ by: 'Chloe', text: 'b', at: 'x' }] },
    { date: '2026-12-18', question: QUESTIONS[2], answers: [] },
    { date: '2026-12-19', question: QUESTIONS[3], answers: [{ by: 'Alex', text: 'c', at: 'x' }] },
    { date: '2026-12-20', question: QUESTIONS[4], answers: [{ by: 'Alex', text: 'd', at: 'x' }] }
  ];
  assert.deepEqual(pastDays(days, '2026-12-19').map(d => d.date), ['2026-12-17', '2026-12-16']);
  assert.deepEqual(pastDays([], '2026-12-19'), []);
  assert.deepEqual(pastDays(null, '2026-12-19'), []);
});

test('findDay and answerFor return null when nothing matches', function () {
  assert.equal(findDay([], '2026-12-16'), null);
  assert.equal(answerFor([], '2026-12-16', 'Alex'), null);
  const days = [{ date: '2026-12-16', question: QUESTIONS[0], answers: [{ by: 'Alex', text: 'a', at: 'x' }] }];
  assert.equal(answerFor(days, '2026-12-16', 'Chloe'), null);
  assert.equal(answerFor(days, '2026-12-17', 'Alex'), null);
});
