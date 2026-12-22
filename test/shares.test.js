import test from 'node:test';
import assert from 'node:assert/strict';
import { combine, split } from 'shamir-secret-sharing';
import { openLetter, randomHex, recipientAuth, sealLetter } from '../public/crypto.js';
import { cardKind, combineCards, parseCardLink, splitHalfA } from '../public/shares.js';
import { newVault } from '../src/engine.js';
import { createApp } from '../src/server.js';
import { openStore } from '../src/store.js';

// A released vault behind a real HTTP server.
async function released() {
  const store = openStore();
  const s = await sealLetter('Fictional letter.');
  const v = newVault({ ...s, recipientAuth: await recipientAuth(s.halfA), ownerSecret: randomHex(32), intervalMs: 300_000, missed: 1, graceMs: 60_000, cancelPhrase: 'x', duressRule: 'y' }, { address: 'u', now: 0 });
  store.put({ ...v, state: 'released' });
  const cards = (await splitHalfA(s.halfA, split)).map((secret) => parseCardLink(`http://localhost/r/${v.id}#${secret}`));
  return { store, id: v.id, halfA: s.halfA, cards };
}
async function ask(store, id, halfA) {
  const server = createApp({ store, issueAddress: async () => 'u' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/vaults/${id}/open`, { method: 'POST', body: JSON.stringify({ auth: await recipientAuth(halfA) }) });
    return { status: res.status, body: await res.json() };
  } finally { server.close(); }
}

test('any 2 of 3 cards open the letter, in any order', async () => {
  const { store, id, halfA, cards } = await released();
  for (const [i, j] of [[0, 1], [0, 2], [1, 2], [2, 0]]) {
    const a = await combineCards(cards[i], cards[j], combine);
    assert.equal(a, halfA);
    const r = await ask(store, id, a);
    assert.equal(r.status, 200);
    assert.equal(await openLetter({ ...r.body, halfA: a }), 'Fictional letter.');
  }
});

test('1 of 3 is refused: alone, twice, or used as if it were half A', async () => {
  const { store, id, cards } = await released();
  for (const c of cards) {
    await assert.rejects(combineCards(c, c, combine), /same card/);
    await assert.rejects(combineCards(c, undefined, combine));
    assert.equal((await ask(store, id, c.secret.slice(1, 65))).status, 403);
  }
  await assert.rejects(combine([new Uint8Array(33)])); // the library itself needs two
});

test('cards from different vaults are refused in the browser and by the server', async () => {
  const one = await released();
  const two = await released();
  await assert.rejects(combineCards(one.cards[0], two.cards[1], combine), /different letters/);
  // Even with a forged vault id the combined value is wrong and the server refuses it.
  const forged = await combineCards(one.cards[0], { ...two.cards[1], vaultId: one.id }, combine).catch(() => null);
  if (forged) assert.equal((await ask(one.store, one.id, forged)).status, 403);
});

test('one card fits every possible key byte, so it says nothing about the key', async () => {
  // 2-of-3 over GF(256): for a fixed first card, each secret byte has exactly one matching
  // second card value at any other position. Check that all 256 secrets stay possible.
  const [first, second] = await split(new Uint8Array([7]), 3, 2);
  const secrets = new Set();
  for (let y = 0; y < 256; y++) secrets.add((await combine([first, new Uint8Array([y, second[1]])]))[0]);
  assert.equal(secrets.size, 256);
});

test('card links are recognised strictly', () => {
  assert.equal(cardKind('a'.repeat(64)), 'single');
  assert.equal(cardKind(`s${'a'.repeat(66)}`), 'share');
  for (const bad of ['', 'a'.repeat(66), `s${'a'.repeat(64)}`, 'S' + 'a'.repeat(66)]) assert.equal(cardKind(bad), null);
  assert.equal(parseCardLink('https://x/r/abc#s12'), null);
});
