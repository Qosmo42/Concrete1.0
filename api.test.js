// Run against a dedicated local fixture. Each test clears its in-memory data.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:' + Number(process.env.PORT || 4173);
const valid = { recipient: 'Amina', amount: 5000, reference: 'TX-001' };

async function post(path, body) {
  const response = await fetch(base + '/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(5000)
  });
  assert.match(response.headers.get('content-type') || '', /^application\/json\b/);
  return { status: response.status, data: await response.json() };
}

const transfer = payload => post('transfers', JSON.stringify(payload));
beforeEach(async () => {
  assert.equal((await post('reset', '{}')).status, 200);
});

for (const amount of [1, 5000, 50000]) {
  test('accepts ' + amount + ' XAF and returns the submitted values', async () => {
    const input = { ...valid, amount };
    assert.deepEqual(await transfer(input), {
      status: 201, data: { status: 'accepted', ...input }
    });
  });
}

const rejected = [
  ['zero amount', { amount: 0 }],
  ['negative amount', { amount: -1 }],
  ['amount above the ceiling', { amount: 50001 }],
  ['fractional amount', { amount: 1.5 }],
  ['numeric string', { amount: '5000' }],
  ['missing amount', { amount: undefined }],
  ['unknown recipient', { recipient: 'Alex' }],
  ['missing recipient', { recipient: undefined }],
  ['missing reference', { reference: undefined }],
  ['blank reference', { reference: '   ' }],
  ['non-string reference', { reference: 123 }]
];

for (const [label, patch] of rejected) {
  test('rejects ' + label + ' and allows a corrected request', async () => {
    const result = await transfer({ ...valid, ...patch });
    assert.equal(result.status, 400);
    assert.ok(typeof result.data.error === 'string' && result.data.error.trim());
    assert.equal((await transfer(valid)).status, 201);
  });
}

test('rejects malformed JSON', async () => {
  assert.equal((await post('transfers', '{')).status, 400);
});

test('a reference cannot be reused with another amount', async () => {
  assert.equal((await transfer(valid)).status, 201);
  assert.equal((await transfer({ ...valid, amount: 100 })).status, 409);
  assert.equal((await transfer({ ...valid, reference: 'TX-002' })).status, 201);
});

test('two simultaneous submissions yield one acceptance and one conflict', async () => {
  const pair = await Promise.all([transfer(valid), transfer(valid)]);
  assert.deepEqual(pair.map(result => result.status).sort(), [201, 409]);
});

test('reset clears previously accepted references', async () => {
  assert.equal((await transfer(valid)).status, 201);
  assert.equal((await post('reset', '{}')).status, 200);
  assert.equal((await transfer(valid)).status, 201);
});
