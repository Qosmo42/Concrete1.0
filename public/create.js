import { randomHex, recipientAuth, sealLetter } from '/crypto.js';
import { split } from '/shamir.js';
import { splitHalfA } from '/shares.js';
import { qrSvg } from '/qrcode.js';
import { $, copyButton, drawEcg, post, show, systemLine, text } from '/ui.js';

systemLine($('system'));
// The opening scene, labelled as an example: the line beats, goes flat, and the envelope opens.
const SAMPLE = 'If you are reading this, I have not checked in. Look in the blue folder.';
const NOISE = 'x7Qa9ZkR2mVt4LpW8sHc3NfY6dJb';
const scramble = (open) => [...SAMPLE].map((c, i) => (i < open || c === ' ' ? c : NOISE[(i * i * 5 + i * 3 + open) % NOISE.length])).join('');
const FLAT_AT_MS = 5000; // the same moment as the .slow animation in style.css
let timers = [];
function stopped() {
  $('demo').classList.add('stopped');
  text('demo-state', 'Signal lost'); text('demo-lock', 'The letter is open');
}
function playExample() {
  timers.forEach(clearInterval);
  $('demo').classList.remove('stopped');
  text('demo-state', 'Pulse active'); text('demo-lock', 'Sealed letter');
  delete $('ecg').dataset.event;
  drawEcg($('ecg'), { start: 0, now: 100, deadline: null, end: 78, beats: [8, 30, 52, 74].map((at) => ({ at })), slow: true });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { stopped(); text('sample', SAMPLE); return; }
  text('sample', scramble(0));
  timers = [setTimeout(() => {
    stopped();
    let open = 0;
    const step = setInterval(() => { open += 2; text('sample', scramble(open)); if (open >= SAMPLE.length) clearInterval(step); }, 35);
    timers.push(step);
  }, FLAT_AT_MS)];
}
playExample();
$('replay').onclick = playExample;

function showCards(links) {
  const many = links.length > 1;
  text('cards-title', many ? 'Give these cards to three people' : 'Give this card to your recipient');
  text('cards-help', many ? 'Give each person one card. Any two cards open the letter; one card alone reveals nothing. The server never sees them.' : 'Print it. It holds half of the key, which the server never sees.');
  $('cards').replaceChildren(...links.map((url, i) => {
    const card = $('card').content.cloneNode(true);
    card.querySelector('.qr').innerHTML = qrSvg(url);
    if (many) {
      card.querySelector('h2').textContent = `A sealed letter, card ${i + 1} of 3`;
      card.querySelector('.card-text').textContent = 'Two different cards are needed. After the owner goes silent, scan your card and add the link of a second one.';
    }
    copyButton(card.querySelector('.copy-card'), () => url);
    return card;
  }));
}

$('form').onsubmit = async (event) => {
  event.preventDefault();
  $('submit').disabled = true;
  show('error', false);
  try {
    const ownerSecret = randomHex(32);
    const { ciphertext, halfA, halfB } = await sealLetter($('letter').value);
    const secrets = $('threshold').checked ? await splitHalfA(halfA, split) : null;
    const { status, body } = await post('/api/vaults', {
      ciphertext, halfB, recipientAuth: await recipientAuth(halfA), ownerSecret,
      intervalMs: $('interval').value * 60_000, missed: Number($('missed').value), graceMs: $('grace').value * 60_000,
      cancelPhrase: $('phrase').value, duressRule: $('rule').value,
    });
    if (status !== 201) throw new Error(body.error ?? 'The server did not answer');
    const link = (secret) => `${location.origin}/r/${body.vaultId}#${secret}`;
    const owner = `${location.origin}/o/${body.vaultId}#${ownerSecret}`;
    showCards((secrets ?? [halfA]).map(link));
    $('form').reset();
    show('form', false); for (const id of ['intro', 'how', 'why', 'menu']) show(id, false); show('done', true);
    $('owner-qr').innerHTML = qrSvg(owner);
    $('owner-link').href = owner;
    $('owner-link').target = '_blank';
    copyButton($('copy-owner'), () => owner);
    $('print').onclick = () => print();
    scrollTo(0, 0);
  } catch (error) {
    text('error', `The letter was not sealed. ${error.message}. Try again.`);
    show('error', true);
  }
  $('submit').disabled = false;
};
