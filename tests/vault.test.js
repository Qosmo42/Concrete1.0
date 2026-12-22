const test = require('node:test');
const assert = require('node:assert/strict');
const { train, exclusions } = require('../docs/assets/rhythm.js');
const vault = require('../docs/assets/vault.js');

async function setup() {
  const phrase = 'OrbitLane12';
  const account = await vault.create(phrase);
  const sample = { gaps: Array(10).fill(135), holds: Array(11).fill(81) };
  account.templates.primary = train(Array(8).fill(sample), exclusions(phrase));
  const key = await vault.issueKey(account);
  return { account, phrase, key };
}

test('the same phrase uses a different salt in each session', async () => {
  const { phrase, account } = await setup();
  const other = await vault.create(phrase);
  assert.notEqual(other.salt, account.salt);
  assert.notEqual(other.hash, account.hash);
  assert.equal(await vault.phraseHash(phrase, account.salt), account.hash);
});

test('export carries an encrypted verifier and templates only', async () => {
  const { key, phrase, account } = await setup();
  const text = await vault.seal({ ...account, history: [phrase] }, key);
  for (const value of [phrase, key, account.hash, account.salt, 'primary']) {
    assert.ok(!text.includes(value));
  }
  const copy = await vault.open(text, key);
  assert.deepEqual(copy, account);
  const next = await vault.seal(account, key);
  assert.notEqual(JSON.parse(next).iv, JSON.parse(text).iv);
});

test('wrong key cannot read or export the current profile', async () => {
  const { key, account } = await setup();
  const otherKey = await vault.issueKey({});
  const file = await vault.seal(account, key);
  await assert.rejects(vault.open(file, otherKey));
  await assert.rejects(vault.seal(account, otherKey));
  await assert.rejects(vault.checkKey(account, 'wrong'));
});

test('changed file and invalid format are rejected', async () => {
  const { key, account } = await setup();
  const file = JSON.parse(await vault.seal(account, key));
  const bytes = Buffer.from(file.data, 'base64');
  bytes[2] ^= 1;
  await assert.rejects(vault.open(JSON.stringify({ ...file, data: bytes.toString('base64') }), key));
  await assert.rejects(vault.open(JSON.stringify({ ...file, format: 'unknown' }), key));
  await assert.rejects(vault.open('x'.repeat(65537), key));
});

test('authenticated content still needs a valid schema', async () => {
  const { key, account } = await setup();
  account.templates.primary.holds.pop();
  await assert.rejects(vault.open(await vault.seal(account, key), key));
});
