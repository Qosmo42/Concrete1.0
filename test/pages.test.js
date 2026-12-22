import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMemo, randomHex, recipientAuth, sealLetter } from '../public/crypto.js';
import { paymentUri } from '../public/ui.js';
import { probeAi } from '../src/ai.js';
import { CANCEL_MIN_MS, newVault, ownerView, processPass } from '../src/engine.js';
import { draftStatements } from '../src/press.js';
import { createApp } from '../src/server.js';
import { openStore } from '../src/store.js';

async function makeVault(store, now = 0) {
  const ownerSecret = randomHex(32);
  const s = await sealLetter('Fictional.');
  const v = newVault({ ...s, recipientAuth: await recipientAuth(s.halfA), ownerSecret, intervalMs: 300_000, missed: 1, graceMs: 60_000, cancelPhrase: 'exact', duressRule: 'rain' }, { address: 'u', now });
  store.put(v);
  return { v, ownerSecret, halfA: s.halfA };
}

test('pages and scripts are served, other files are not', async () => {
  const server = createApp({ store: openStore(), issueAddress: async () => 'u' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const get = async (p) => fetch(`http://127.0.0.1:${server.address().port}${p}`);
  try {
    for (const p of ['/', `/o/${'a'.repeat(16)}`, `/r/${'a'.repeat(16)}`, '/qrcode.js', '/ui.js', '/style.css', '/font-inter-cyrillic-ext.woff2', '/assets/seal.png', '/assets/envelope-sealed.png', '/font-jetbrains-mono-latin.woff2']) assert.equal((await get(p)).status, 200, p);
    for (const p of ['/.env', '/../.env', '/%2e%2e/.env', '/data/vaults.json', '/font-x-latin.woff2', '/server.js']) assert.equal((await get(p)).status, 404, p);
    assert.equal((await get('/')).headers.get('referrer-policy'), 'no-referrer');
  } finally { server.close(); }
});

test('press draft needs release, the card and consent, and stores no text', async () => {
  const store = openStore();
  const { v, halfA } = await makeVault(store);
  const draft = async (letter) => ({ statements: { en: letter.length, ru: null, kk: null }, costUsd: 0.01 });
  const server = createApp({ store, issueAddress: async () => 'u', draft });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const press = async (body) => (await fetch(`http://127.0.0.1:${server.address().port}/api/vaults/${v.id}/press`, { method: 'POST', body: JSON.stringify(body) })).status;
  const auth = await recipientAuth(halfA);
  try {
    assert.equal(await press({ auth, consent: true, letter: 'secret text' }), 409);
    store.put({ ...v, state: 'released' });
    assert.equal(await press({ auth, letter: 'secret text' }), 400);
    assert.equal(await press({ consent: true, letter: 'secret text' }), 403);
    assert.equal(await press({ auth, consent: true, letter: 'secret text' }), 200);
    assert.equal(store.get(v.id).aiCostUsd, 0.01);
    assert.ok(!JSON.stringify(store.all()).includes('secret text'));
  } finally { server.close(); }
});

test('press draft reports a language as missing when the AI fails, and never fills it in', async () => {
  const ai = async ({ purpose }) => (purpose.endsWith('ru') ? { ok: false, reason: 'down' } : { ok: true, value: 'x', costUsd: 1 });
  assert.deepEqual(await draftStatements('l', ai), { statements: { en: 'x', ru: null, kk: 'x' }, costUsd: 2 });
});

test('during an AI outage an exact cancel and a duress cancel look the same', async () => {
  const views = [];
  for (const phrase of ['exact', 'what a rain']) {
    const store = openStore();
    const { v, ownerSecret } = await makeVault(store);
    let up = false, t = 0;
    const memo = await buildMemo({ ownerSecret, vaultId: v.id, action: 'CANCEL', counter: 1, phrase });
    const pass = () => processPass(store, { payments: [{ txid: 't', pool: 'p', outputIndex: 0, value: 1, memo, paidAt: 0 }], sync: { ok: true, tipTime: t }, now: () => t, aiUp: up, classify: async () => (up ? { ok: true, label: 'DURESS', costUsd: 0 } : { ok: false }) });
    const seen = [];
    for (const step of [0, CANCEL_MIN_MS, 60_000]) { t += step; await pass(); seen.push(ownerView(store.get(v.id), t).state); }
    up = true; t += 60_000; await pass();
    seen.push(ownerView(store.get(v.id), t).state);
    views.push(seen);
  }
  assert.deepEqual(views[0], ['processing', 'processing', 'processing', 'cancelled']);
  assert.deepEqual(views[1], views[0]);
});

test('ZIP 321 request carries the exact memo', () => {
  const uri = new URL(paymentUri({ address: 'utest1x', zat: 100_000, memo: 'PULSE1 Құпия' }));
  assert.equal(uri.searchParams.get('amount'), '0.001');
  assert.equal(Buffer.from(uri.searchParams.get('memo'), 'base64url').toString(), 'PULSE1 Құпия');
  assert.equal(typeof probeAi, 'function');
});

test('the owner page renders a cancelled vault, which has no beats', async () => {
  const { readFileSync } = await import('node:fs');
  const { v } = await makeVault(openStore());
  const view = ownerView({ ...v, state: 'cancelled', cancel: { status: 'closed', receivedAt: 0 } }, CANCEL_MIN_MS);
  assert.equal(view.beats, undefined);
  const js = readFileSync(new URL('../public/owner.js', import.meta.url), 'utf8');
  const start = js.indexOf('async function render()');
  const before = js.slice(start, js.indexOf('drawLine(', start)); // runs for every state
  assert.ok(!/view\.beats\.length/.test(before));
});

test('the missed check-ins label says when the letter opens: 1 means after the first miss', async () => {
  const { readFileSync } = await import('node:fs');
  const page = (name) => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');
  for (const name of ['create.html', 'owner.js']) {
    assert.match(page(name), /Open after this many missed check-ins/);
    assert.doesNotMatch(page(name), /missed (check-ins )?allowed/i);
  }
  const { v } = await makeVault(openStore());
  assert.equal(v.missed, 1);
  assert.equal(v.deadline - v.createdAt, v.intervalMs);
});
