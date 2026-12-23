// App state, talking to Home Assistant, and live updates.
import { useState, useLayoutEffect } from './vendor/preact-htm.js';
import { plural, setLanguage, tr } from './i18n.js';

const watchers = new Set();
export function update(patch) {
  Object.assign(app, patch);
  for (const w of watchers) w();
}
export const app = { s: null, status: 'loading', offline: false, sheet: null, toasts: [], path: '', menu: false, areas: null, floors: null, set: update };
export function useApp() {
  const [, poke] = useState(0);
  // Not useEffect: that waits for a paint, and a fast first answer would arrive unheard.
  useLayoutEffect(() => {
    const w = () => poke((n) => n + 1);
    watchers.add(w);
    return () => watchers.delete(w);
  }, []);
  return app;
}

// ---------- pages ----------
/** Home Assistant turns clicks on these links into moves within the app. */
export const link = (path) => `/dustbunny/${path}`;
export function go(path) {
  history.pushState(null, '', link(path));
  dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
}

// ---------- state ----------
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };

let home = Number(read('dustbunny-home')) || null;
let newest = 0; // so a slow, older answer never overwrites a newer one

function accept(state, ticket) {
  if (ticket < newest) return;
  newest = ticket;
  if (state.status === 'ready' && home !== state.home.id) {
    home = state.home.id;
    write('dustbunny-home', home);
  }
  update({ s: state, status: state.status, offline: false, ...(state.status === 'ready' ? {} : { sheet: null }) });
}

// ---------- Home Assistant ----------
let hass = null;
/** A new `hass` comes with every state change: only look at what matters here. */
export function follow(next) {
  const before = hass;
  hass = next;
  if (before?.language !== next.language) {
    setLanguage(next.language);
    update({});
  }
  if (before?.areas !== next.areas || before?.floors !== next.floors) update({ areas: next.areas, floors: next.floors });
}
/** A text from the integration itself, such as why something was refused. */
async function fromBackend(category, key, gaps) {
  const localize = await hass.loadBackendTranslation(category, 'dustbunny');
  return localize(`component.dustbunny.${category}.${key}`, gaps);
}

let connection = null;
async function send(message) {
  try {
    return await connection.sendMessagePromise(message);
  } catch (err) {
    // A refusal has a message for people. Anything else means the connection is gone.
    if (err?.message && err?.code) {
      const text = err.translation_key && await fromBackend('exceptions', `${err.translation_key}.message`, err.translation_placeholders).catch(() => null);
      throw Object.assign(new Error((text || err.message).replace(/[^.!?]$/, '$&.')), { code: err.code });
    }
    throw Object.assign(new Error(tr('Can\'t reach Home Assistant. Check your connection.')), { offline: true });
  }
}

let tickets = 0;
export async function load() {
  const ticket = ++tickets;
  try {
    accept(await send({ type: 'dustbunny/state', home }), ticket);
  } catch (err) {
    update({ offline: true, status: app.s ? app.status : 'unreachable' });
  }
}

/** Run an action. Shows what went wrong and returns null, or returns the result. */
export async function act(action, args = {}, { quiet = false } = {}) {
  const ticket = ++tickets;
  try {
    const { result, state } = await send({ type: 'dustbunny/act', action, args, home });
    accept(state, Math.max(ticket, newest));
    if (action === 'profile.switch') update({ toasts: [] }); // an Undo there was for someone else
    return result;
  } catch (err) {
    if (!quiet) toast(err.message, { bad: true });
    if (err.code === 'not_found' || err.code === 'conflict') load();
    return null;
  }
}

/** An administrator says who they are in the household. */
export async function claim(who) {
  try {
    accept(await send({ type: 'dustbunny/claim', ...who }), ++tickets);
  } catch (err) {
    toast(err.message, { bad: true });
  }
}

export function switchHome(id) {
  home = id;
  write('dustbunny-home', id);
  return load();
}

// ---------- live updates ----------
let pending = null;
let stop = null; // ends listening
const lost = () => update({ offline: true });
const changed = () => {
  clearTimeout(pending);
  pending = setTimeout(load, 120);
};
async function notice({ key, placeholders }) {
  const [title, body] = await Promise.all(['title', 'body'].map((part) => fromBackend('common', `notice_${key}_${part}`, placeholders)));
  toast(`${title}: ${body}`);
}
const visible = () => { if (!document.hidden) load(); };

export function connect(conn) {
  if (connection === conn && stop) return;
  disconnect();
  connection = conn;
  // The connection repeats this by itself after it was lost.
  const subscription = conn.subscribeMessage((e) => {
    if (e.kind === 'notice') notice(e).catch(() => {});
    else changed();
  }, { type: 'dustbunny/subscribe' });
  subscription.catch(() => {});
  conn.addEventListener('ready', load);
  conn.addEventListener('disconnected', lost);
  document.addEventListener('visibilitychange', visible);
  stop = () => {
    subscription.then((unsubscribe) => unsubscribe()).catch(() => {});
    conn.removeEventListener('ready', load);
    conn.removeEventListener('disconnected', lost);
    document.removeEventListener('visibilitychange', visible);
    clearTimeout(pending);
  };
  load();
}
export function disconnect() {
  stop?.();
  stop = null;
  update({ sheet: null, toasts: [] });
}

// ---------- toasts and sheets ----------
let ids = 0;
export function toast(message, { bad = false, action = null, label = '' } = {}) {
  const id = ++ids;
  update({ toasts: [...app.toasts.slice(-2), { id, message, bad, action, label }] });
  setTimeout(() => dismiss(id), action ? 6500 : 4500);
}
export const dismiss = (id) => update({ toasts: app.toasts.filter((t) => t.id !== id) });

export const openSheet = (view, props = {}) => update({ sheet: { view, props, id: ++ids } });
export const closeSheet = () => update({ sheet: null });

// ---------- looking things up ----------
export const me = () => app.s.members.find((m) => m.id === app.s.me.id);
export const isAdult = () => app.s.me.role === 'adult';
/** Chores can also be done by nobody in particular, such as a robot vacuum. */
const ROBOT = { id: null, name: 'Home Assistant', emoji: '🤖', color: '#8a9a98' };
export const person = (id) => (id == null ? ROBOT : app.s.people[id] ?? { id, name: tr('Someone'), emoji: '👤', color: '#8a9a98' });
export const roomOf = (task) => app.s.rooms.find((r) => r.id === task.roomId);
export const taskById = (id) => app.s.tasks.find((t) => t.id === id);
export const doneOn = (taskId, day) => app.s.history.find((h) => h.taskId === taskId && h.day === day);

/** Tick a chore off, with a way back. */
export async function finish(task, args = {}) {
  const r = await act('task.done', { id: task.id, ...args });
  if (!r) return false;
  const gaps = { task: task.name, points: plural(r.points, 'point') };
  toast(r.pending ? tr('{task}: sent for approval. {points} on the way.', gaps) : tr('{task} done. +{points}', gaps), {
    label: tr('Undo'), action: () => act('completion.remove', { id: r.completionId }),
  });
  return true;
}
