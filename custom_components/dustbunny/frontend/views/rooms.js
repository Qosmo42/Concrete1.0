import { html, useState } from '../vendor/preact-htm.js';
import { app, isAdult, openSheet, link } from '../store.js';
import { Avatar, CleanMeter, Empty, Icon, TaskRow } from '../ui.js';
import { level, plural, tr } from '../format.js';
import { AddRoom, AddTasks, RoomForm } from './sheets.js';

const SORTS = {
  dirty: ['Dirtiest first', (a, b) => (a.clean ?? 2) - (b.clean ?? 2)],
  clean: ['Cleanest first', (a, b) => (b.clean ?? -1) - (a.clean ?? -1)],
  name: ['By name', (a, b) => a.name.localeCompare(b.name)],
};
const DIRT = { '': 'Any state', due: 'Due or late', fair: 'Getting dusty', good: 'Dust-free' };
const isDue = (t) => t.dueIn <= 0 && t.pendingDay == null && !(t.once && t.lastDone != null);
const dirtMatches = (task, dirt) => (dirt === 'due' ? isDue(task) : level(task.clean) === dirt && task.dueIn > 0);

// Kept outside the component, so filters survive a visit to a room.
let saved = { text: '', mine: false, effort: 0, dirt: '', sort: 'dirty' };

export function Rooms() {
  const { s } = app;
  const [f, setF] = useState(saved);
  const set = (patch) => { saved = { ...f, ...patch }; setF(saved); };
  const query = f.text.trim().toLowerCase();
  const tasks = s.tasks.filter((t) => !f.mine || t.eligible.includes(s.me.id));
  const searching = query || f.effort || f.dirt;
  const found = tasks.filter((t) =>
    (!query || t.name.toLowerCase().includes(query) || s.rooms.find((r) => r.id === t.roomId).name.toLowerCase().includes(query))
    && (!f.effort || t.effort === f.effort) && (!f.dirt || dirtMatches(t, f.dirt))).sort(SORTS[f.sort][1]);
  const cards = s.rooms.map((r) => {
    const own = tasks.filter((t) => t.roomId === r.id);
    const lasting = own.filter((t) => !t.once); // one for once says nothing about how clean it is
    const weight = lasting.reduce((n, t) => n + t.effort, 0);
    return { ...r, count: own.length, due: own.filter(isDue).length, clean: weight ? lasting.reduce((n, t) => n + t.clean * t.effort, 0) / weight : null };
  }).filter((r) => !f.mine || r.count).sort(SORTS[f.sort][1]);

  return html`<div class="page">
    <header class="page-head"><div><p class="eyebrow">${s.home.emoji} ${s.home.name}</p><h1>${tr('Rooms')}</h1></div>
      ${isAdult() && html`<button class="button primary" onClick=${() => openSheet(AddRoom)}><${Icon} name="plus" size=${18} />${tr('Add room')}</button>`}</header>
    ${!s.rooms.length ? html`<${Empty} title=${tr('No rooms yet')} mood="cheeky"><p>${tr(isAdult() ? 'Add your first room and pick its chores from a list.' : 'An adult can add the rooms.')}</p><//>` : html`
      <div class="filters">
        <label class="search"><${Icon} name="search" size=${18} /><span class="sr">${tr('Search tasks')}</span><input type="search" placeholder=${tr('Search tasks')} value=${f.text} onInput=${(e) => set({ text: e.target.value })} /></label>
        <button class="chip" aria-pressed=${f.mine} onClick=${() => set({ mine: !f.mine })}>${tr('My tasks')}</button>
        <label><span class="sr">${tr('Effort')}</span><select value=${f.effort} onChange=${(e) => set({ effort: Number(e.target.value) })}><option value="0">${tr('Any effort')}</option><option value="1">${tr('Quick (1)')}</option><option value="2">${tr('Medium (2)')}</option><option value="3">${tr('Big (3)')}</option></select></label>
        <label><span class="sr">${tr('State')}</span><select value=${f.dirt} onChange=${(e) => set({ dirt: e.target.value })}>${Object.entries(DIRT).map(([v, name]) => html`<option value=${v}>${tr(name)}</option>`)}</select></label>
        <label><span class="sr">${tr('Sort')}</span><select value=${f.sort} onChange=${(e) => set({ sort: e.target.value })}>${Object.entries(SORTS).map(([v, [name]]) => html`<option value=${v}>${tr(name)}</option>`)}</select></label>
      </div>
      ${searching ? html`<h2 class="list-title">${tr('{tasks} found', { tasks: plural(found.length, 'task') })} <button class="link" onClick=${() => set({ text: '', effort: 0, dirt: '' })}>${tr('Clear filters')}</button></h2>
        ${found.length > 0 && html`<ul class="tasks card">${found.map((t) => html`<${TaskRow} key=${t.id} task=${t} />`)}</ul>`}`
      : html`<ul class="room-grid">${cards.map((r) => html`<li key=${r.id}><a class="room-card card" href=${link(`room/${r.id}`)}>
        <span class="room-emoji">${r.emoji}</span><span class="room-text"><strong>${r.name}</strong><span class="task-meta">${plural(r.count, 'task')}${r.due ? `, ${tr('{n} due', { n: r.due })}` : ''}</span></span>
        <span class="avatars">${r.owners.map((id) => html`<${Avatar} id=${id} size=${24} />`)}</span>${(r.clean != null || !r.count) && html`<${CleanMeter} clean=${r.clean} />`}</a></li>`)}</ul>
        ${!cards.length && html`<p class="hint">${tr('None of the rooms have tasks for you.')}</p>`}`}`}
  </div>`;
}

export function Room({ id }) {
  const room = app.s.rooms.find((r) => r.id === id);
  if (!room) return html`<div class="page"><${Empty} title=${tr('This room is gone')} mood="cheeky"><a class="button" href=${link('rooms')}>${tr('All rooms')}</a><//></div>`;
  const tasks = app.s.tasks.filter((t) => t.roomId === id).sort((a, b) => a.clean - b.clean || a.name.localeCompare(b.name));
  return html`<div class="page">
    <header class="page-head"><div><a class="eyebrow back" href=${link('rooms')}><${Icon} name="back" size=${16} />${tr('Rooms')}</a><h1>${room.emoji} ${room.name}</h1></div>
      ${isAdult() && html`<span class="actions"><button class="icon-button" aria-label=${tr('Edit room')} title=${tr('Edit room')} onClick=${() => openSheet(RoomForm, { id })}><${Icon} name="edit" /></button>
        <button class="button primary" onClick=${() => openSheet(AddTasks, { roomId: id })}><${Icon} name="plus" size=${18} />${tr('Add tasks')}</button></span>`}</header>
    ${(room.clean != null || !tasks.length || room.owners.length > 0) && html`<div class="room-hero card">${(room.clean != null || !tasks.length) && html`<${CleanMeter} clean=${room.clean} />`}
      ${room.owners.length > 0 && html`<span class="avatars">${room.owners.map((o) => html`<${Avatar} id=${o} size=${26} />`)}<span class="task-meta">${tr('Their room')}</span></span>`}</div>`}
    ${tasks.length ? html`<ul class="tasks card">${tasks.map((t) => html`<${TaskRow} key=${t.id} task=${t} showRoom=${false} />`)}</ul>`
      : html`<${Empty} title=${tr('No tasks in here yet')} mood="cheeky"><p>${tr(isAdult() ? 'Pick a few from the ideas, or write your own.' : 'Nothing to do here.')}</p><//>`}
  </div>`;
}
