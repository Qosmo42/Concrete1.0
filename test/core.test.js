import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMemo, openLetter, ownerAuth, randomHex, recipientAuth, sealLetter } from '../public/crypto.js';
import { aiCall } from '../src/ai.js';
import { CANCEL_MIN_MS, newVault, ownerView, processPass } from '../src/engine.js';
import { parseMemo } from '../src/memo.js';
import { createApp } from '../src/server.js';
import { openStore } from '../src/store.js';

const MIN = 60_000;
const LETTER = 'Fictional letter: the blue folder is in the library. Құпия.';
const PHRASE = 'close the garden gate';

async function setup(classify = async () => assert.fail('AI must not be called')) {
  const clock = { t: 1_000 * MIN };
  const now = () => clock.t;
  const store = openStore();
  const ownerSecret = randomHex(32);
  const { ciphertext, halfA, halfB } = await sealLetter(LETTER);
  const vault = newVault({
    ciphertext, halfB, recipientAuth: await recipientAuth(halfA), ownerSecret,
    intervalMs: 5 * MIN, missed: 2, graceMs: 2 * MIN, cancelPhrase: PHRASE, duressRule: 'If I mention rain, I am being forced.',
  }, { address: 'utest1x', now: now() });
  store.put(vault);
  const payments = [];
  let n = 0;
  const id = vault.id;
  return {
    clock, store, halfA, ownerSecret, id, payments,
    get: () => store.get(id),
    memo: (action, counter, phrase) => buildMemo({ ownerSecret, vaultId: id, action, counter, phrase }),
    pay(memo, value = 100_000, txid = `tx${++n}`) { payments.push({ txid, pool: 'ironwood', outputIndex: 0, value, memo, paidAt: clock.t }); },
    pass: (sync = { ok: true, tipTime: clock.t }) => processPass(store, { payments, sync, now, classify }),
    async advance(minutes) { for (let i = 0; i < minutes; i++) { clock.t += MIN; await this.pass(); } },
    view: () => ownerView(store.get(id), clock.t),
    async serve(fn) {
      const server = createApp({ store, now, issueAddress: async () => 'utest1y' });
      await new Promise((r) => server.listen(0, '127.0.0.1', r));
      const post = async (path, body) => {
        const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', body: JSON.stringify(body) });
        return { status: res.status, body: await res.json() };
      };
      try { await fn(post); } finally { server.close(); }
    },
  };
}

test('a key half alone, a wrong half or a changed ciphertext cannot open the letter', async () => {
  const s = await sealLetter(LETTER);
  assert.equal(await openLetter(s), LETTER);
  await assert.rejects(openLetter({ ...s, halfA: randomHex(32) }));
  await assert.rejects(openLetter({ ...s, halfA: '00'.repeat(32) })); // B used alone
  await assert.rejects(openLetter({ ...s, ciphertext: (s.ciphertext[20] === 'A' ? 'B' : 'A').padStart(1) + s.ciphertext.slice(1) + 'AAAA' }));
});

test('memo parser rejects malformed memos', async () => {
  const good = `PULSE1 ${'a'.repeat(16)} OK 1 ${'b'.repeat(16)}`;
  assert.equal(parseMemo(good).counter, 1);
  for (const bad of [null, '', 'PULSE1 test', good + ' extra', good.replace('OK 1', 'OK 0'), good.replace('OK 1', 'OK -1'),
    good.replace('OK', 'ok'), good.replace('OK', 'CANCEL'), good.replace('PULSE1', 'PULSE2'),
    good.replace('OK', 'CANCEL') + ' ' + 'ж'.repeat(250)]) assert.equal(parseMemo(bad), null, String(bad));
});

test('a valid check-in extends the deadline once, even when rescanned', async () => {
  const s = await setup();
  await s.advance(3);
  s.pay(await s.memo('OK', 1));
  await s.pass();
  const deadline = s.clock.t + 10 * MIN;
  assert.equal(s.get().deadline, deadline);
  await s.advance(2);
  assert.equal(s.get().deadline, deadline);
  assert.equal(s.get().receivedZat, 100_000);
  assert.equal(s.get().beats.length, 1);
});

test('wrong code, reused code and a code for another action are ignored', async () => {
  const s = await setup();
  const before = s.get().deadline;
  await s.advance(1);
  const ok = await s.memo('OK', 1);
  s.pay(ok.slice(0, -1) + (ok.endsWith('0') ? '1' : '0'));
  s.pay(ok.replace(' OK ', ' CANCEL ') + ' ' + PHRASE);
  await s.pass();
  assert.equal(s.get().deadline, before);
  assert.equal(s.get().state, 'armed');
  s.pay(ok);
  await s.pass();
  const { deadline } = s.get();
  await s.advance(2);
  s.pay(ok);
  await s.pass();
  assert.equal(s.get().deadline, deadline);
});

test('a payment below the price is a sign of life and shows the shortfall', async () => {
  const s = await setup();
  await s.advance(3);
  s.pay(await s.memo('OK', 1), 30_000);
  await s.pass();
  assert.equal(s.get().deadline, s.clock.t + 10 * MIN);
  assert.equal(s.view().shortfallZat, 70_000);
});

test('the server refuses before release and without A, then opens after silence', async () => {
  const s = await setup();
  const auth = await recipientAuth(s.halfA);
  await s.serve(async (post) => {
    assert.equal((await post(`/api/vaults/${s.id}/open`, { auth })).status, 409);
    await s.advance(13);
    assert.equal(s.get().state, 'released');
    assert.equal((await post(`/api/vaults/${s.id}/open`, { auth: await recipientAuth(randomHex(32)) })).status, 403);
    assert.equal((await post(`/api/vaults/${s.id}/open`, {})).status, 403);
    assert.equal((await post(`/api/vaults/${s.id}/owner`, { auth })).status, 403);
    assert.equal((await post(`/api/vaults/${s.id}/owner`, { auth: await ownerAuth(s.ownerSecret) })).status, 200);
    const { status, body } = await post(`/api/vaults/${s.id}/open`, { auth });
    assert.equal(status, 200);
    assert.equal(await openLetter({ ...body, halfA: s.halfA }), LETTER);
  });
});

test('server offline during the deadline: closed until caught up, and a missed check-in counts', async () => {
  const s = await setup();
  await s.advance(2);
  const tipTime = s.clock.t;
  s.clock.t += 30 * MIN;
  s.pay(await s.memo('OK', 1)); // paid while we were down
  s.clock.t += 30 * MIN;
  await s.pass({ ok: false, tipTime });
  assert.equal(s.get().state, 'armed');
  await s.pass({ ok: true, tipTime });
  assert.equal(s.get().state, 'armed');
  await s.pass();
  assert.equal(s.get().state, 'armed');
  assert.ok(s.get().deadline > s.clock.t);
});

test('exact cancel deletes ciphertext and B without AI', async () => {
  const s = await setup();
  s.pay(await s.memo('CANCEL', 1, PHRASE));
  await s.pass();
  const v = s.get();
  assert.equal(v.state, 'cancelled');
  for (const f of ['ciphertext', 'halfB', 'recipientAuth', 'cancelPhrase', 'duressRule']) assert.equal(v[f], null, f);
  await s.serve(async (post) => assert.equal((await post(`/api/vaults/${s.id}/open`, { auth: await recipientAuth(s.halfA) })).status, 403));
});

for (const label of ['NORMAL', 'INJECTION']) {
  test(`unknown phrase (${label}) changes nothing and the owner is told`, async () => {
    const s = await setup(async () => ({ ok: true, label, costUsd: 0.001 }));
    const before = s.get();
    s.pay(await s.memo('CANCEL', 1, 'something else'));
    await s.pass();
    const v = s.get();
    assert.equal(v.state, 'armed');
    assert.equal(v.ciphertext, before.ciphertext);
    assert.equal(v.halfB, before.halfB);
    assert.equal(v.deadline, before.deadline);
    assert.deepEqual(s.view(), { id: s.id, state: 'processing' });
    s.clock.t += CANCEL_MIN_MS;
    assert.equal(s.view().notice, 'phrase_not_recognised');
  });
}

test('duress releases, and the owner page cannot be told apart from a cancel', async () => {
  const views = [];
  for (const phrase of [PHRASE, 'so much rain today']) {
    const s = await setup(async () => ({ ok: true, label: 'DURESS', costUsd: 0.001 }));
    s.pay(await s.memo('CANCEL', 1, phrase));
    await s.pass();
    const seen = [];
    for (const step of [0, CANCEL_MIN_MS - 1, 1, 60 * MIN]) { s.clock.t += step; seen.push({ ...s.view(), id: 'same' }); }
    views.push(seen);
    assert.equal(s.get().state, phrase === PHRASE ? 'cancelled' : 'released');
  }
  assert.deepEqual(views[0], views[1]);
  assert.deepEqual(views[0].map((v) => v.state), ['processing', 'processing', 'cancelled', 'cancelled']);
});

test('Overpay down: the vault stays closed, nothing is deleted, then the retry works', async () => {
  let up = false;
  const s = await setup(async () => (up ? { ok: true, label: 'DURESS', costUsd: 0.001 } : { ok: false, reason: 'down' }));
  s.pay(await s.memo('CANCEL', 1, 'so much rain today'));
  await s.advance(40);
  assert.equal(s.get().state, 'armed');
  assert.ok(s.get().ciphertext && s.get().halfB);
  assert.equal(s.view().state, 'processing');
  assert.ok(!JSON.stringify(s.get()).includes('so much rain')); // the phrase is never stored
  up = true;
  await s.advance(1);
  assert.equal(s.get().state, 'released');
});

test('AI adapter retries other models and reports failure instead of inventing an answer', async () => {
  const proofs = [];
  const opts = { purpose: 't', messages: [], maxTokens: 5, pauseMs: 0, onSuccess: (p) => proofs.push(p) };
  let calls = 0;
  const flaky = async ({ model }) => { if (++calls < 3) throw new Error('down'); return { text: 'ok', model, costUsd: 0.1, orderId: 'o1', ms: 1 }; };
  assert.equal((await aiCall({ ...opts, inferImpl: flaky })).value, 'ok');
  assert.equal(proofs.length, 1);
  assert.deepEqual(await aiCall({ ...opts, inferImpl: async () => { throw new Error('down'); } }), { ok: false, reason: 'down' });
  assert.equal(proofs.length, 1);
});
