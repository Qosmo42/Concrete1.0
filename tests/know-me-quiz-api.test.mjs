import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, onRequestPost } from '../functions/api/know-me-quiz.js';

// The know-me-quiz API talks to GitHub; here fetch is stubbed so
// the handler can be exercised end to end.
function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeFetch(initialStore) {
  let saved = null;
  let putCalls = 0;
  let current = initialStore;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls += 1;
    saved = JSON.parse(options.body);
    current = JSON.parse(Buffer.from(saved.content, 'base64').toString('utf8'));
    return new Response(JSON.stringify({ content: { sha: 'newsha' } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  return {
    fetchStub,
    putCount: function () { return putCalls; },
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

function getRequest(user) {
  const url = 'https://example.com/api/know-me-quiz' + (user ? '?user=' + encodeURIComponent(user) : '');
  return new Request(url, { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/know-me-quiz', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

function starterStore() {
  return {
    questions: [
      { id: 'q1', text: "What is Alex's favourite colour?", options: ['Red', 'Blue', 'Green', 'Purple'], about: 'Alex' },
      { id: 'q2', text: "What is Chloe's dream pet?", options: ['Dog', 'Cat', 'Rabbit', 'Axolotl'], about: 'Chloe' }
    ],
    answers: { Alex: { q1: 1 }, Chloe: {} },
    attempts: []
  };
}

test('GET returns the stored questions, the caller\'s own answers only, and who answered what', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest('Alex') });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.questions.length, 2);
    // Alex sees his own answer, not Chloe's key — and the
    // answered lists say who has answered which question.
    assert.deepEqual(json.answers, { Alex: { q1: 1 }, Chloe: {} });
    assert.deepEqual(json.answered, { Alex: ['q1'], Chloe: [] });
    assert.deepEqual(json.attempts, []);
  } finally {
    ctx.restore();
  }
});

test('GET without a caller returns no answer values, only the answered lists', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.answers, { Alex: {}, Chloe: {} });
    assert.deepEqual(json.answered, { Alex: ['q1'], Chloe: [] });
    assert.equal(json.questions.length, 2);
  } finally {
    ctx.restore();
  }
});

test('GET seeds the starter questions when the store file does not exist yet', async function () {
  const fetchStub = async function (url, options) {
    return new Response(JSON.stringify({ message: 'Not Found' }), {
      status: 404, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest('Alex') });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.questions.length, 8);
    assert.equal(json.questions.filter(q => q.about === 'Alex').length, 4);
    assert.equal(json.questions.filter(q => q.about === 'Chloe').length, 4);
    assert.deepEqual(json.answers, { Alex: {}, Chloe: {} });
    assert.deepEqual(json.answered, { Alex: [], Chloe: [] });
    assert.equal(json.sha, null);
  } finally {
    ctx.restore();
  }
});

test('POST responses only carry the caller\'s own answers', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', about: 'Chloe', by: 'Chloe', id: 'q2', optionIndex: 2 })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    // The saved store holds both answers, but the response to
    // Chloe carries only hers — Alex's key is not in it.
    assert.deepEqual(json.answers, { Alex: {}, Chloe: { q2: 2 } });
    assert.deepEqual(json.answered, { Alex: ['q1'], Chloe: ['q2'] });
    assert.equal(mock.savedStore().answers.Alex.q1, 1);
  } finally {
    ctx.restore();
  }
});

test('the about-person sets their own answer, and nobody else can', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', about: 'Chloe', by: 'Chloe', id: 'q2', optionIndex: 2 })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(mock.savedStore().answers.Chloe.q2, 2);
    assert.equal(json.ok, true);

    const sneaky = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', about: 'Chloe', by: 'Alex', id: 'q2', optionIndex: 0 })
    });
    assert.equal(sneaky.status, 400);
    // The sneaky save did not overwrite the real answer.
    assert.equal(mock.savedStore().answers.Chloe.q2, 2);
  } finally {
    ctx.restore();
  }
});

test('setting an answer rejects a bad option index and an unknown question', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const badIndex = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', about: 'Alex', by: 'Alex', id: 'q1', optionIndex: 4 })
    });
    assert.equal(badIndex.status, 400);
    const missing = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'answer', about: 'Alex', by: 'Alex', id: 'nope', optionIndex: 0 })
    });
    assert.equal(missing.status, 404);
  } finally {
    ctx.restore();
  }
});

test('adding a question about yourself works, with your answer set; about the other person fails', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'add-question', about: 'Alex', by: 'Alex',
        text: 'What is my dream superpower?', options: ['Fly', 'Invisibility', 'Time travel', 'Talk to animals'],
        optionIndex: 2
      })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    const saved = mock.savedStore();
    assert.equal(saved.questions.length, 3);
    const added = saved.questions[2];
    assert.equal(added.text, 'What is my dream superpower?');
    assert.equal(saved.answers.Alex[added.id], 2);
    assert.equal(json.id, added.id);

    const wrongPerson = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'add-question', about: 'Chloe', by: 'Alex',
        text: 'Sneaky?', options: ['A', 'B', 'C', 'D']
      })
    });
    assert.equal(wrongPerson.status, 400);
    const tooFew = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'add-question', about: 'Alex', by: 'Alex',
        text: 'Too few?', options: ['A', 'B', 'C']
      })
    });
    assert.equal(tooFew.status, 400);
  } finally {
    ctx.restore();
  }
});

test('adding a question rejects a missing answer, duplicate options, non-string options and the cap', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const noAnswer = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'add-question', about: 'Alex', by: 'Alex',
        text: 'No answer?', options: ['A', 'B', 'C', 'D']
      })
    });
    assert.equal(noAnswer.status, 400);
    const badIndex = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'add-question', about: 'Alex', by: 'Alex',
        text: 'Bad answer?', options: ['A', 'B', 'C', 'D'], optionIndex: 9
      })
    });
    assert.equal(badIndex.status, 400);
    const dupes = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'add-question', about: 'Alex', by: 'Alex',
        text: 'Dupes?', options: ['A', 'B', 'A', 'D'], optionIndex: 0
      })
    });
    assert.equal(dupes.status, 400);
    const notStrings = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'add-question', about: 'Alex', by: 'Alex',
        text: 'Objects?', options: ['A', { toString: () => 'B' }, 'C', 'D'], optionIndex: 0
      })
    });
    assert.equal(notStrings.status, 400);
    // Nothing above was saved — no PUT landed at all.
    assert.equal(mock.putCount(), 0);
  } finally {
    ctx.restore();
  }
});

test('adding a question stops at 20 questions per person', async function () {
  const many = Array.from({ length: 20 }, (_, i) => ({
    id: 'q-cap-' + i, text: 'Question ' + i + '?', options: ['A', 'B', 'C', 'D'], about: 'Alex'
  }));
  const mock = makeFetch({ questions: many, answers: { Alex: {}, Chloe: {} }, attempts: [] });
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'add-question', about: 'Alex', by: 'Alex',
        text: 'One too many?', options: ['A', 'B', 'C', 'D'], optionIndex: 0
      })
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /20/);
  } finally {
    ctx.restore();
  }
});

test('an attempt is scored server-side against the stored answers, and only answered questions count', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    // Alex's colour answer is stored (Blue, index 1). Chloe's
    // pet question has no answer yet, so it cannot be asked or scored.
    const res = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'attempt', user: 'Chloe', about: 'Alex',
        picks: { q1: 1, q2: 0 }
      })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual({ score: json.score, total: json.total }, { score: 1, total: 1 });
    const saved = mock.savedStore();
    assert.equal(saved.attempts.length, 1);
    assert.deepEqual(saved.attempts[0], { user: 'Chloe', about: 'Alex', score: 1, total: 1, at: saved.attempts[0].at });

    // A made-up score in the body is ignored — the server works it out.
    const res2 = await onRequestPost({
      env: ctx.env,
      request: postRequest({
        action: 'attempt', user: 'Chloe', about: 'Alex',
        picks: { q1: 0 }, score: 99, total: 99
      })
    });
    const json2 = await res2.json();
    assert.deepEqual({ score: json2.score, total: json2.total }, { score: 0, total: 1 });
  } finally {
    ctx.restore();
  }
});

test('only a better attempt is stored, so the store never grows past one attempt per pair', async function () {
  const store = {
    questions: [
      { id: 'q1', text: "What is Alex's favourite colour?", options: ['Red', 'Blue', 'Green', 'Purple'], about: 'Alex' },
      { id: 'q3', text: "What is Alex's favourite food?", options: ['Pizza', 'Pasta', 'Sushi', 'Burgers'], about: 'Alex' }
    ],
    answers: { Alex: { q1: 1, q3: 0 }, Chloe: {} },
    attempts: []
  };
  const mock = makeFetch(store);
  const ctx = context(mock.fetchStub);
  try {
    // 1/2 is stored.
    const first = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'attempt', user: 'Chloe', about: 'Alex', picks: { q1: 1, q3: 2 } })
    });
    assert.equal(first.status, 200);
    assert.equal(mock.savedStore().attempts.length, 1);
    assert.equal(mock.savedStore().attempts[0].score, 1);
    // 2/2 replaces it — still one attempt in the store.
    const better = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'attempt', user: 'Chloe', about: 'Alex', picks: { q1: 1, q3: 0 } })
    });
    const betterJson = await better.json();
    assert.equal(better.status, 200);
    assert.deepEqual({ score: betterJson.score, total: betterJson.total }, { score: 2, total: 2 });
    assert.equal(mock.savedStore().attempts.length, 1);
    assert.equal(mock.savedStore().attempts[0].score, 2);
    // 1/2 again does not beat the stored best — the score is still
    // reported, but nothing is saved and no new commit lands.
    const worse = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'attempt', user: 'Chloe', about: 'Alex', picks: { q1: 1, q3: 2 } })
    });
    const worseJson = await worse.json();
    assert.equal(worse.status, 200);
    assert.deepEqual({ score: worseJson.score, total: worseJson.total }, { score: 1, total: 2 });
    assert.equal(mock.savedStore().attempts.length, 1);
    assert.equal(mock.savedStore().attempts[0].score, 2);
  } finally {
    ctx.restore();
  }
});

test('an attempt fails when the about-person has not answered anything, and you cannot quiz yourself', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const none = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'attempt', user: 'Alex', about: 'Chloe', picks: { q2: 1 } })
    });
    assert.equal(none.status, 400);
    const self = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'attempt', user: 'Alex', about: 'Alex', picks: { q1: 1 } })
    });
    assert.equal(self.status, 400);
    const unknown = await onRequestPost({
      env: ctx.env,
      request: postRequest({ action: 'mystery', user: 'Alex' })
    });
    assert.equal(unknown.status, 400);
  } finally {
    ctx.restore();
  }
});

test('a damaged store fails loudly instead of being wiped by the next save', async function () {
  const mock = makeFetch({ nope: true });
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 500);
    // The client sees a generic message; the real error is logged
    // server-side instead of leaking GitHub details.
    assert.equal(json.error, 'The quiz could not load right now');
  } finally {
    ctx.restore();
  }
});

test('a question that fails validation fails the read instead of being dropped and erased', async function () {
  const bad = starterStore();
  bad.questions.push({ id: 'q-bad', text: 'Too few?', options: ['A', 'B'], about: 'Alex' });
  const mock = makeFetch(bad);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest('Alex') });
    assert.equal(res.status, 500);
    assert.equal((await res.json()).error, 'The quiz could not load right now');
  } finally {
    ctx.restore();
  }
});

test('two questions with the same id fail the read', async function () {
  const dup = starterStore();
  dup.questions.push({ id: 'q1', text: 'Copy?', options: ['A', 'B', 'C', 'D'], about: 'Alex' });
  const mock = makeFetch(dup);
  const ctx = context(mock.fetchStub);
  try {
    const res = await onRequestGet({ env: ctx.env, request: getRequest('Alex') });
    assert.equal(res.status, 500);
  } finally {
    ctx.restore();
  }
});

test('missing GitHub configuration gives a generic error, not the config detail', async function () {
  const mock = makeFetch(starterStore());
  const ctx = context(mock.fetchStub);
  try {
    const noConfig = { GITHUB_REPO: '', GITHUB_TOKEN: '', GITHUB_BRANCH: 'main' };
    const getRes = await onRequestGet({ env: noConfig, request: getRequest('Alex') });
    assert.equal(getRes.status, 500);
    assert.equal((await getRes.json()).error, 'The quiz could not load right now');
    const postRes = await onRequestPost({
      env: noConfig,
      request: postRequest({ action: 'answer', about: 'Alex', by: 'Alex', id: 'q1', optionIndex: 0 })
    });
    assert.equal(postRes.status, 500);
    assert.equal((await postRes.json()).error, 'Could not save — please try again');
  } finally {
    ctx.restore();
  }
});

test('a stale write retries after re-reading, so the other person\'s save survives', async function () {
  let current = starterStore();
  let putCalls = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls += 1;
    if (putCalls === 1) {
      // Someone else saved between our read and our write: the PUT
      // is rejected as stale, and the other save lands meanwhile.
      current = {
        ...current,
        answers: { Alex: { q1: 1 }, Chloe: { q2: 3 } }
      };
      return new Response(JSON.stringify({ message: 'sha mismatch' }), {
        status: 409, headers: { 'content-type': 'application/json' }
      });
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
      request: postRequest({ action: 'answer', about: 'Alex', by: 'Alex', id: 'q1', optionIndex: 0 })
    });
    assert.equal(res.status, 200);
    assert.equal(putCalls, 2);
    // Both saves survived the clash.
    assert.equal(current.answers.Alex.q1, 0);
    assert.equal(current.answers.Chloe.q2, 3);
  } finally {
    ctx.restore();
  }
});
