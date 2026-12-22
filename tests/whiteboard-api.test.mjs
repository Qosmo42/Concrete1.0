import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onRequestGet,
  onRequestPost,
  normalizeCoordinate,
  normalizeStrokePoints,
  normalizeColor,
  normalizeSize,
  normalizeStroke,
  capStrokes,
  applyClear,
  MAX_STROKES
} from '../functions/api/whiteboard.js';

// The whiteboard API lives in D1 (with a GitHub fallback for
// previews); here fetch is stubbed so the handler can be exercised
// end to end.
function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function makeFetch(initialStore) {
  let saved = null;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(initialStore)),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    saved = JSON.parse(options.body);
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
  return new Request('https://example.com/api/whiteboard', { method: 'GET' });
}

function postRequest(payload) {
  return new Request('https://example.com/api/whiteboard', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

const strokeA = {
  id: 's1', author: 'Alex', color: '#143f5f', size: 0.009, eraser: false,
  points: [[0.1, 0.1], [0.2, 0.2]], createdAt: '2026-11-29T10:00:00.000Z'
};
const strokeB = {
  id: 's2', author: 'Chloe', color: '#e56b9d', size: 0.009, eraser: false,
  points: [[0.5, 0.5], [0.6, 0.6]], createdAt: '2026-11-29T10:01:00.000Z'
};

test('GET returns strokes and the clear stamp', async () => {
  const { fetchStub } = makeFetch({ strokes: [strokeA, strokeB], clearedAt: null, clearedBy: '' });
  const ctx = context(fetchStub);
  try {
    const res = await onRequestGet({ ...ctx, request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.strokes.map(s => s.id), ['s1', 's2']);
    assert.equal(json.clearedAt, null);
  } finally { ctx.restore(); }
});

test('GET reports missing GitHub configuration', async () => {
  const res = await onRequestGet({ env: {}, request: getRequest() });
  const json = await res.json();
  assert.equal(res.status, 500);
  assert.match(json.error, /Missing GitHub configuration/);
});

test('add stores a normalised stroke', async () => {
  const made = makeFetch({ strokes: [strokeA], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({
      ...ctx,
      request: postRequest({
        action: 'add', user: 'Chloe',
        stroke: { color: '#E56B9D', size: 0.016, points: [[0.5, 0.5], [1.4, -0.2]] }
      })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.stroke.author, 'Chloe');
    assert.equal(json.stroke.color, '#e56b9d');
    // Out-of-range points are clamped into 0–1.
    assert.deepEqual(json.stroke.points, [[0.5, 0.5], [1, 0]]);
    assert.equal(json.strokes.length, 2);
    assert.equal(made.savedStore().strokes.length, 2);
  } finally { ctx.restore(); }
});

test('add rejects a stroke with no points', async () => {
  const made = makeFetch({ strokes: [], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({
      ...ctx,
      request: postRequest({ action: 'add', user: 'Alex', stroke: { color: '#143f5f', points: [] } })
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.match(json.error, /Draw something first/);
  } finally { ctx.restore(); }
});

test('add keeps only the last 500 strokes', async () => {
  const many = Array.from({ length: MAX_STROKES }, (_, i) => ({
    id: 'old-' + i, author: 'Alex', color: '#143f5f', size: 0.009, eraser: false,
    points: [[0.1, 0.1]], createdAt: '2026-11-29T09:00:00.000Z'
  }));
  const made = makeFetch({ strokes: many, clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({
      ...ctx,
      request: postRequest({ action: 'add', user: 'Alex', stroke: { color: '#143f5f', points: [[0.9, 0.9]] } })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.strokes.length, MAX_STROKES);
    assert.equal(json.strokes[0].id, 'old-1');
    assert.equal(json.strokes[json.strokes.length - 1].author, 'Alex');
  } finally { ctx.restore(); }
});

test('undo removes only your own last stroke', async () => {
  const made = makeFetch({ strokes: [strokeA, strokeB], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'undo', user: 'Alex' }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    // Alex's stroke goes; Chloe's stays.
    assert.deepEqual(json.strokes.map(s => s.id), ['s2']);
    assert.deepEqual(made.savedStore().strokes.map(s => s.id), ['s2']);
  } finally { ctx.restore(); }
});

test('undo reports when you have nothing to undo', async () => {
  const made = makeFetch({ strokes: [strokeB], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'undo', user: 'Alex' }) });
    assert.equal(res.status, 404);
    const json = await res.json();
    assert.match(json.error, /Nothing of yours to undo/);
  } finally { ctx.restore(); }
});

test('clear empties the board and stamps who cleared it', async () => {
  const made = makeFetch({ strokes: [strokeA, strokeB], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'clear', user: 'Chloe' }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.deepEqual(json.strokes, []);
    assert.equal(json.clearedBy, 'Chloe');
    assert.equal(typeof json.clearedAt, 'string');
    const saved = made.savedStore();
    assert.deepEqual(saved.strokes, []);
    assert.equal(saved.clearedBy, 'Chloe');
  } finally { ctx.restore(); }
});

test('unknown action is rejected', async () => {
  const made = makeFetch({ strokes: [], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'wipe', user: 'Alex' }) });
    assert.equal(res.status, 400);
  } finally { ctx.restore(); }
});

test('normalizeCoordinate clamps into 0–1 and rounds', () => {
  assert.equal(normalizeCoordinate(0.123456), 0.1235);
  assert.equal(normalizeCoordinate(-0.5), 0);
  assert.equal(normalizeCoordinate(1.6), 1);
  assert.equal(normalizeCoordinate('nope'), 0);
  assert.equal(normalizeCoordinate(0), 0);
  assert.equal(normalizeCoordinate(1), 1);
});

test('normalizeStrokePoints accepts pairs and objects and drops junk', () => {
  assert.deepEqual(
    normalizeStrokePoints([[0.1, 0.2], { x: 0.3, y: 0.4 }, 'junk', [null, 0.5], [2, -1]]),
    [[0.1, 0.2], [0.3, 0.4], [1, 0]]
  );
  assert.deepEqual(normalizeStrokePoints('not-a-list'), []);
  assert.deepEqual(normalizeStrokePoints(null), []);
});

test('normalizeColor only keeps #rrggbb, otherwise navy', () => {
  assert.equal(normalizeColor('#E56B9D'), '#e56b9d');
  assert.equal(normalizeColor('red'), '#143f5f');
  assert.equal(normalizeColor('#12345'), '#143f5f');
  assert.equal(normalizeColor(''), '#143f5f');
});

test('normalizeSize clamps to a sane fraction of the board', () => {
  assert.equal(normalizeSize(0.009), 0.009);
  assert.equal(normalizeSize(5), 0.03);
  assert.equal(normalizeSize(0), 0.002);
  assert.equal(normalizeSize('big'), 0.009);
});

test('normalizeStroke returns null without drawable points', () => {
  assert.equal(normalizeStroke({ color: '#143f5f', points: [] }, 'Alex'), null);
  assert.equal(normalizeStroke(null, 'Alex'), null);
  const stroke = normalizeStroke({ color: 'bogus', size: 99, eraser: true, points: [[0.5, 0.5]] }, 'Nobody');
  assert.equal(stroke.author, 'Unknown');
  assert.equal(stroke.color, '#143f5f');
  assert.equal(stroke.size, 0.03);
  assert.equal(stroke.eraser, true);
});

test('capStrokes keeps the newest strokes', () => {
  const list = [1, 2, 3, 4, 5].map(n => ({ id: 's' + n }));
  assert.deepEqual(capStrokes(list, 3).map(s => s.id), ['s3', 's4', 's5']);
  assert.deepEqual(capStrokes(list, 10).map(s => s.id), ['s1', 's2', 's3', 's4', 's5']);
  assert.deepEqual(capStrokes(null, 3), []);
});

test('applyClear returns an empty board stamped with the clearer', () => {
  const cleared = applyClear('Alex');
  assert.deepEqual(cleared.strokes, []);
  assert.equal(cleared.clearedBy, 'Alex');
  assert.equal(typeof cleared.clearedAt, 'string');
  assert.equal(applyClear('Nobody').clearedBy, 'Unknown');
});

// A stub that behaves like GitHub when two people save at once: the
// first PUT finds the file changed underneath it (the other person's
// stroke landed in between) and gets a 409; the retry reads the fresh
// file and succeeds instead of dropping the stroke.
function makeRacingFetch(initialStore) {
  let current = JSON.parse(JSON.stringify(initialStore));
  let sha = 'sha-1';
  let putCalls = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify(current)),
        sha
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls++;
    const body = JSON.parse(options.body);
    if (putCalls === 1) {
      // The other person's save lands between our read and our write.
      current = {
        strokes: [...current.strokes, { ...strokeB, id: 's-partner' }],
        clearedAt: current.clearedAt,
        clearedBy: current.clearedBy
      };
      sha = 'sha-2';
      return new Response(JSON.stringify({ message: 'sha does not match' }), {
        status: 409, headers: { 'content-type': 'application/json' }
      });
    }
    if (body.sha !== sha) {
      return new Response(JSON.stringify({ message: 'sha does not match' }), {
        status: 409, headers: { 'content-type': 'application/json' }
      });
    }
    current = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'));
    sha = 'sha-' + (putCalls + 1);
    return new Response(JSON.stringify({ content: { sha } }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  return {
    fetchStub,
    savedStore: function () { return current; },
    putCalls: function () { return putCalls; }
  };
}

test('add survives a clash with the other person’s save', async () => {
  const made = makeRacingFetch({ strokes: [strokeA], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({
      ...ctx,
      request: postRequest({
        action: 'add', user: 'Alex',
        stroke: { color: '#143f5f', points: [[0.3, 0.3], [0.4, 0.4]] }
      })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    // The partner's stroke and ours are both there — nothing lost.
    assert.deepEqual(json.strokes.map(s => s.id), ['s1', 's-partner', json.stroke.id]);
    assert.equal(made.putCalls(), 2);
    assert.equal(made.savedStore().strokes.length, 3);
  } finally { ctx.restore(); }
});

test('undo survives a clash with the other person’s save', async () => {
  const made = makeRacingFetch({ strokes: [strokeA, strokeB], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({ ...ctx, request: postRequest({ action: 'undo', user: 'Alex' }) });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    // Alex's own stroke goes; both of Chloe's stay.
    assert.deepEqual(json.strokes.map(s => s.id), ['s2', 's-partner']);
    assert.equal(made.putCalls(), 2);
  } finally { ctx.restore(); }
});

test('gives up after repeated clashes instead of retrying forever', async () => {
  let putCalls = 0;
  const fetchStub = async function (url, options) {
    const method = (options && options.method) || 'GET';
    if (method === 'GET') {
      return new Response(JSON.stringify({
        content: b64(JSON.stringify({ strokes: [], clearedAt: null, clearedBy: '' })),
        sha: 'abc123'
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    putCalls++;
    return new Response(JSON.stringify({ message: 'sha does not match' }), {
      status: 409, headers: { 'content-type': 'application/json' }
    });
  };
  const ctx = context(fetchStub);
  try {
    const res = await onRequestPost({
      ...ctx,
      request: postRequest({
        action: 'add', user: 'Alex',
        stroke: { color: '#143f5f', points: [[0.3, 0.3]] }
      })
    });
    assert.equal(res.status, 500);
    const json = await res.json();
    assert.match(json.error, /kept changing/);
    assert.equal(putCalls, 5);
  } finally { ctx.restore(); }
});

// A tiny in-memory D1 stand-in: one table, one row, version-checked
// updates, and a hook that lets the other person's save land in
// between our read and our write.
class FakeD1 {
  constructor() {
    this.tableExists = false;
    this.row = null;
    this.partnerStroke = null;
    this._partnerApplied = false;
  }

  prepare(sql) {
    const self = this;
    const stmt = {
      _args: [],
      bind: function (...args) { stmt._args = args; return stmt; },
      first: async function () {
        if (!self.tableExists) throw new Error('no such table: whiteboard');
        return self.row;
      },
      run: async function () {
        if (/CREATE TABLE/i.test(sql)) {
          self.tableExists = true;
          return { meta: { changes: 0 } };
        }
        if (!self.tableExists) throw new Error('no such table: whiteboard');
        if (/INSERT/i.test(sql)) {
          if (self.row) throw new Error('UNIQUE constraint failed: whiteboard.id');
          const [strokes, clearedAt, clearedBy, version] = stmt._args;
          self.row = { strokes, cleared_at: clearedAt, cleared_by: clearedBy, version };
          return { meta: { changes: 1 } };
        }
        if (/UPDATE/i.test(sql)) {
          if (self.partnerStroke && !self._partnerApplied) {
            self._partnerApplied = true;
            const strokes = JSON.parse(self.row.strokes);
            strokes.push(self.partnerStroke);
            self.row = { ...self.row, strokes: JSON.stringify(strokes), version: self.row.version + 1 };
          }
          const [strokes, clearedAt, clearedBy, version] = stmt._args;
          if (!self.row || self.row.version !== version) return { meta: { changes: 0 } };
          self.row = { strokes, cleared_at: clearedAt, cleared_by: clearedBy, version: version + 1 };
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }
    };
    return stmt;
  }
}

function d1Env(ctx, fake) {
  return { ...ctx.env, WHITEBOARD_DB: fake };
}

function seedD1(fake, strokes, version) {
  fake.tableExists = true;
  fake.row = {
    strokes: JSON.stringify(strokes),
    cleared_at: null,
    cleared_by: '',
    version: version || 0
  };
}

test('D1: GET reads the board from D1, not GitHub', async () => {
  const fake = new FakeD1();
  seedD1(fake, [strokeA, strokeB], 3);
  const made = makeFetch({ strokes: [], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestGet({ env: d1Env(ctx, fake), request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.strokes.map(s => s.id), ['s1', 's2']);
    assert.equal(json.version, 3);
  } finally { ctx.restore(); }
});

test('D1: add stores a stroke and bumps the version', async () => {
  const fake = new FakeD1();
  seedD1(fake, [strokeA], 3);
  const made = makeFetch({ strokes: [], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({
      env: d1Env(ctx, fake),
      request: postRequest({
        action: 'add', user: 'Chloe',
        stroke: { color: '#E56B9D', points: [[0.5, 0.5], [0.6, 0.6]] }
      })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.strokes.length, 2);
    assert.equal(json.version, 4);
    assert.equal(fake.row.version, 4);
  } finally { ctx.restore(); }
});

test('D1: add survives a clash with the other person’s save', async () => {
  const fake = new FakeD1();
  seedD1(fake, [strokeA], 0);
  fake.partnerStroke = { ...strokeB, id: 's-partner' };
  const made = makeFetch({ strokes: [], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({
      env: d1Env(ctx, fake),
      request: postRequest({
        action: 'add', user: 'Alex',
        stroke: { color: '#143f5f', points: [[0.3, 0.3], [0.4, 0.4]] }
      })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    // The partner's stroke and ours are both there — nothing lost.
    assert.deepEqual(json.strokes.map(s => s.id), ['s1', 's-partner', json.stroke.id]);
    assert.equal(fake.row.version, 2);
  } finally { ctx.restore(); }
});

test('D1: undo survives a clash with the other person’s save', async () => {
  const fake = new FakeD1();
  seedD1(fake, [strokeA, strokeB], 0);
  fake.partnerStroke = { ...strokeB, id: 's-partner' };
  const made = makeFetch({ strokes: [], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestPost({
      env: d1Env(ctx, fake),
      request: postRequest({ action: 'undo', user: 'Alex' })
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    // Alex's own stroke goes; both of Chloe's stay.
    assert.deepEqual(json.strokes.map(s => s.id), ['s2', 's-partner']);
  } finally { ctx.restore(); }
});

test('D1: first use seeds the board from the GitHub file', async () => {
  const fake = new FakeD1();
  const made = makeFetch({ strokes: [strokeA, strokeB], clearedAt: null, clearedBy: '' });
  const ctx = context(made.fetchStub);
  try {
    const res = await onRequestGet({ env: d1Env(ctx, fake), request: getRequest() });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(json.strokes.map(s => s.id), ['s1', 's2']);
    assert.equal(fake.tableExists, true);
    assert.equal(JSON.parse(fake.row.strokes).length, 2);
  } finally { ctx.restore(); }
});
