// Shared building blocks.
import { html, useState, useEffect, useRef } from './vendor/preact-htm.js';
import { app, act, closeSheet, dismiss, openSheet, person, roomOf, finish, isAdult, doneOn } from './store.js';
import { cap, dueText, level, levelText, tr } from './format.js';
import { TaskSheet } from './views/sheets.js';

const PATHS = {
  today: 'M8 3v3M16 3v3M4.5 9.5h15M6 5h12a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 6 5ZM9 14.5l2.2 2.2 4-4.2',
  rooms: 'M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-5.5h4V20',
  household: 'M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4c0 3 1 5 3.4 5M17 6h3c0 3-1 5-3.4 5M12 14v3M8.5 20h7M10 20c0-2 .6-3 2-3s2 1 2 3',
  settings: 'M4 7h9M17.2 7H20M4 17h3M11.2 17H20M15 4.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4ZM9 14.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4Z',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  back: 'm14.5 5-7 7 7 7',
  next: 'm9.5 5 7 7-7 7',
  search: 'M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12ZM15 15l5 5',
  edit: 'M5 19h3.5L19 8.5 15.5 5 5 15.5V19Z',
  turn: 'M5 10a7 7 0 0 1 12.5-3L19 8.5M19 4.5v4h-4M19 14a7 7 0 0 1-12.5 3L5 15.5M5 19.5v-4h4',
  clock: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16ZM12 8v4.5l3 2',
  menu: 'M4 7h16M4 12h16M4 17h16',
};
export const Icon = ({ name, size = 22 }) => html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true"><path d=${PATHS[name]} /></svg>`;

/** The dust bunny. mood: 'happy' in a clean home, 'cheeky' where dust gathers. */
export const Bunny = ({ size = 48, mood = 'happy' }) => html`
  <svg class="bunny" width=${size} height=${size} viewBox="0 0 64 64" aria-hidden="true">
    <path class="fur" d="M23 27C15 18 14 5 19 4s10 9 10 21ZM41 27c8-9 9-22 4-23s-10 9-10 21Z" />
    <path class="inner" d="M23.5 22c-3.5-5-5-12-3.5-13s5 5 5.5 12ZM40.5 22c3.5-5 5-12 3.5-13s-5 5-5.5 12Z" />
    <path class="fur" d="M32 20c4-2 7 0 8 2 4-1 8 2 8 6 4 1 6 5 4 9 3 3 2 8-2 9 0 4-4 7-8 6-2 4-7 4-10 2-3 2-8 2-10-2-4 1-8-2-8-6-4-1-5-6-2-9-2-4 0-8 4-9 0-4 4-7 8-6 1-2 4-4 8-2Z" />
    <circle class="eye" cx="25" cy="37" r="2.6" /><circle class="eye" cx="39" cy="37" r="2.6" />
    <ellipse class="cheek" cx="20.5" cy="42.5" rx="3" ry="2" /><ellipse class="cheek" cx="43.5" cy="42.5" rx="3" ry="2" />
    <path class="mouth" d=${mood === 'happy' ? 'M28 42c1 3 7 3 8 0' : 'M28 43c2 1.5 5 1 8-1'} />
  </svg>`;

export const Avatar = ({ id, size = 28, title = true }) => {
  const p = person(id);
  const style = { '--c': p.color, width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.55}px` };
  return title
    ? html`<span class="avatar" style=${style} role="img" aria-label=${p.name} title=${p.name}>${p.emoji}</span>`
    : html`<span class="avatar" style=${style} aria-hidden="true">${p.emoji}</span>`;
};

export const Effort = ({ n }) => html`<span class="effort" role="img" aria-label=${tr('Effort {n} of 3', { n })}>${[1, 2, 3].map((i) => html`<i class=${i <= n ? 'on' : ''}></i>`)}</span>`;

export const Bar = ({ clean, label }) => html`
  <span class=${`bar ${level(clean)}`} role="meter" aria-label=${label ?? tr('Cleanliness')} aria-valuemin="0" aria-valuemax="100"
    aria-valuenow=${Math.round((clean ?? 0) * 100)} aria-valuetext=${levelText(clean)}><b style=${{ width: `${Math.max(3, (clean ?? 0) * 100)}%` }}></b></span>`;

/** A room's bar, with more dust bunnies moving in as it gets dirtier. */
export const CleanMeter = ({ clean }) => {
  const l = level(clean);
  const count = { none: 0, good: 0, fair: 1, poor: clean < 0.2 ? 3 : 2 }[l];
  return html`<span class="clean-meter"><${Bar} clean=${clean} />
    <span class=${`clean-word ${l}`}>${levelText(clean)}</span>
    <span class="lurkers" aria-hidden="true">${Array.from({ length: count }, () => html`<${Bunny} size=${24} mood="cheeky" />`)}</span></span>`;
};

export const mayDo = (task) => isAdult() || task.eligible.includes(app.s.me.id);

/** One chore. `row` is its line in the plan, when shown in a schedule. */
export function TaskRow({ task, row, showRoom = true, who = true }) {
  const [busy, setBusy] = useState(false);
  const { today } = app.s;
  const day = row?.day ?? today;
  const entry = day <= today ? doneOn(task.id, day) : null;
  const pending = entry?.status === 'pending';
  const doer = entry ? entry.personId : row?.personId ?? task.next ?? (task.eligible.length === 1 ? task.eligible[0] : null);
  const meta = [
    showRoom && roomOf(task)?.name,
    entry ? (pending ? tr('waiting for approval') : tr('done')) : day <= today && dueText(task),
    !entry && row?.time,
  ].filter(Boolean).join(', ');
  const tick = async () => {
    if (busy) return;
    setBusy(true);
    if (entry) await act('completion.remove', { id: entry.id });
    // On somebody else's line, an adult is asked who did it. On their own, it's simply them.
    else if (row && row.personId !== app.s.me.id && isAdult()) openSheet(TaskSheet, { id: task.id, row });
    else await finish(task);
    setBusy(false);
  };
  return html`<li class=${`task ${entry ? 'done' : ''} ${pending ? 'pending' : ''}`}>
    ${day <= today && html`<button class="check" onClick=${tick} disabled=${busy || (!entry && !mayDo(task))}
      aria-label=${tr(entry ? 'Undo {task}' : 'Mark {task} done', { task: task.name })}><${Icon} name=${pending ? 'clock' : 'check'} size=${20} /></button>`}
    <button class="task-main" onClick=${() => openSheet(TaskSheet, { id: task.id, row })}>
      <span class="task-name">${task.name}</span>
      <span class="task-meta">${showRoom ? meta : cap(meta)}${task.rotate && html`<span title=${tr('Takes turns')}><${Icon} name="turn" size=${14} /><span class="sr"> ${tr('Takes turns')}</span></span>`}</span>
      ${!row && !task.once && html`<${Bar} clean=${task.clean} label=${tr('{task} cleanliness', { task: task.name })} />`}
    </button>
    <${Effort} n=${task.effort} />
    ${who && app.s.members.length > 1 && (entry || doer ? html`<${Avatar} id=${doer} />` : html`<span class="avatar any" title=${tr('Anyone')} role="img" aria-label=${tr('Anyone')}>${tr('any')}</span>`)}
  </li>`;
}

// ---------- form pieces ----------
export const Field = ({ label, hint, children }) => html`<label class="field"><span class="label">${label}</span>${children}${hint && html`<span class="hint">${hint}</span>`}</label>`;
/** For groups of buttons, where a <label> would send clicks to the first one. */
export const Group = ({ label, hint, children }) => html`<div class="field" role="group" aria-label=${label}><span class="label">${label}</span>${children}${hint && html`<span class="hint">${hint}</span>`}</div>`;

export const Segmented = ({ options, value, onChange, label }) => html`<div class="segmented" role="group" aria-label=${label}>
  ${options.map(([v, text]) => html`<button type="button" key=${v} aria-pressed=${v === value} onClick=${() => onChange(v)}>${text}</button>`)}</div>`;

export const Toggle = ({ label, hint, checked, onChange }) => html`<label class="toggle"><span><span class="label">${label}</span>${hint && html`<span class="hint">${hint}</span>`}</span>
  <input type="checkbox" role="switch" checked=${checked} onChange=${(e) => onChange(e.target.checked)} /></label>`;

export const Choices = ({ options, value, onChange, label, children }) => html`<div class="choices" role="group" aria-label=${label}>
  ${options.map((o) => html`<button type="button" key=${o} aria-pressed=${o === value} aria-label=${`${label} ${o}`} onClick=${() => onChange(o)}>${children ? children(o) : o}</button>`)}</div>`;

export const FACES = ['🙂', '😎', '🤓', '🥳', '🦊', '🐻', '🐼', '🐸', '🦁', '🐙', '🦄', '🐝', '🐢', '🦉', '🌻', '🍄'];
export const COLOURS = ['#2f9e8f', '#e2725b', '#e0a526', '#6a7fdb', '#c061a8', '#5fa04e', '#4aa3d1', '#8d6e63'];
export const HOUSES = ['🏠', '🏡', '🏢', '🛖', '🏖️', '⛺', '🏰', '🚤'];

export function FacePicker({ emoji, color, onChange }) {
  return html`<${Group} label=${tr('Picture')}><${Choices} label=${tr('Picture')} options=${FACES} value=${emoji} onChange=${(e) => onChange({ emoji: e, color })} /><//>
    <${Group} label=${tr('Colour')}><${Choices} label=${tr('Colour')} options=${COLOURS} value=${color} onChange=${(c) => onChange({ emoji, color: c })}>${(c) => html`<i class="swatch" style=${{ background: c }}></i>`}<//><//>`;
}

/** Pick people. Nobody picked means everyone. */
export function PeoplePicker({ value, onChange, label, hint }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return html`<${Group} label=${label} hint=${hint}><div class="people">
    <button type="button" class="chip" aria-pressed=${!value.length} onClick=${() => onChange([])}>${tr('Everyone')}</button>
    ${app.s.members.map((m) => html`<button type="button" class="chip" key=${m.id} aria-pressed=${value.includes(m.id)} onClick=${() => toggle(m.id)}><${Avatar} id=${m.id} size=${22} title=${false} />${m.name}</button>`)}
  </div><//>`;
}

export const Stepper = ({ value, min = 0, max = 99, onChange, label }) => html`<span class="stepper" role="group" aria-label=${label}>
  <button type="button" aria-label=${tr('Less: {label}', { label })} disabled=${value <= min} onClick=${() => onChange(value - 1)}>−</button>
  <output>${value}</output>
  <button type="button" aria-label=${tr('More: {label}', { label })} disabled=${value >= max} onClick=${() => onChange(value + 1)}>+</button></span>`;

/** Asks for a second tap before something that can't be undone. */
export function Danger({ children, confirm, onConfirm }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed]);
  return html`<button type="button" class="button danger" onClick=${() => (armed ? onConfirm() : setArmed(true))}>${armed ? confirm : children}</button>`;
}

/** A form that ignores a second submit while the first is under way. */
export function Form({ onSubmit, children }) {
  const busy = useRef(false);
  const submit = async (e) => {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    try { await onSubmit(); } finally { busy.current = false; }
  };
  return html`<form onSubmit=${submit}>${children}</form>`;
}

export function Sheet() {
  const ref = useRef();
  const ours = useRef(0); // times we closed it ourselves: that event can come after it was opened again
  const { sheet } = app;
  useEffect(() => {
    const el = ref.current;
    if (sheet && !el.open) el.showModal();
    if (!sheet && el.open) { ours.current++; el.close(); }
    if (sheet) el.scrollTop = 0;
  }, [sheet?.id]);
  return html`<dialog class="sheet" ref=${ref} aria-labelledby="sheet-title" onClose=${() => (ours.current ? ours.current-- : closeSheet())}
    onMouseDown=${(e) => e.target === ref.current && closeSheet()}>
    ${sheet && html`<div class="sheet-body" key=${sheet.id}><${sheet.view} ...${sheet.props} /></div>`}</dialog>`;
}
export const SheetHead = ({ title, sub }) => html`<header class="sheet-head"><div><h2 id="sheet-title">${title}</h2>${sub && html`<p>${sub}</p>`}</div>
  <button type="button" class="icon-button" aria-label=${tr('Close')} onClick=${closeSheet}><${Icon} name="close" /></button></header>`;

export const Toasts = () => html`<div class="toasts" role="status" aria-live="polite">${app.toasts.map((t) => html`<div key=${t.id} class=${`toast ${t.bad ? 'bad' : ''}`}><span>${t.message}</span>
  ${t.action && html`<button onClick=${() => { dismiss(t.id); t.action(); }}>${t.label}</button>`}</div>`)}</div>`;

export const Empty = ({ title, children, mood }) => html`<div class="empty"><${Bunny} size=${84} mood=${mood} /><h3>${title}</h3>${children}</div>`;

/** Effort the chores ask for against effort the people offer, per week. */
export function weeklyBalance() {
  const need = app.s.tasks.filter((t) => !t.once).reduce((n, t) => n + (t.effort * 7) / t.every, 0);
  const have = app.s.members.reduce((n, m) => n + m.capacity.reduce((a, b) => a + b, 0), 0);
  return { need: Math.round(need), have };
}
