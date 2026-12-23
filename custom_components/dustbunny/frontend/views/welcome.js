// First steps: saying who you are, and picking the first rooms.
import { html, useState } from '../vendor/preact-htm.js';
import { app, act, claim, load } from '../store.js';
import { Bunny, Field, Form, Group, Segmented } from '../ui.js';
import { plural, tr } from '../format.js';
import { essentials, starters } from '../suggestions.js';
import { proposals } from '../rooms-from-ha.js';
import { Condition, RoomGrid } from './sheets.js';
import { Availability, BalanceHint } from './settings.js';

const Frame = ({ title, children }) => html`<main class="welcome"><${Bunny} size=${96} /><h1>${title}</h1>${children}</main>`;

/** For someone who can sign in to Home Assistant, but isn't in a home here. */
export function Stranger() {
  const { admin, people, name: account } = app.s;
  const [name, setName] = useState(account.slice(0, 30));
  if (!admin) {
    return html`<${Frame} title=${account ? tr('Hello, {name}', { name: account }) : tr('Hello')}><p>${tr('You\'re not in a home here yet. Ask an adult to add you: Settings, People, Add someone. They can pick your Home Assistant account there.')}</p>
      <button class="button primary" onClick=${load}>${tr('Check again')}</button><//>`;
  }
  return html`<${Frame} title=${tr('Who are you?')}><p>${tr('Your Home Assistant account isn\'t linked to anyone here yet.')}</p>
    ${people.length > 0 && html`<${Group} label=${tr('I am')}><div class="people">${people.map((p) => html`<button class="chip" key=${p.id} onClick=${() => claim({ person_id: p.id })}><span aria-hidden="true">${p.emoji}</span>${p.name}</button>`)}</div><//>`}
    <${Form} onSubmit=${() => claim({ name })}><${Field} label=${tr(people.length ? 'Or join as someone new' : 'Your name')}><input required maxlength="30" value=${name} onInput=${(e) => setName(e.target.value)} /><//>
      <button class="button primary wide">${tr('Join')}</button><//><//>`;
}

export function Unreachable() {
  return html`<${Frame} title=${tr('Can\'t reach Dustbunny')}><p>${tr('Check your connection to Home Assistant, and that Dustbunny is running under Settings, Devices & services.')}</p><button class="button primary" onClick=${load}>${tr('Try again')}</button><//>`;
}

/** Shown to an adult in a home without rooms. */
export function FirstRooms({ onDone }) {
  const [minimal, setMinimal] = useState(true);
  const { fromAreas, groups } = proposals({ minimal });
  const choresFor = (kind) => (minimal ? essentials(kind, app.s.today) : starters(kind));
  const [changed, setChanged] = useState({}); // what was ticked or unticked by hand
  const [condition, setCondition] = useState('ok');
  const [step, setStep] = useState('rooms');
  if (step === 'time') {
    return html`<${Frame} title=${tr('How much do you want to clean?')}><p>${tr('Choose the effort for each day. Zero is a day off.')}</p><${Availability} personId=${app.s.me.id} /><${BalanceHint} />
      <button class="button primary wide" onClick=${onDone}>${tr('Show today\'s list')}</button><//>`;
  }
  const isPicked = (r) => changed[r.id] ?? r.usual;
  const picked = groups.flatMap((g) => g.rooms).filter(isPicked);
  const count = picked.reduce((n, r) => n + choresFor(r.kind).length, 0);
  const add = async () => {
    const rooms = picked.map(({ name, areaId, kind }) => ({ name, areaId, emoji: kind.emoji, condition, tasks: choresFor(kind) }));
    if (await act('rooms.add', { rooms })) { setStep('time'); scrollTo(0, 0); }
  };
  return html`<${Frame} title=${tr('Which rooms do you want to include?')}><p>${tr(fromAreas ? 'These are your areas in Home Assistant. Pick the rooms you want to keep clean. You can change everything later.' : 'Pick the rooms you want to keep clean. You can change everything later.')}</p>
    <${Group} label=${tr('Which chores to start with?')} hint=${tr(minimal ? 'Only the essentials, on fixed Saturdays. Floors are for the robot vacuum, and tidying and dusting you do as you go. Rooms without such a chore are not ticked.' : 'A few common chores for every room, such as dusting, vacuuming and wiping the counters.')}><${Segmented} label=${tr('Which chores to start with?')} options=${[[true, tr('Minimal')], [false, tr('Full')]]} value=${minimal} onChange=${setMinimal} /><//>
    <${RoomGrid} groups=${groups} pressed=${isPicked} onPick=${(r) => setChanged({ ...changed, [r.id]: !isPicked(r) })} />
    <${Condition} value=${condition} onChange=${setCondition} />
    <button class="button primary wide" disabled=${!picked.length} onClick=${add}>${tr('Add {rooms} with {chores}', { rooms: plural(picked.length, 'room'), chores: plural(count, 'chore') })}</button>
    <button class="button quiet wide" onClick=${onDone}>${tr('I\'ll start from scratch')}</button><//>`;
}
