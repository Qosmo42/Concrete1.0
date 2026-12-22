import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/daily-questions.js';
import { QUESTIONS, questionForDateKey, perthDateKey } from '../assets/js/daily-question.js';

// Dates move with the day the suite runs, so the today-only rule
// does not make the tests pass only on the day they were written.
const TODAY = perthDateKey(new Date());
const TOMORROW = perthDateKey(new Date(Date.now() + 86400000));
const YESTERDAY = perthDateKey(new Date(Date.now() - 86400000));

// The daily-questions API talks to GitHub; here fetch is stubbed so
// the handler can be exercised end to end.
function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeFetch(initialStore) {
  let saved = null;
  let current = initialStore;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    saved = JSON.parse(options.body);
    current = JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  return {
    fetchStub,
    savedStore: function () {
      return JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    }
  };
}

function context(stub) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = stub;
  return {
    env: { GITHUB_REPO: 'DinoLL288/Couples-Relationships', GITHUB_TOKEN: 'test-token', GITHUB_BRANCH: 'main' },
    restore: function () { globalThis.fetch = realFetch; }
  };
}

function getRequest() {
  return new Request('https://example.com/api/daily-questions', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/daily-questions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

test('GET returns the stored days with both answers', async function () {
  const store = {
    items: [
      {
        date: TODAY,
        question: QUESTIONS[0],
        answers: [
          { by: 'Alex', text: 'My answer', at: '2026-12-16T00:00:00.000Z' },
          { by: 'Chloe', text: 'Her answer', at: '2026-12-16T01:00:00.000Z' }
        ]
      }
    ]
  };
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.items.length, 1);
    assert.equal(json.items[0].question, QUESTIONS[0]);
    assert.equal(json.items[0].answers.length, 2);
  } finally {
    ctx.restore();
  }
});

test('answer creates the day with the question, then adds the second answer to it', async function () {
  const mock = makeFetch({ items: [] });
  const ctx = context(mock.fetchStub);
  try {
    const first = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', date: TODAY, question: questionForDateKey(TODAY), text: '  My answer  ', answeredBy: 'Alex' })
    });
    assert.equal(first.status, 200);
    let saved = mock.savedStore();
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].date, TODAY);
    assert.equal(saved.items[0].question, questionForDateKey(TODAY));
    assert.equal(saved.items[0].answers.length, 1);
    assert.equal(saved.items[0].answers[0].text, 'My answer');
    assert.equal(saved.items[0].answers[0].by, 'Alex');

    const second = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', date: TODAY, question: 'A different question?', text: 'Her answer', answeredBy: 'Chloe' })
    });
    assert.equal(second.status, 200);
    saved = mock.savedStore();
    assert.equal(saved.items.length, 1, 'a second day was created for the same date');
    assert.equal(saved.items[0].question, questionForDateKey(TODAY), 'the day question changed on the second answer');
    assert.equal(saved.items[0].answers.length, 2);
  } finally {
    ctx.restore();
  }
});

test('answering again replaces your own answer and keeps the other one', async function () {
  const store = {
    items: [{
      date: TODAY,
      question: QUESTIONS[0],
      answers: [
        { by: 'Alex', text: 'Old answer', at: '2026-12-16T00:00:00.000Z' },
        { by: 'Chloe', text: 'Her answer', at: '2026-12-16T01:00:00.000Z' }
      ]
    }]
  };
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', date: TODAY, question: QUESTIONS[0], text: 'New answer', answeredBy: 'Alex' })
    });
    assert.equal(res.status, 200);
    const saved = mock.savedStore();
    assert.equal(saved.items[0].answers.length, 2, 'editing added a second answer instead of replacing');
    assert.equal(saved.items[0].answers.find(a => a.by === 'Alex').text, 'New answer');
    assert.equal(saved.items[0].answers.find(a => a.by === 'Chloe').text, 'Her answer');
  } finally {
    ctx.restore();
  }
});

test('remove deletes only your answer and keeps the day', async function () {
  const store = {
    items: [{
      date: TODAY,
      question: QUESTIONS[0],
      answers: [
        { by: 'Alex', text: 'My answer', at: '2026-12-16T00:00:00.000Z' },
        { by: 'Chloe', text: 'Her answer', at: '2026-12-16T01:00:00.000Z' }
      ]
    }]
  };
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', date: TODAY, answeredBy: 'Alex' })
    });
    assert.equal(res.status, 200);
    const saved = mock.savedStore();
    assert.equal(saved.items.length, 1, 'the day entry was dropped');
    assert.equal(saved.items[0].answers.length, 1);
    assert.equal(saved.items[0].answers[0].by, 'Chloe');
  } finally {
    ctx.restore();
  }
});

test('bad input is rejected: bad date, unknown person, empty answer, missing question, unknown action', async function () {
  const cases = [
    { payload: { action: 'answer', date: '16/12/2026', question: QUESTIONS[0], text: 'Hi', answeredBy: 'Alex' }, status: 400 },
    { payload: { action: 'answer', date: TODAY, question: QUESTIONS[0], text: 'Hi', answeredBy: 'Nobody' }, status: 400 },
    { payload: { action: 'answer', date: TODAY, question: QUESTIONS[0], text: '   ', answeredBy: 'Alex' }, status: 400 },
    { payload: { action: 'answer', date: TODAY, text: 'Hi', answeredBy: 'Alex' }, status: 400 },
    { payload: { action: 'answer', date: TODAY, question: QUESTIONS[0], answeredBy: 'Alex' }, status: 400 },
    { payload: { action: 'dance', date: TODAY, answeredBy: 'Alex' }, status: 400 },
    { payload: { action: 'remove', date: TODAY, answeredBy: 'Alex' }, status: 404 },
    { payload: { action: 'remove', date: 'bad', answeredBy: 'Alex' }, status: 400 }
  ];
  for (const { payload, status } of cases) {
    const mock = makeFetch({ items: [] });
    const ctx = context(mock.fetchStub);
    try {
      const res = await onRequestPost({ env: ctx.env, request: postRequest(payload) });
      assert.equal(res.status, status, JSON.stringify(payload));
    } finally {
      ctx.restore();
    }
  }
});

test('GET normalises stored days: bad entries dropped, duplicate answers deduped', async function () {
  const store = {
    items: [
      { date: TODAY, question: QUESTIONS[0], answers: [
        { by: 'Alex', text: 'First', at: '2026-12-16T00:00:00.000Z' },
        { by: 'Alex', text: 'Second copy', at: '2026-12-16T01:00:00.000Z' },
        { by: 'Nobody', text: 'Not a person', at: '2026-12-16T02:00:00.000Z' },
        { by: 'Chloe', text: '   ', at: '2026-12-16T03:00:00.000Z' }
      ] },
      { date: 'not-a-date', question: QUESTIONS[1], answers: [] },
      { date: TOMORROW, question: '   ', answers: [] },
      null
    ]
  };
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.items.length, 1);
    assert.equal(json.items[0].answers.length, 1);
    assert.equal(json.items[0].answers[0].text, 'First');
  } finally {
    ctx.restore();
  }
});

test('GET returns an empty list when the store file does not exist yet', async function () {
  const fetchStub = async function () {
    return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchStub;
  try {
    const res = await onRequestGet({ env: { GITHUB_REPO: 'DinoLL288/Couples-Relationships', GITHUB_TOKEN: 'test-token' }, request: getRequest() });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.deepEqual(json.items, []);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a write conflict retries and keeps the other person\'s answer', async function () {
  let current = { items: [{ date: TODAY, question: questionForDateKey(TODAY), answers: [] }] };
  let puts = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha: 'sha' + puts
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    puts++;
    if (puts === 1) {
      // Someone else saved in between: her answer lands now, and our
      // first write is rejected as stale.
      current = { items: [{ date: TODAY, question: questionForDateKey(TODAY), answers: [{ by: 'Chloe', text: 'Her answer', at: '2026-12-16T01:00:00.000Z' }] }] };
      return new Response(JSON.stringify({ message: 'Conflict' }), { status: 409 });
    }
    const saved = JSON.parse(options.body);
    current = JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', date: TODAY, question: questionForDateKey(TODAY), text: 'My answer', answeredBy: 'Alex' })
    });
    assert.equal(res.status, 200);
    assert.equal(puts, 2, 'the save was not retried after the conflict');
    const json = await res.json();
    assert.equal(json.items[0].answers.length, 2, 'the retry erased the other answer');
    assert.equal(json.items[0].answers.find(a => a.by === 'Chloe').text, 'Her answer');
    assert.equal(json.items[0].answers.find(a => a.by === 'Alex').text, 'My answer');
  } finally {
    ctx.restore();
  }
});

test('a damaged store file fails instead of wiping the history', async function () {
  for (const damaged of [{}, { items: 'nope' }, { items: null }]) {
    const mock = makeFetch(damaged);
    const ctx = context(mock.fetchStub);
    try {
      const get = await onRequestGet({ env: ctx.env, request: getRequest() });
      assert.equal(get.status, 500, JSON.stringify(damaged));
      const post = await onRequestPost({
        env: ctx.env,
        request: postRequest({ action: 'answer', date: TODAY, question: questionForDateKey(TODAY), text: 'Hi', answeredBy: 'Alex' })
      });
      assert.equal(post.status, 500, JSON.stringify(damaged));
      const json = await post.json();
      assert.match(json.error, /try again/);
    } finally {
      ctx.restore();
    }
  }
});

test('only today can be answered or removed', async function () {
  const mock = makeFetch({ items: [] });
  const ctx = context(mock.fetchStub);
  try {
    const past = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', date: YESTERDAY, question: questionForDateKey(YESTERDAY), text: 'Hi', answeredBy: 'Alex' })
    });
    assert.equal(past.status, 400);
    assert.match((await past.json()).error, /reload the page/);
    const future = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', date: TOMORROW, question: questionForDateKey(TOMORROW), text: 'Hi', answeredBy: 'Alex' })
    });
    assert.equal(future.status, 400);
    const removePast = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'remove', date: YESTERDAY, answeredBy: 'Alex' })
    });
    assert.equal(removePast.status, 400);
    const today = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', date: TODAY, question: questionForDateKey(TODAY), text: 'Hi', answeredBy: 'Alex' })
    });
    assert.equal(today.status, 200);
  } finally {
    ctx.restore();
  }
});

test('an emoji at the 500-character limit is saved whole', async function () {
  const mock = makeFetch({ items: [] });
  const ctx = context(mock.fetchStub);
  try {
    const text = 'x'.repeat(499) + '😀';
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', date: TODAY, question: questionForDateKey(TODAY), text, answeredBy: 'Alex' })
    });
    assert.equal(res.status, 200);
    const saved = mock.savedStore();
    assert.ok(saved.items[0].answers[0].text.endsWith('😀'), 'emoji split in half');
    assert.equal([...saved.items[0].answers[0].text].length, 500);
  } finally {
    ctx.restore();
  }
});
