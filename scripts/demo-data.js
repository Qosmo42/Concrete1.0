// Prepares three fictional vaults on the running server for recording video scenes.
// Nothing is faked: the "released" vault really waits for its deadline on testnet (about 6 to 10 minutes).
// Links go to data/demo-links.html, which is git-ignored because it contains card and owner secrets.
import { writeFileSync } from 'node:fs';
import { split } from 'shamir-secret-sharing';
import { openLetter, ownerAuth, randomHex, recipientAuth, sealLetter } from '../public/crypto.js';
import { splitHalfA } from '../public/shares.js';

const base = process.env.BASE ?? 'http://localhost:3000';
const post = async (path, body) => {
  const res = await fetch(`${base}/api/vaults${path}`, { method: 'POST', body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const LETTER = `Dear Marat,

If you are reading this, I have stopped checking in. I did not choose to disappear.

The documents about the Northgate water contract are in a blue folder at the city library, behind the old maps. Please publish them, and tell my sister that I am sorry about dinner.

Aruzhan

(Aruzhan, Marat and Northgate are fictional.)`;
const CANCEL = 'close the garden gate';
const RULE = 'If I mention rain, I am being forced.';

async function make({ interval, grace, three }) {
  const ownerSecret = randomHex(32);
  const { ciphertext, halfA, halfB } = await sealLetter(LETTER);
  const { status, body } = await post('', {
    ciphertext, halfB, recipientAuth: await recipientAuth(halfA), ownerSecret,
    intervalMs: interval * 60_000, missed: 1, graceMs: grace * 60_000, cancelPhrase: CANCEL, duressRule: RULE,
  });
  if (status !== 201) throw new Error(body.error);
  const secrets = three ? await splitHalfA(halfA, split) : [halfA];
  return { id: body.vaultId, halfA, ownerSecret, owner: `${base}/o/${body.vaultId}#${ownerSecret}`, cards: secrets.map((s) => `${base}/r/${body.vaultId}#${s}`) };
}

const armed = await make({ interval: 24 * 60, grace: 60 });
const released = await make({ interval: 5, grace: 1 });
const three = await make({ interval: 5, grace: 1, three: true });

const link = (url, label) => `<li><a href="${url}" target="_blank" rel="noopener">${label}</a></li>`;
function page(state) {
  return `<!doctype html><meta charset="utf-8"><title>Pulse demo links</title>
<body style="font:18px/1.6 system-ui;max-width:700px;margin:40px auto">
<h1>Pulse demo links</h1><p><b>${state}</b> Private file: it contains card and owner secrets. Do not show it in the video.</p>
<h2>1. Armed for 24 hours</h2><ul>${link(armed.owner, 'Owner page')}${link(armed.cards[0], 'Recipient card: sealed')}</ul>
<p>Cancel phrase: ${CANCEL}<br>Alarm rule: ${RULE}</p>
<h2>2. Released after real silence</h2><ul>${link(released.owner, 'Owner page: flat line')}${link(released.cards[0], 'Recipient card: the letter')}</ul>
<h2>3. Two of three cards</h2><ul>${link(three.owner, 'Owner page')}${three.cards.map((c, i) => link(c, `Card ${i + 1}`)).join('')}</ul>
<p>Open card 1, then paste the link of card 2. To copy a link: right click, Copy Link.</p>`;
}
const save = (state) => writeFileSync('data/demo-links.html', page(state), { mode: 0o600 });
save('Vaults 2 and 3 are still waiting for their deadline.');
console.log('Three vaults created. Links: data/demo-links.html');
console.log('Waiting for real silence on testnet. Vaults 2 and 3 open in about 6 to 10 minutes.');

for (const started = Date.now(); Date.now() - started < 30 * 60_000;) {
  await new Promise((r) => setTimeout(r, 5000));
  const states = await Promise.all([released, three].map(async (v) => (await post(`/${v.id}/owner`, { auth: await ownerAuth(v.ownerSecret) })).body.state));
  if (!states.every((s) => s === 'released')) continue;
  for (const v of [released, three]) {
    const { body } = await post(`/${v.id}/open`, { auth: await recipientAuth(v.halfA) });
    if (await openLetter({ ...body, halfA: v.halfA }) !== LETTER) throw new Error('The letter did not open correctly');
  }
  const sealed = (await post(`/${armed.id}/open`, { auth: await recipientAuth(armed.halfA) })).status;
  save('All three vaults are ready to record.');
  console.log(`Ready after ${Math.round((Date.now() - started) / 60_000)} min. Both letters open, the armed vault refuses with ${sealed}.`);
  process.exit(0);
}
console.error('Not released in 30 minutes. Check that the server is running and synced.');
process.exit(1);
