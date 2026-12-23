// The panels that slide up: a chore, editing chores and rooms, and adding rooms.
import { html, useState } from '../vendor/preact-htm.js';
import { app, act, closeSheet, openSheet, finish, isAdult, person, roomOf, taskById, toast, go } from '../store.js';
import { Avatar, Bar, Choices, Danger, Effort, Field, Form, Group, PeoplePicker, Segmented, SheetHead, Stepper, Toggle, mayDo } from '../ui.js';
import { NTHS, UNITS, cap, dueText, everyText, fromInput, level, levelText, longDate, monthsIn, plural, relativeDay, splitInterval, toInput, tr, weekday, weekdayName } from '../format.js';
import { inMonths, nextDays, usualDay } from '../fixed.js';
import { ROOM_EMOJI as KIND_EMOJI, kindFor, roomKinds, starters } from '../suggestions.js';
import { proposals } from '../rooms-from-ha.js';

// ---------- one chore ----------
export function TaskSheet({ id, row }) {
  const task = taskById(id);
  const { today, members } = app.s;
  const adult = isAdult();
  const [who, setWho] = useState(row?.personId ?? (adult && task?.next ? task.next : app.s.me.id));
  const [day, setDay] = useState(today);
  const planned = row && row.day >= today;
  const [planDay, setPlanDay] = useState(planned ? row.day : today);
  const [planWho, setPlanWho] = useState(row?.personId ?? app.s.me.id);
  const [time, setTime] = useState(row?.time ?? '');
  if (!task) return html`<${SheetHead} title=${tr('This task is gone')} />`;

  const allowed = members.filter((m) => task.eligible.includes(m.id));
  const done = async () => { if (await finish(task, { personId: who, day })) closeSheet(); };
  const plan = async () => {
    const args = { id, day: planDay, from: planned ? row.day : null, time: time || null, ...(adult ? { personId: planWho } : {}) };
    if (await act('plan.set', args)) {
      closeSheet();
      toast(tr(time ? '{task}: planned for {day} at {time}.' : '{task}: planned for {day}.', { task: task.name, day: relativeDay(planDay, today), time }));
    }
  };
  const unplan = async () => { if (await act('plan.remove', { id, day: row.day })) closeSheet(); };

  const finished = task.once && (task.lastDone != null || task.pendingDay != null);

  return html`<${SheetHead} title=${task.name} sub=${`${roomOf(task).emoji} ${roomOf(task).name}`} />
    <div class="task-facts">
      ${!task.once && html`<div class="facts-bar"><${Bar} clean=${task.clean} /><span class=${`clean-word ${level(task.clean)}`}>${levelText(task.clean)}</span></div>`}
      <dl>
        <div><dt>${tr('When')}</dt><dd>${app.s.home.paused ? tr('Paused for vacation') : finished && task.pendingDay == null ? tr('Done') : cap(dueText(task))}</dd></div>
        <div><dt>${tr('How often')}</dt><dd>${everyText(task)}</dd></div>
        <div><dt>${tr('Effort')}</dt><dd><${Effort} n=${task.effort} /></dd></div>
        ${(!task.once || finished) && html`<div><dt>${tr('Last done')}</dt><dd>${task.lastDone == null ? tr('Not yet') : cap(tr('{day} by {person}', { day: relativeDay(task.lastDone, today), person: person(task.lastBy).name }))}</dd></div>`}
        ${members.length > 1 && html`<div><dt>${tr(task.rotate ? 'Taking turns' : 'Who')}</dt><dd class="avatars">${allowed.map((m) => html`<${Avatar} id=${m.id} size=${24} />`)}
          ${task.next && html`<span>${tr('Next: {person}', { person: person(task.next).name })}</span>`}</dd></div>`}
      </dl>
      ${task.notes && html`<p class="notes">${task.notes}</p>`}
    </div>
    ${finished ? null : mayDo(task) ? html`
      ${adult && members.length > 1 && html`<${Group} label=${tr('Done by')}><div class="people">${members.map((m) => html`<button type="button" class="chip" aria-pressed=${who === m.id}
        onClick=${() => setWho(m.id)}><${Avatar} id=${m.id} size=${22} title=${false} />${m.name}</button>`)}</div><//>`}
      ${adult && html`<${Field} label=${tr('Done on')}><input type="date" value=${toInput(day)} max=${toInput(today)} min=${toInput(today - 60)} onInput=${(e) => setDay(fromInput(e.target.value) ?? today)} /><//>`}
      <button class="button primary wide" onClick=${done}>${tr('Mark done, +{points}', { points: plural(task.effort, 'point') })}</button>
      <details class="more" open=${!!planned && row.day > today}><summary>${tr(planned ? 'Move it or set a reminder' : 'Plan it for a day')}</summary>
        <div class="pair"><${Field} label=${tr('Day')}><input type="date" value=${toInput(planDay)} min=${toInput(today)} max=${toInput(today + 365)} onInput=${(e) => setPlanDay(fromInput(e.target.value) ?? today)} /><//>
          <${Field} label=${tr('Remind at (optional)')}><input type="time" value=${time} onInput=${(e) => setTime(e.target.value)} /><//></div>
        ${adult && members.length > 1 && html`<${Field} label=${tr('For')}><select value=${planWho} onChange=${(e) => setPlanWho(Number(e.target.value))}>${members.map((m) => html`<option value=${m.id}>${m.name}</option>`)}</select><//>`}
        <div class="actions"><button class="button" onClick=${plan}>${tr('Save plan')}</button>
          ${planned && (row.manual || row.day === today) && (adult || row.personId === app.s.me.id) && html`<button class="button quiet" onClick=${unplan}>${tr(row.day === today ? 'Skip today' : 'Remove from this day')}</button>`}</div>
      </details>` : html`<p class="hint">${tr('This chore is for {people}.', { people: allowed.map((m) => m.name).join(tr(' or ')) })}</p>`}
    ${adult && html`<button class="button quiet wide" onClick=${() => openSheet(TaskForm, { roomId: task.roomId, id })}>${tr('Edit task')}</button>`}`;
}

// ---------- editing a chore ----------
function Interval({ value, onChange }) {
  const start = splitInterval(value);
  const [n, setN] = useState(start.count);
  const [unit, setUnit] = useState(start.unit);
  const set = (count, name) => {
    const size = UNITS.find(([u]) => u === name)[1];
    const fits = Math.min(count, Math.floor(730 / size));
    setN(fits);
    setUnit(name);
    onChange(fits * size);
  };
  return html`<${Group} label=${tr('Every:')}><div class="interval"><${Stepper} label=${tr('Number')} value=${n} min=${1} max=${99} onChange=${(v) => set(v, unit)} />
    <${Segmented} label=${tr('Unit')} options=${UNITS.map(([u]) => [u, tr(n === 1 ? u : `${u}s`)])} value=${unit} onChange=${(u) => set(n, u)} /></div><//>`;
}

const REPEATS = [['once', 'Once'], ['after', 'Interval'], ['week', 'Weekday'], ['month', 'Monthly']];
/** How often: once, some days after the last time, or on a fixed day. */
function Repeat({ t, old, onChange }) {
  const { today } = app.s;
  const lastDone = old?.lastDone ?? null;
  const mode = t.once ? 'once' : t.weekday == null ? 'after' : t.nth == null ? 'week' : 'month';
  // Any change to the rhythm proposes a next time that fits it.
  const set = (patch) => {
    const next = { once: false, every: t.every, weekday: t.weekday, nth: t.nth, ...patch };
    onChange({ ...next, start: next.weekday == null ? null : usualDay(next, today, lastDone) });
  };
  const choose = (to) => {
    if (to === mode) return;
    const on = t.weekday ?? weekday(today);
    if (to === 'once') return onChange({ once: true, weekday: null, nth: null, start: null });
    if (to === 'after') set({ weekday: null, nth: null, every: Math.max(1, t.nth == null ? t.every : monthsIn(t.every) * 30) });
    else if (to === 'week') set({ weekday: on, nth: null, every: Math.min(52, Math.max(1, Math.round(t.every / 7))) * 7 });
    else set({ weekday: on, nth: t.nth ?? 1, every: inMonths(Math.min(24, monthsIn(t.every))) });
  };
  const months = monthsIn(t.every);
  const weeks = Math.max(1, Math.round(t.every / 7));
  const days = t.weekday == null ? [] : nextDays(t, today, lastDone);
  // Until something changes, the day it is planned for now stays.
  const now = old && t.start === old.start && t.weekday === old.weekday && t.nth === old.nth && t.every === old.every;
  const value = now ? (old.dueIn >= 0 ? today + old.dueIn : -1) : t.start;
  return html`<${Group} label=${tr('How often?')} hint=${tr(mode === 'once' ? 'It leaves the list once it is done.' : mode === 'after' ? 'Counted from the last time it was done.' : 'On a fixed day, also if it was done a bit early or late.')}><${Segmented} label=${tr('How often?')} options=${REPEATS.map(([v, name]) => [v, tr(name)])} value=${mode} onChange=${choose} /><//>
    ${mode === 'once' ? html`
      <${Group} label=${tr('When')} hint=${tr(t.start == null ? 'It goes on the list on the first day with room for it.' : 'Planned for that day, even if it is a day off.')}><${Segmented} label=${tr('When')} options=${[[false, tr('When it fits')], [true, tr('On a day')]]} value=${t.start != null} onChange=${(on) => onChange({ start: on ? today : null })} /><//>
      ${t.start != null && html`<${Field} label=${tr('Day')}><input type="date" required value=${toInput(t.start)} min=${toInput(Math.min(today, t.start))} max=${toInput(today + 730)} onInput=${(e) => onChange({ start: fromInput(e.target.value) ?? today })} /><//>`}`
    : mode === 'after' ? html`<${Interval} value=${t.every} onChange=${(every) => set({ every })} />` : html`
      <div class="pair">
        ${mode === 'month' && html`<${Field} label=${tr('Which one')}><select value=${t.nth} onChange=${(e) => set({ nth: Number(e.target.value) })}>${NTHS.map(([n, name]) => html`<option value=${n}>${cap(tr(name))}</option>`)}</select><//>`}
        <${Field} label=${tr('Weekday')}><select value=${t.weekday} onChange=${(e) => set({ weekday: Number(e.target.value) })}>${[0, 1, 2, 3, 4, 5, 6].map((i) => html`<option value=${i}>${cap(weekdayName(i))}</option>`)}</select><//>
        ${mode === 'month' ? html`<${Group} label=${tr('Every so many months')}><${Stepper} label=${tr('Number')} value=${months} min=${1} max=${24} onChange=${(n) => set({ every: inMonths(n) })} /><//>`
          : html`<${Group} label=${tr('Every so many weeks')}><${Stepper} label=${tr('Number')} value=${weeks} min=${1} max=${52} onChange=${(n) => set({ every: n * 7 })} /><//>`}
      </div>
      <${Field} label=${tr('Next time')} hint=${`${everyText(t)}.`}><select value=${value} onChange=${(e) => onChange({ start: Number(e.target.value) })}>
        ${!days.includes(value) && html`<option value=${value}>${cap(value < 0 ? dueText(old) : longDate(value))}</option>`}
        ${days.map((day) => html`<option value=${day}>${cap(longDate(day))}</option>`)}</select><//>`}`;
}
const EFFORTS = [[1, 'Quick, 1'], [2, 'Medium, 2'], [3, 'Big, 3']];

export function TaskForm({ roomId, id, once = false }) {
  const old = id ? taskById(id) : null;
  const [t, setT] = useState(() => ({
    name: old?.name ?? '', effort: old?.effort ?? 1, every: old?.every ?? 7, weekday: old?.weekday ?? null, nth: old?.nth ?? null, start: old?.start ?? null, once: old?.once ?? once, allowed: old?.allowed ?? [],
    rotate: old?.rotate ?? false, notes: old?.notes ?? '', roomId: old?.roomId ?? roomId,
  }));
  const set = (patch) => setT((prev) => ({ ...prev, ...patch }));
  if (id && !old) return html`<${SheetHead} title=${tr('This task is gone')} />`;
  const owned = app.s.rooms.find((r) => r.id === t.roomId)?.owners.length > 0;
  return html`<${SheetHead} title=${tr(old ? 'Edit task' : once ? 'One-time task' : 'New task')} />
    <${Form} onSubmit=${async () => { if (await act('tasks.save', { id, ...t })) closeSheet(); }}>
      <${Field} label=${tr('What needs doing?')}><input required maxlength="60" value=${t.name} onInput=${(e) => set({ name: e.target.value })} placeholder=${tr('Wipe the windowsills')} /><//>
      <${Group} label=${tr('Effort')} hint=${tr('It earns the same number of points.')}><${Segmented} label=${tr('Effort')} options=${EFFORTS.map(([v, name]) => [v, tr(name)])} value=${t.effort} onChange=${(effort) => set({ effort })} /><//>
      <${Repeat} t=${t} old=${old} onChange=${set} />
      ${old && app.s.rooms.length > 1 && html`<${Field} label=${tr('Room')}><select value=${t.roomId} onChange=${(e) => set({ roomId: Number(e.target.value) })}>${app.s.rooms.map((r) => html`<option value=${r.id}>${r.name}</option>`)}</select><//>`}
      ${app.s.members.length > 1 && html`
        <${PeoplePicker} label=${tr('Who can do this?')} hint=${`${tr('It is never planned for anyone else.')}${owned ? ` ${tr('Here, "Everyone" means the people this room belongs to.')}` : ''}`} value=${t.allowed} onChange=${(allowed) => set({ allowed })} />
        ${!t.once && html`<${Toggle} label=${tr('Take turns')} hint=${tr('Once someone has done it, the next person is up.')} checked=${t.rotate} onChange=${(rotate) => set({ rotate })} />`}`}
      <${Field} label=${tr('Notes (optional)')}><textarea maxlength="500" rows="2" value=${t.notes} onInput=${(e) => set({ notes: e.target.value })}></textarea><//>
      <button class="button primary wide">${tr(old ? 'Save' : 'Add task')}</button>
      ${old && html`<${Danger} confirm=${tr('Tap again to delete')} onConfirm=${async () => { if (await act('task.delete', { id })) closeSheet(); }}>${tr('Delete task')}<//>`}
    <//>`;
}

/** Suggestions with tick boxes, for new rooms and for adding to an existing one. */
function Suggestions({ tasks, picked, onChange }) {
  const toggle = (name) => onChange(picked.includes(name) ? picked.filter((p) => p !== name) : [...picked, name]);
  return html`<ul class="suggestions">${tasks.map((t) => html`<li key=${t.name}><label><input type="checkbox" checked=${picked.includes(t.name)} onChange=${() => toggle(t.name)} />
    <span><span class="task-name">${t.name}</span><span class="task-meta">${everyText(t)}</span></span><${Effort} n=${t.effort} /></label></li>`)}</ul>`;
}

export function AddTasks({ roomId }) {
  const room = app.s.rooms.find((r) => r.id === roomId);
  const have = new Set(app.s.tasks.filter((t) => t.roomId === roomId && !t.once).map((t) => t.name.toLowerCase()));
  const [kind, setKind] = useState(() => kindFor(room).id);
  const [picked, setPicked] = useState([]);
  const tasks = roomKinds().find((k) => k.id === kind).tasks.filter((t) => !have.has(t.name.toLowerCase()));
  const chosen = tasks.filter((t) => picked.includes(t.name));
  return html`<${SheetHead} title=${tr('Add tasks')} sub=${`${room.emoji} ${room.name}`} />
    <div class="pair"><button class="button" onClick=${() => openSheet(TaskForm, { roomId })}>${tr('Write your own task')}</button>
      <button class="button" onClick=${() => openSheet(TaskForm, { roomId, once: true })}>${tr('One-time task')}</button></div>
    <${Field} label=${tr('Or pick from ideas for')}><select value=${kind} onChange=${(e) => { setKind(e.target.value); setPicked([]); }}>${roomKinds().map((k) => html`<option value=${k.id}>${k.name}</option>`)}</select><//>
    ${tasks.length ? html`<${Suggestions} tasks=${tasks} picked=${picked} onChange=${setPicked} />` : html`<p class="hint">${tr('You have all of these already.')}</p>`}
    <div class="sheet-foot"><button class="button primary wide" disabled=${!chosen.length} onClick=${async () => { if (await act('tasks.save', { roomId, tasks: chosen })) closeSheet(); }}>
      ${chosen.length ? tr('Add {tasks}', { tasks: plural(chosen.length, 'task') }) : tr('Pick some tasks')}</button></div>`;
}

// ---------- rooms ----------
const CONDITIONS = [['clean', 'Spotless'], ['ok', 'It\'s OK'], ['dirty', 'Dusty']];
const ROOM_EMOJI = [...new Set([...KIND_EMOJI, '🎮', '📚', '🏋️', '🍷', '👶'])];

export const Condition = ({ value, onChange }) => html`<${Group} label=${tr('How is it looking right now?')}><${Segmented} label=${tr('Condition')} options=${CONDITIONS.map(([v, name]) => [v, tr(name)])} value=${value} onChange=${onChange} /><//>`;

/** Rooms to choose from, by floor. `pressed` says which are ticked, where several can be. */
export const RoomGrid = ({ groups, onPick, pressed }) => html`${groups.map((g) => html`<section class="kind-group" key=${g.id}>
  ${g.name && html`<h2 class="list-title">${g.name}</h2>`}
  <div class="kind-grid">${g.rooms.map((r) => html`<button type="button" key=${r.id} aria-pressed=${pressed?.(r)} onClick=${() => onPick(r)}><span>${r.kind.emoji}</span>${r.name}</button>`)}</div></section>`)}`;

export function AddRoom() {
  const [r, setR] = useState(null); // null: choosing
  const set = (patch) => setR((prev) => ({ ...prev, ...patch }));
  const kinds = roomKinds();
  const asKind = (kind) => ({ kind: kind.id, emoji: kind.emoji, picked: starters(kind).map((t) => t.name) });
  const choose = ({ name, areaId, kind }) => setR({ name, areaId, condition: 'ok', owners: [], ...asKind(kind) });
  if (!r) {
    const { fromAreas, groups } = proposals();
    return html`<${SheetHead} title=${tr('Add a room')} />
      ${fromAreas && html`<p class="hint">${tr(groups.length ? 'These areas in Home Assistant are not in Dustbunny yet.' : 'All your areas in Home Assistant are in Dustbunny already.')}</p>`}
      <${RoomGrid} groups=${groups} onPick=${choose} />
      <button type="button" class="button wide" onClick=${() => choose({ name: '', areaId: null, kind: kinds.find((k) => k.id === 'other') })}>${tr('Something else')}</button>`;
  }
  const { tasks } = kinds.find((k) => k.id === r.kind);
  const save = async () => {
    const { name, emoji, areaId, condition, owners, picked } = r;
    const result = await act('rooms.add', { name, emoji, areaId, condition, owners, tasks: tasks.filter((t) => picked.includes(t.name)) });
    if (result) {
      closeSheet();
      go(`room/${result.roomId}`);
    }
  };
  return html`<${SheetHead} title=${tr('Add a room')} /><${Form} onSubmit=${save}>
    <${Field} label=${tr('Name')}><input required maxlength="40" value=${r.name} onInput=${(e) => set({ name: e.target.value })} /><//>
    <${Field} label=${tr('Kind of room')} hint=${tr('For the suggested tasks below.')}><select value=${r.kind} onChange=${(e) => set(asKind(kinds.find((k) => k.id === e.target.value)))}>${kinds.map((k) => html`<option value=${k.id}>${k.name}</option>`)}</select><//>
    <${Group} label=${tr('Picture')}><${Choices} label=${tr('Picture')} options=${ROOM_EMOJI} value=${r.emoji} onChange=${(emoji) => set({ emoji })} /><//>
    <${Condition} value=${r.condition} onChange=${(condition) => set({ condition })} />
    ${app.s.members.length > 1 && html`<${PeoplePicker} label=${tr('Whose room is it?')} hint=${tr('Its chores go to these people.')} value=${r.owners} onChange=${(owners) => set({ owners })} />`}
    <${Group} label=${tr('Tasks')}><${Suggestions} tasks=${tasks} picked=${r.picked} onChange=${(picked) => set({ picked })} /><//>
    <div class="sheet-foot"><button class="button primary wide">${tr('Add room')}</button></div><//>`;
}

export function RoomForm({ id }) {
  const room = app.s.rooms.find((r) => r.id === id);
  const [r, setR] = useState(room);
  const set = (patch) => setR((prev) => ({ ...prev, ...patch }));
  if (!room) return html`<${SheetHead} title=${tr('This room is gone')} />`;
  const count = app.s.tasks.filter((t) => t.roomId === id).length;
  const remove = async () => {
    if (await act('room.delete', { id })) {
      closeSheet();
      go('rooms');
    }
  };
  return html`<${SheetHead} title=${tr('Edit room')} /><${Form} onSubmit=${async () => { if (await act('room.update', { id, name: r.name, emoji: r.emoji, owners: r.owners })) closeSheet(); }}>
    <${Field} label=${tr('Name')}><input required maxlength="40" value=${r.name} onInput=${(e) => set({ name: e.target.value })} /><//>
    <${Group} label=${tr('Picture')}><${Choices} label=${tr('Picture')} options=${ROOM_EMOJI} value=${r.emoji} onChange=${(emoji) => set({ emoji })} /><//>
    ${app.s.members.length > 1 && html`<${PeoplePicker} label=${tr('Whose room is it?')} hint=${tr('Its chores go to these people.')} value=${r.owners} onChange=${(owners) => set({ owners })} />`}
    <button class="button primary wide">${tr('Save')}</button>
    <${Danger} confirm=${tr('Tap again to delete the room and {tasks}', { tasks: plural(count, 'task') })} onConfirm=${remove}>${tr('Delete room')}<//>
  <//>`;
}

// ---------- just one thing ----------
/** For days when the list is too much: one chore at a time, easiest first. */
export function OneThing() {
  const [skipped, setSkipped] = useState([]);
  const { s } = app;
  const mine = new Set(s.schedule.filter((r) => r.day === s.today && r.personId === s.me.id).map((r) => r.taskId));
  const open = s.tasks
    .filter((t) => t.eligible.includes(s.me.id) && t.pendingDay == null && t.lastDone !== s.today && (!t.rotate || t.next === s.me.id))
    .sort((a, b) => mine.has(b.id) - mine.has(a.id) || a.effort - b.effort || b.ratio - a.ratio);
  const task = open.find((t) => !skipped.includes(t.id)) ?? open[0];
  if (!task) return html`<${SheetHead} title=${tr('Nothing left')} /><p>${tr('Every chore you can do is done. Put your feet up.')}</p>`;
  const skip = () => setSkipped(skipped.length >= open.length - 1 ? [task.id] : [...skipped, task.id]);
  return html`<${SheetHead} title=${tr('Just do this one')} />
    <div class="one-thing"><span class="one-emoji">${roomOf(task).emoji}</span><h3>${task.name}</h3><p>${roomOf(task).name}, ${dueText(task)}</p><${Effort} n=${task.effort} />
      ${task.notes && html`<p class="notes">${task.notes}</p>`}</div>
    <button class="button primary wide" onClick=${async () => { if (await finish(task)) closeSheet(); }}>${tr('Done')}</button>
    ${open.length > 1 && html`<button class="button quiet wide" onClick=${skip}>${tr('Show me another')}</button>`}`;
}
