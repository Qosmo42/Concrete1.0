// Creates a fictional vault on a running server and prints the first check-in memo.
// Usage: node scripts/demo-vault.js <name> <intervalMinutes> <missed> <graceMinutes>
// The owner secret and half A are saved only in data/ (git-ignored), like a printed card.
import { writeFileSync } from 'node:fs';
import { buildMemo, randomHex, recipientAuth, sealLetter } from '../public/crypto.js';

const [name = 'demo', interval = '60', missed = '1', grace = '1'] = process.argv.slice(2);
const base = process.env.BASE ?? 'http://localhost:3000';
const ownerSecret = randomHex(32);
const { ciphertext, halfA, halfB } = await sealLetter('Fictional demo letter. Aruzhan is an invented person: the folder is in the city library.');
const res = await fetch(`${base}/api/vaults`, {
  method: 'POST',
  body: JSON.stringify({
    ciphertext, halfB, recipientAuth: await recipientAuth(halfA), ownerSecret,
    intervalMs: interval * 60_000, missed: Number(missed), graceMs: grace * 60_000,
    cancelPhrase: 'close the garden gate', duressRule: 'If I mention rain, I am being forced.',
  }),
});
const body = await res.json();
if (!res.ok) throw new Error(`${res.status} ${body.error}`);
writeFileSync(`data/${name}.json`, JSON.stringify({ ...body, ownerSecret, halfA }), { mode: 0o600 });
console.log('vault  ', body.vaultId);
console.log('address', body.address);
console.log('memo   ', await buildMemo({ ownerSecret, vaultId: body.vaultId, action: 'OK', counter: 1 }));
