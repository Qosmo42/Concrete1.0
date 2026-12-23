import { html, useState } from '../vendor/preact-htm.js';
import { app, act, isAdult, person, link } from '../store.js';
import { Avatar, Empty, Segmented } from '../ui.js';
import { cap, plural, relativeDay, tr } from '../format.js';
import { LogList } from './today.js';

/** Work by the little ones that a parent still has to look at. */
export function Approvals() {
  const waiting = app.s.history.filter((h) => h.status === 'pending');
  if (!isAdult() || !waiting.length) return null;
  return html`<section class="card approvals"><h2>${tr('{chores} to check', { chores: plural(waiting.length, 'chore') })}</h2><ul>${waiting.map((h) => html`<li key=${h.id}>
    <${Avatar} id=${h.personId} /><div class="task-main"><span class="task-name">${h.task}</span><span class="task-meta">${person(h.personId).name}, ${h.room}, ${relativeDay(h.day, app.s.today)}</span></div>
    <span class="actions"><button class="button small" onClick=${() => act('completion.remove', { id: h.id })}>${tr('Not yet')}</button>
    <button class="button small primary" onClick=${() => act('completion.approve', { id: h.id })}>${tr('Approve +{n}', { n: h.points })}</button></span></li>`)}</ul>
    ${waiting.length > 1 && html`<button class="button quiet wide" onClick=${() => act('completion.approve', { ids: waiting.map((h) => h.id) })}>${tr('Approve all')}</button>`}</section>`;
}

const PERIODS = [['week', 'This week'], ['lastWeek', 'Last week'], ['month', 'This month'], ['all', 'All time']];

function Leaderboard() {
  const { board, members, me } = app.s;
  const [period, setPeriod] = useState('week');
  const points = board[period];
  const ranked = members.map((m) => ({ ...m, points: points[m.id] ?? 0 })).sort((a, b) => b.points - a.points);
  const top = ranked[0].points;
  const total = Object.values(points).reduce((n, p) => n + p, 0);
  return html`<section><${Segmented} label=${tr('Period')} options=${PERIODS.map(([v, name]) => [v, tr(name)])} value=${period} onChange=${setPeriod} />
    <ol class="board card">${ranked.map((m) => {
      const rank = ranked.findIndex((o) => o.points === m.points) + 1; // ties share a place
      return html`<li key=${m.id} class=${m.id === me.id ? 'me' : ''}><span class=${`rank ${m.points && rank === 1 ? 'first' : ''}`}>${m.points ? rank : '–'}</span><${Avatar} id=${m.id} size=${36} title=${false} />
        <span class="board-name">${m.name}<i style=${{ width: `${top ? (m.points / top) * 100 : 0}%`, background: m.color }}></i></span><strong>${m.points}</strong></li>`;
    })}</ol>
    <p class="hint">${total ? tr('Together: {points}. Every chore counts for the effort it takes.', { points: plural(total, 'point') }) : tr('No points in this period yet. The first chore takes the lead.')}</p></section>`;
}

function Timeline() {
  const { history, members, today } = app.s;
  const [who, setWho] = useState(0);
  const [limit, setLimit] = useState(30);
  const entries = history.filter((h) => !who || h.personId === who);
  const days = [];
  for (const h of entries.slice(0, limit)) {
    if (days.at(-1)?.day !== h.day) days.push({ day: h.day, list: [] });
    days.at(-1).list.push(h);
  }
  return html`<section><div class="section-head"><h2>${tr('Timeline')}</h2>
    ${members.length > 1 && html`<label><span class="sr">${tr('Show')}</span><select value=${who} onChange=${(e) => setWho(Number(e.target.value))}><option value="0">${tr('Everyone')}</option>${members.map((m) => html`<option value=${m.id}>${m.name}</option>`)}</select></label>`}</div>
    ${!entries.length && html`<${Empty} title=${tr('Nothing here yet')}><p>${tr('Finished chores show up here, with who did them.')}</p><//>`}
    ${days.map(({ day, list }) => html`<div key=${day}><h3 class="list-title">${cap(relativeDay(day, today))}</h3><${LogList} entries=${list} /></div>`)}
    ${entries.length > limit ? html`<button class="button quiet wide" onClick=${() => setLimit(limit + 50)}>${tr('Show more')}</button>` : entries.length > 0 && html`<p class="hint">${tr('That is the last 90 days.')}</p>`}</section>`;
}

export const Household = () => html`<div class="page">
  <header class="page-head"><div><p class="eyebrow">${app.s.home.emoji} ${app.s.home.name}</p><h1>${tr('Household')}</h1></div></header>
  <div class="columns"><div class="main-col"><${Approvals} /><${Leaderboard} />
    ${isAdult() && app.s.members.length === 1 && html`<a class="button" href=${link('settings/people')}>${tr('Add someone to share the work')}</a>`}</div>
  <div class="side-col wide-side"><${Timeline} /></div></div></div>`;
