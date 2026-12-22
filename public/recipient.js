import { openLetter, recipientAuth } from '/crypto.js';
import { combine } from '/shamir.js';
import { cardKind, combineCards, parseCardLink } from '/shares.js';
import { $, drawLine, fragment, post, show, sidebar, systemLine, text, vaultId } from '/ui.js';

let halfA = fragment(); // stays in this browser
const id = vaultId();
const mine = { vaultId: id, secret: halfA };
const isShare = cardKind(halfA) === 'share';
let letter = null;
if (isShare) text('f-card', 'One of three');
sidebar();
let timer;
// The line never shows the owner's real heartbeat: a card holder must not learn whether the owner is active.
drawLine($('ecg'), false);

async function check() {
  systemLine($('system'));
  if (letter !== null) return;
  if (isShare && halfA === mine.secret) {
    text('headline', 'This letter needs two cards.');
    text('detail', 'You have one of three. One card alone reveals nothing.');
    show('combine', true);
    return;
  }
  try {
    const { status, body } = await post(`/api/vaults/${id}/open`, { auth: await recipientAuth(halfA) });
    if (status === 409) { text('headline', 'This letter is sealed.'); text('detail', 'This page does not show whether the owner is active: that stays private. You can come back later.'); text('f-state', 'Sealed'); }
    else if (status === 200) {
      letter = await openLetter({ ...body, halfA });
      clearInterval(timer);
      text('headline', 'The letter is open.');
      text('detail', 'Its owner stopped checking in or asked for help. It was decrypted in this browser.');
      text('letter', letter);
      drawLine($('ecg'), true);
      $('env').classList.add('open');
      $('banner').classList.add('red');
      text('f-state', 'Open');
      show('opened', true);
    } else if (isShare) {
      halfA = mine.secret;
      text('headline', 'This letter needs two cards.');
      text('detail', 'You have one of three. One card alone reveals nothing.');
      show('combine', true);
      text('combine-error', 'These two cards do not open a letter. Check the second link. The letter may also have been cancelled.');
      show('combine-error', true);
    } else { text('headline', 'There is no letter for this card.'); text('f-state', 'Not found'); text('detail', 'It may have been cancelled, or the link is incomplete. Scan the code on the card again.'); }
  } catch { if (letter === null) text('detail', 'Cannot check the letter right now. Trying again.'); }
}

$('combine').onsubmit = async (event) => {
  event.preventDefault();
  show('combine-error', false);
  try {
    const other = parseCardLink($('second').value);
    if (!other) throw new Error('This is not a card link. Copy the whole link, including the part after #.');
    halfA = await combineCards(mine, other, combine);
    show('combine', false);
    await check();
  } catch (error) { text('combine-error', error.message); show('combine-error', true); }
};

$('press').onsubmit = async (event) => {
  event.preventDefault();
  $('draft').disabled = true;
  text('draft', 'Drafting');
  show('press-error', false);
  $('drafts').textContent = '';
  const failed = [];
  try {
    const { status, body } = await post(`/api/vaults/${id}/press`, { auth: await recipientAuth(halfA), consent: $('consent').checked, letter });
    if (status !== 200) throw new Error(body.error);
    for (const [code, name] of [['en', 'English'], ['ru', 'Russian'], ['kk', 'Kazakh']]) {
      if (!body.statements[code]) { failed.push(name); continue; }
      const box = document.createElement('section');
      box.className = 'draft sheet';
      const h = document.createElement('h2');
      h.textContent = name;
      const label = document.createElement('p');
      label.className = 'muted';
      label.textContent = 'AI draft, check before publishing';
      const p = document.createElement('p');
      p.lang = code;
      p.textContent = body.statements[code];
      box.append(h, label, p);
      $('drafts').append(box);
    }
    if (failed.length) throw new Error(`AI unavailable. No draft was made in ${failed.join(', ')}. Try again in a few minutes`);
  } catch (error) { text('press-error', `${error.message}. The letter itself is not affected.`); show('press-error', true); }
  text('draft', 'Draft in English, Russian and Kazakh');
  $('draft').disabled = false;
};
check();
timer = setInterval(check, 4000);
