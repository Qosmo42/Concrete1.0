import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { app, act, closeSheet, go, isAdult, me, openSheet, switchHome, toast } from '../store.js';
import { Avatar, Choices, Danger, FacePicker, Field, Form, Group, HOUSES, Segmented, SheetHead, Stepper, Toggle, weeklyBalance } from '../ui.js';
import { cap, fromInput, longDate, plural, toInput, tr, weekdays } from '../format.js';

const Section = ({ title, children, id }) => html`<section class="card settings" id=${id}><h2>${title}</h2>${children}</section>`;

// ---------- availability ----------
export function Availability({ personId }) {
  const m = app.s.members.find((x) => x.id === personId);
  const change = (i, v) => act('member.update', { personId, capacity: m.capacity.map((c, j) => (j === i ? v : c)) });
  return html`<div class="capacity">${weekdays().map((d, i) => html`<div key=${d}><span>${cap(d)}</span><${Stepper} label=${tr('Effort on {day}', { day: d })} value=${m.capacity[i]} max=${15} onChange=${(v) => change(i, v)} /></div>`)}</div>`;
}
/** Your share of the chores, spread evenly over the days you clean, with the odd points at the weekend. */
function matchCapacity() {
  const { need, have } = weeklyBalance();
  const mine = me().capacity;
  const free = mine.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
  const days = (free.length ? free : [0, 1, 2, 3, 4, 5, 6]).sort((a, b) => b - a);
  const share = Math.max(0, need - (have - mine.reduce((a, b) => a + b, 0)));
  return mine.map((_, i) => (days.includes(i) ? Math.min(15, Math.floor(share / days.length) + (days.indexOf(i) < share % days.length ? 1 : 0)) : 0));
}
export function BalanceHint() {
  const { need, have } = weeklyBalance();
  if (!need) return html`<p class="hint">${tr('A quick chore is 1 point, a big one is 3.')}</p>`;
  const text = tr(have >= need ? 'That is enough to keep up.' : 'That is not enough to keep up, so some chores will run late. Add time, or do some chores less often.');
  return html`<p class=${`hint ${have < need ? 'warn' : ''}`}>${tr('A quick chore is 1 point, a big one is 3.')} ${tr(app.s.members.length > 1 ? 'Your chores need about {need} points a week, and together you have {have}.' : 'Your chores need about {need} points a week, and you have {have}.', { need, have })} ${text}</p>
    ${have < need && html`<button class="button small" onClick=${() => act('member.update', { capacity: matchCapacity() })}>${tr('Give me enough time')}</button>`}`;
}

// ---------- people ----------
/** Links someone to a Home Assistant account, so they can open the app as themselves. */
function Account({ value, owner, onChange }) {
  const free = app.s.accounts.filter((a) => a.personId == null || a.personId === owner || !app.s.members.some((m) => m.id === a.personId));
  const known = !value || free.some((a) => a.userId === value);
  return html`<${Field} label=${tr('Home Assistant account')} hint=${tr('With an account they open Dustbunny as themselves and get reminders on their phone. You make accounts in Home Assistant under Settings, People.')}>
    <select value=${value ?? ''} onChange=${(e) => onChange(e.target.value || null)}><option value="">${tr('None')}</option>
      ${!known && html`<option value=${value}>${tr('Current account')}</option>`}${free.map((a) => html`<option key=${a.userId} value=${a.userId}>${a.name}</option>`)}</select><//>`;
}

function AddPerson() {
  const [p, setP] = useState({ role: 'adult', needsApproval: true, name: '', emoji: '🦊', color: '#e2725b', userId: null });
  const set = (patch) => setP((prev) => ({ ...prev, ...patch }));
  // Someone from another home joins as themselves, with the name and picture they have.
  const known = p.userId && app.s.accounts.find((a) => a.userId === p.userId)?.personId != null;
  const pick = (userId) => set({ userId, name: p.name || (app.s.accounts.find((a) => a.userId === userId)?.name ?? '').slice(0, 30) });
  const save = async () => { if (await act('member.add', p)) { closeSheet(); toast(tr('{name} is in.', { name: p.name })); } };
  return html`<${SheetHead} title=${tr('Add someone')} /><${Form} onSubmit=${save}>
    <${Account} value=${p.userId} onChange=${pick} />
    <${Segmented} label=${tr('Role')} options=${[['adult', tr('Adult')], ['child', tr('Child')]]} value=${p.role} onChange=${(role) => set({ role })} />
    <p class="hint">${tr(p.role === 'adult' ? 'Adults can change rooms, tasks, people and settings.' : 'Children see and finish their own chores, and can\'t change the settings. Without an account they use your device: switch to their profile in Settings.')}</p>
    ${p.role === 'child' && html`<${Toggle} label=${tr('Check their work')} hint=${tr('Chores count once an adult approves them.')} checked=${p.needsApproval} onChange=${(needsApproval) => set({ needsApproval })} />`}
    ${known ? html`<p class="hint">${tr('They already use Dustbunny in another home, and keep their name and picture.')}</p>`
      : html`<${Field} label=${tr('Name')}><input required maxlength="30" value=${p.name} onInput=${(e) => set({ name: e.target.value })} /><//><${FacePicker} emoji=${p.emoji} color=${p.color} onChange=${set} />`}
    <button class="button primary wide">${tr('Add')}</button><//>`;
}

function PersonForm({ id }) {
  const m = app.s.members.find((x) => x.id === id);
  const [p, setP] = useState(m);
  const set = (patch) => setP((prev) => ({ ...prev, ...patch }));
  if (!m) return html`<${SheetHead} title=${tr('No longer in this home')} />`;
  const self = id === app.s.me.id;
  const { name, emoji, color, role, needsApproval, userId } = p;
  const save = async () => {
    const args = { personId: id, name, emoji, color, ...(isAdult() ? { role, needsApproval } : {}), ...(userId !== m.userId ? { userId } : {}) };
    if (await act('member.update', args)) closeSheet();
  };
  return html`<${SheetHead} title=${self ? tr('Your profile') : m.name} /><${Form} onSubmit=${save}>
    <${Field} label=${tr('Name')}><input required maxlength="30" value=${name} onInput=${(e) => set({ name: e.target.value })} /><//>
    <${FacePicker} emoji=${emoji} color=${color} onChange=${set} />
    ${isAdult() && html`<${Segmented} label=${tr('Role')} options=${[['adult', tr('Adult')], ['child', tr('Child')]]} value=${role} onChange=${(r) => set({ role: r })} />
      ${role === 'child' && html`<${Toggle} label=${tr('Check their work')} hint=${tr('Chores count once an adult approves them.')} checked=${needsApproval} onChange=${(v) => set({ needsApproval: v })} />`}
      ${!self && html`<${Account} value=${userId} owner=${id} onChange=${(v) => set({ userId: v })} />`}`}
    <button class="button primary wide">${tr('Save')}</button>
    ${isAdult() && !self && html`<${Danger} confirm=${tr('Tap again to remove {name}', { name: m.name })} onConfirm=${async () => { if (await act('member.remove', { personId: id })) closeSheet(); }}>${tr('Remove from this home')}<//>`}
  <//>
  ${isAdult() && html`<h3 class="list-title">${tr('Effort per day')}</h3><${Availability} personId=${id} />`}`;
}

// ---------- homes ----------
function HomeForm({ create }) {
  const [h, setH] = useState(create ? { name: '', emoji: '🏡' } : app.s.home);
  const save = async () => {
    const result = await act(create ? 'home.create' : 'home.update', { name: h.name, emoji: h.emoji });
    if (!result) return;
    closeSheet();
    if (create) go('today');
  };
  return html`<${SheetHead} title=${tr(create ? 'Add a home' : 'Edit home')} sub=${create ? tr('It gets its own rooms, tasks and people.') : null} /><${Form} onSubmit=${save}>
    <${Field} label=${tr('Name')}><input required maxlength="40" value=${h.name} placeholder=${tr('Weekend cottage')} onInput=${(e) => setH({ ...h, name: e.target.value })} /><//>
    <${Group} label=${tr('Picture')}><${Choices} label=${tr('Picture')} options=${HOUSES} value=${h.emoji} onChange=${(emoji) => setH({ ...h, emoji })} /><//>
    <button class="button primary wide">${tr(create ? 'Add home' : 'Save')}</button>
    ${!create && app.s.homes.length > 1 && html`<${Danger} confirm=${tr('Tap again to delete this home for good')} onConfirm=${async () => { if (await act('home.delete')) closeSheet(); }}>${tr('Delete this home')}<//>
      <p class="hint">${tr('This also deletes its rooms, tasks and history.')}</p>`}<//>`;
}

// ---------- vacation ----------
function Vacation() {
  const { today, home } = app.s;
  const [from, setFrom] = useState(today);
  const [until, setUntil] = useState('');
  if (home.vacation) {
    const { start, end } = home.vacation;
    return html`<p>${start > today ? tr('Starts {day}', { day: longDate(start) }) : tr('On now')}, ${end ? tr('back on {day}', { day: longDate(end) }) : tr('until you turn it off')}.</p>
      <button class="button" onClick=${() => act('vacation.stop')}>${tr(start > today ? 'Cancel vacation' : 'We\'re back')}</button>`;
  }
  return html`<p class="hint">${tr('Nothing gets dirty and no streak breaks while you are away.')}</p>
    <div class="pair"><${Field} label=${tr('From')}><input type="date" min=${toInput(today)} value=${toInput(from)} onInput=${(e) => setFrom(fromInput(e.target.value) ?? today)} /><//>
    <${Field} label=${tr('Back on (optional)')}><input type="date" min=${toInput(from + 1)} value=${until} onInput=${(e) => setUntil(e.target.value)} /><//></div>
    <button class="button" onClick=${() => act('vacation.start', { start: from, end: fromInput(until) })}>${tr('Start vacation mode')}</button>`;
}

// ---------- reminders ----------
function Reminders() {
  const { phones } = app.s.me;
  const borrowed = app.s.me.id !== app.s.me.realId;
  return html`
    <${Field} label=${tr('Daily reminder')} hint=${tr('Tells you what is on today\'s list. Leave empty for none.')}><input type="time" value=${me().remindAt ?? ''} onChange=${(e) => act('member.update', { remindAt: e.target.value || null })} /><//>
    ${borrowed ? null : phones ? html`<p class="hint">${tr(phones === 1 ? 'Reminders go to the phone or tablet where you use the Home Assistant app.' : 'Reminders go to the {n} phones and tablets where you use the Home Assistant app.', { n: phones })}</p>
      <button class="button" onClick=${async () => { if (await act('notify.test')) toast(tr('Sent to {devices}.', { devices: plural(phones, 'device') })); }}>${tr('Send a test')}</button>`
      : html`<p class="hint">${tr('You only see reminders while Dustbunny is open. To get them on your phone, sign in to the Home Assistant app there with your own account and allow notifications.')}</p>`}`;
}

// ---------- a child on a parent's device ----------
function PinForm({ removing }) {
  const [pin, setPin] = useState('');
  return html`<${SheetHead} title=${tr(app.s.me.hasPin ? 'Change PIN' : 'Set a PIN')} sub=${tr('Needed to switch from a child\'s profile back to yours.')} /><${Form} onSubmit=${async () => { if (await act('profile.pin', { pin })) { closeSheet(); toast(tr('PIN saved.')); } }}>
    <${Field} label=${tr('4 to 8 digits')}><input type="password" inputmode="numeric" autocomplete="new-password" required pattern="[0-9]{4,8}" maxlength="8" value=${pin} onInput=${(e) => setPin(e.target.value)} /><//>
    <button class="button primary wide">${tr('Save PIN')}</button>
    ${removing && html`<button type="button" class="button quiet wide" onClick=${async () => { if (await act('profile.pin', { pin: null })) closeSheet(); }}>${tr('Remove PIN')}</button>`}<//>`;
}
function SwitchBack() {
  const { s } = app;
  const [pin, setPin] = useState('');
  const back = async () => { if (await act('profile.switch', { personId: s.me.realId, pin })) { closeSheet(); go('settings'); } };
  return html`<${SheetHead} title=${tr('Back to the grown-up')} /><${Form} onSubmit=${back}>
    <${Field} label=${tr('PIN')}><input type="password" inputmode="numeric" autocomplete="off" required maxlength="8" value=${pin} onInput=${(e) => setPin(e.target.value)} /><//>
    <button class="button primary wide">${tr('Switch back')}</button><//>`;
}
const goBack = async () => {
  if (app.s.me.hasPin) openSheet(SwitchBack);
  else if (await act('profile.switch', { personId: app.s.me.realId })) go('settings');
};

export function Settings({ focus }) {
  const { s } = app;
  const page = useRef();
  const adult = isAdult();
  const borrowed = s.me.id !== s.me.realId;
  useEffect(() => { if (focus) page.current.querySelector(`#${CSS.escape(focus)}`)?.scrollIntoView(); }, [focus]);
  const kids = s.members.filter((m) => m.role === 'child');
  return html`<div class="page narrow" ref=${page}>
    <header class="page-head"><h1>${tr('Settings')}</h1></header>
    ${borrowed && html`<section class="card settings borrowed"><p>${tr('This device is showing {name}\'s profile.', { name: me().name })}</p><button class="button primary" onClick=${goBack}>${tr('Switch back')}</button></section>`}
    ${(s.homes.length > 1 || adult) && html`<${Section} title=${tr('Homes')}><ul class="rows">${s.homes.map((h) => html`<li key=${h.id}><button class="row" aria-pressed=${h.id === s.home.id} onClick=${() => switchHome(h.id)}><span class="room-emoji">${h.emoji}</span><strong>${h.name}</strong>${h.id === s.home.id && html`<span class="tag">${tr('You are here')}</span>`}</button></li>`)}</ul>
      ${adult && html`<div class="actions"><button class="button" onClick=${() => openSheet(HomeForm, {})}>${tr('Edit {name}', { name: s.home.name })}</button>${!borrowed && html`<button class="button" onClick=${() => openSheet(HomeForm, { create: true })}>${tr('Add a home')}</button>`}</div>`}<//>`}
    <${Section} title=${tr('People')} id="people"><ul class="rows">${s.members.map((m) => html`<li key=${m.id}><button class="row" disabled=${!adult && m.id !== s.me.id} onClick=${() => openSheet(PersonForm, { id: m.id })}><${Avatar} id=${m.id} size=${34} title=${false} />
        <span><strong>${m.name}</strong><span class="task-meta">${cap([m.id === s.me.id && tr('you'), tr(m.role), m.needsApproval && tr('work is checked'), adult && !m.userId && tr('no account')].filter(Boolean).join(', '))}</span></span></button>
        ${adult && !borrowed && m.role === 'child' && html`<button class="button small" onClick=${async () => { if (await act('profile.switch', { personId: m.id })) go('today'); }}>${tr('Use as {name}', { name: m.name })}</button>`}</li>`)}</ul>
      ${adult && html`<div class="actions"><button class="button" onClick=${() => openSheet(AddPerson)}>${tr('Add someone')}</button>
        ${!borrowed && kids.length > 0 && html`<button class="button" onClick=${() => openSheet(PinForm, { removing: s.me.hasPin })}>${tr(s.me.hasPin ? 'Change PIN' : 'Set a PIN')}</button>`}</div>`}<//>
    ${adult && html`<${Section} title=${tr('How much do you want to clean?')}><${BalanceHint} /><${Availability} personId=${s.me.id} />
        ${s.members.length > 1 && html`<p class="hint">${tr('Tap someone under People to set theirs.')}</p>`}
        <button class="button" onClick=${async () => { if (await act('plan.refresh')) toast(tr('Today\'s list is fresh.')); }}>${tr('Plan today again')}</button><//>
      <${Section} title=${tr('Vacation mode')}><${Vacation} /><//>`}
    <${Section} title=${tr('Reminders')}><${Reminders} /><//>
  </div>`;
}
