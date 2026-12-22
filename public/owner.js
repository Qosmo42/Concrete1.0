import { buildMemo, ownerAuth } from '/crypto.js';
import { qrSvg } from '/qrcode.js';
import { $, countdown, drawLine, duration, sidebar, copyButton, drawEcg, fragment, paymentUri, post, show, systemLine, taz, text, vaultId, when } from '/ui.js';

const ownerSecret = fragment();
const id = vaultId();
let view = null;
let shownCounter = null;
let shownBeats = null;

const memoFor = (action, phrase) => buildMemo({ ownerSecret, vaultId: id, action, counter: view.nextCounter, phrase });
// The same ZIP 321 request as a QR code (desktop) and as a link that opens the wallet (phone).
function showPayment(kind, memo) {
  const uri = paymentUri({ address: view.address, zat: view.priceZat, memo });
  $(`${kind}-memo`).value = memo;
  $(`${kind}-qr`).innerHTML = qrSvg(uri);
  $(`${kind}-wallet`).href = uri;
}

// Same words for every cancel: nobody watching may learn which kind it was.
const WORDS = {
  armed: () => [view.beats.length ? 'Alive' : 'Waiting for you', view.beats.length ? 'Your letter stays sealed.' : 'Send your first check-in.'],
  grace: () => ['Check in now.', `The deadline passed at ${when(view.deadline)}. A check-in still stops the letter from opening.`],
  processing: () => ['Processing your cancel.', 'This can take a few minutes. You can close this page.'],
  cancelled: () => ['This vault is cancelled.', 'There is nothing more to do.'],
  released: () => ['The signal stopped. The letter is open.', 'Your recipient can now read it with their card.'],
};

// Ticks every second between the server answers. Hidden in every other state, so all cancels look the same.
function tickCount() {
  const on = view?.state === 'armed' || view?.state === 'grace';
  show('count', on);
  if (!on) return;
  const grace = view.state === 'grace';
  const parts = countdown(view.deadline + (grace ? view.graceMs : 0) - Date.now());
  ['t-d', 't-h', 't-m', 't-s'].forEach((id, i) => text(id, parts[i]));
  show('g-d', parts[0] !== '00');
  text('left-label', grace ? 'Time until the letter opens' : 'Time left to check in');
  text('left-help', grace ? 'This is the earliest moment. A check-in still stops it.' : `After that there is an extra wait of ${duration(view.graceMs)}. Then your recipient can open the letter.`);
  $('left').className = grace ? 'alarm' : '';
}
setInterval(tickCount, 1000);

// Left: only fields checked against a public testnet explorer. Right: what the owner knows.
async function renderPanel(active) {
  const beat = view.beats.at(-1);
  show('panel', Boolean(beat));
  if (!beat) return;
  text('w-txid', beat.txid); text('w-block', String(beat.height ?? 'unknown'));
  text('w-time', new Date(beat.at).toLocaleString('en-GB')); text('w-size', beat.size ? `${beat.size} bytes` : 'Loading');
  $('w-link').href = `https://blockexplorer.one/zcash/testnet/tx/${beat.txid}`;
  text('y-meaning', `Check-in number ${beat.counter}: I am alive`); text('y-amount', taz(beat.value));
  text('y-memo', await buildMemo({ ownerSecret, vaultId: id, action: 'OK', counter: beat.counter }));
  text('y-deadline', active ? when(view.deadline) : 'Passed');
}

// Everything here comes from the vault itself.
function renderFacts() {
  const { beats } = view;
  show('times', true); show('history', beats.length > 0);
  text('vault-id', `vault ${view.id.slice(0, 4)}...${view.id.slice(-4)}`);
  text('last', beats.length ? when(beats.at(-1).at) : 'None yet');
  text('next', view.state === 'armed' ? when(view.deadline) : `Was due ${when(view.deadline)}`);
  text('n-beats', String(beats.length));
  text('r-miss', `Check in every ${duration(view.intervalMs)}. Open after this many missed check-ins: ${view.missed}`);
  text('r-wait', `Extra wait: ${duration(view.graceMs)}`);
  $('beats').replaceChildren(...beats.slice(-6).reverse().map((b) => {
    const row = document.createElement('tr');
    for (const value of [b.counter, when(b.at), b.height ?? 'unknown', taz(b.value), `${b.txid.slice(0, 8)}...${b.txid.slice(-8)}`]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  }));
}

async function render() {
  const [headline, detail] = WORDS[view.state]();
  text('headline', headline); text('detail', detail);
  $('lamp').className = `dot ${['grace', 'released'].includes(view.state) ? 'red' : ''}`;
  $('headline').className = { grace: 'alarm', released: 'alarm' }[view.state] ?? '';
  $('headline').classList.toggle('long', headline.length > 18);
  tickCount();
  // A check-in that arrives while the page is open lights up the countdown once.
  const beats = view.beats?.length ?? 0; // a cancelled vault sends no beats
  if (shownBeats !== null && beats > shownBeats) {
    $('count').classList.remove('fresh');
    void $('count').offsetWidth; // restarts the animation
    $('count').classList.add('fresh');
  }
  shownBeats = beats;
  const active = view.state === 'armed' || view.state === 'grace';
  show('live', active); show('notice', active && view.notice === 'phrase_not_recognised');
 
  show('shortfall', active && view.shortfallZat > 0);
  if (!active && view.state !== 'released') {
    drawLine($('ecg'), false, 'No heartbeat is recorded any more.'); // the same for every cancel
    for (const el of ['ok-qr', 'cancel-qr', 'y-memo', 'w-txid']) $(el).textContent = '';
    for (const el of ['panel', 'history', 'times']) show(el, false);
    text('vault-id', '');
    $('cancel-box').open = false;
    for (const el of ['ok-memo', 'cancel-memo', 'phrase']) $(el).value = '';
    for (const el of ['ok-wallet', 'cancel-wallet']) $(el).removeAttribute('href');
    return;
  }
  drawEcg($('ecg'), { start: view.createdAt, beats: view.beats, deadline: view.deadline, now: Date.now(), end: view.state === 'released' ? view.deadline : null });
  text('shortfall', `Your last payment was ${taz(view.shortfallZat)} short. It still counted as a sign of life.`);
  renderFacts();
  text('received', taz(view.receivedZat));
  text('cost', view.aiCostUsd.toFixed(view.aiCostUsd ? 6 : 2));
  await renderPanel(active);
  if (active && shownCounter !== view.nextCounter) {
    shownCounter = view.nextCounter;
    const memo = await memoFor('OK');
    showPayment('ok', memo);
    text('price', taz(view.priceZat));
    show('cancel-out', false);
  }
}

$('cancel').onsubmit = async (event) => {
  event.preventDefault();
  const memo = await memoFor('CANCEL', $('phrase').value.trim());
  showPayment('cancel', memo);
  show('cancel-out', true);
};
copyButton($('copy-memo'), () => $('ok-memo').value);
copyButton($('copy-cancel'), () => $('cancel-memo').value);
copyButton($('copy-address'), () => view.address);

async function poll() {
  systemLine($('system')).then((s) => {
    text('s-chain', s?.chain.ok ? 'Chain is synced' : 'Chain sync is paused');
    text('s-ai', s?.ai === 'available' ? 'AI is available' : s?.ai === 'unavailable' ? 'AI unavailable, vault stays armed' : 'Checking AI');
    $('s-chain').className = s?.chain.ok ? 'ok' : 'off';
    $('s-ai').className = s?.ai === 'available' ? 'ok' : 'off';
  });
  try {
    const { status, body } = await post(`/api/vaults/${id}/owner`, { auth: await ownerAuth(ownerSecret) });
    if (status === 200) { view = body; await render(); }
    else { text('headline', 'This owner link does not work.'); text('detail', 'Open the full link you saved, including the part after #.'); }
  } catch { text('detail', 'Cannot reach the server. Your last view may be out of date.'); }
}
sidebar();
poll();
setInterval(poll, 3000);
