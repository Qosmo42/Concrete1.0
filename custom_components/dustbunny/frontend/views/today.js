import { html, useState } from '../vendor/preact-htm.js';
import { app, act, isAdult, me, openSheet, person, taskById, doneOn, link } from '../store.js';
import { Avatar, Empty, Icon, TaskRow } from '../ui.js';
import { cap, dayNumber, firstOfMonth, inMonth, longDate, monthName, plural, relativeDay, timeOf, tr, weekday, weekdays } from '../format.js';
import { OneThing } from './sheets.js';
import { Approvals } from './household.js';

const BACK = 28;

export function StreakCard() {
  const { streak } = app.s.me;
  return html`<section class="streak-card"><div><strong>${streak.current}</strong><span>${tr('day streak')}</span></div>
    <div><strong>${streak.wildcards}</strong><span>${tr(streak.wildcards === 1 ? 'wildcard' : 'wildcards')}</span></div>
    <p>${tr(streak.doneToday ? 'Today counts already.' : streak.current ? 'One chore keeps it going.' : 'One chore starts a new streak.')} ${tr('A wildcard saves a missed day. You earn the next one in {days}.', { days: plural(streak.nextWildcard, 'active day') })}</p></section>`;
}

export function Today() {
  const { s } = app;
  const [offset, setOffset] = useState(0); // relative to today, so it still fits after midnight
  const [everyone, setEveryone] = useState(false);
  const mine = s.me.id;
  const shown = s.today + offset;
  const firstDay = s.today - BACK;
  const go = (day) => setOffset(Math.max(firstDay, Math.min(s.lastDay, day)) - s.today);
  const monday = shown - weekday(shown);
  const isToday = offset === 0;
  const past = offset < 0;

  const isDone = (r) => !!doneOn(r.taskId, shown);
  const rows = s.schedule.filter((r) => r.day === shown && taskById(r.taskId));
  const sort = (list) => [...list].sort((a, b) => isDone(a) - isDone(b) || (a.time ?? '99').localeCompare(b.time ?? '99') || taskById(b.taskId).ratio - taskById(a.taskId).ratio);
  const myRows = sort(rows.filter((r) => r.personId === mine));
  const others = s.members.filter((m) => m.id !== mine).map((m) => [m, sort(rows.filter((r) => r.personId === m.id))]).filter(([, list]) => list.length);
  const log = s.history.filter((h) => h.day === shown);
  const extra = log.filter((h) => h.personId === mine && !myRows.some((r) => r.taskId === h.taskId));
  const open = myRows.filter((r) => !isDone(r));
  const earned = log.filter((h) => h.personId === mine).reduce((n, h) => n + h.points, 0);
  const total = earned + open.reduce((n, r) => n + taskById(r.taskId).effort, 0);

  const heading = !isToday ? cap(relativeDay(shown, s.today))
    : s.home.paused ? tr('Enjoy your time off')
    : open.length ? tr('{chores} to go', { chores: plural(open.length, 'chore') })
    : tr(total ? 'All done for today' : 'Nothing planned today');

  return html`<div class="page today">
    <header class="page-head"><div><p class="eyebrow">${cap(longDate(shown))}</p><h1>${heading}</h1></div>
      ${isToday && open.length > 1 && html`<button class="button" onClick=${() => openSheet(OneThing)}>${tr('Just one thing')}</button>`}
      ${!isToday && html`<button class="button" onClick=${() => go(s.today)}>${tr('Back to today')}</button>`}</header>

    <nav aria-label=${tr('Choose a day')}><div class="month">
      <button class="icon-button" aria-label=${tr('Previous month')} disabled=${firstOfMonth(shown) <= firstDay} onClick=${() => go(inMonth(shown, -1))}><${Icon} name="back" /></button>
      <strong aria-live="polite">${cap(monthName(shown))}</strong>
      <button class="icon-button" aria-label=${tr('Next month')} disabled=${firstOfMonth(shown, 1) > s.lastDay} onClick=${() => go(inMonth(shown, 1))}><${Icon} name="next" /></button></div>
    <div class="week">
      <button class="icon-button" aria-label=${tr('Previous week')} disabled=${monday <= firstDay} onClick=${() => go(shown - 7)}><${Icon} name="back" /></button>
      ${weekdays().map((name, i) => {
        const d = monday + i;
        const load = d < s.today ? s.history.filter((h) => h.day === d && h.personId === mine).length : s.schedule.filter((r) => r.day === d && r.personId === mine).length;
        return html`<button key=${i} class=${`day ${d === s.today ? 'is-today' : ''}`} disabled=${d > s.lastDay || d < firstDay} aria-pressed=${d === shown}
          aria-label=${`${longDate(d)}, ${plural(load, 'chore')}`} onClick=${() => go(d)}><span>${name}</span><strong>${dayNumber(d)}</strong><i>${Array.from({ length: Math.min(load, 4) }, () => html`<b></b>`)}</i></button>`;
      })}
      <button class="icon-button" aria-label=${tr('Next week')} disabled=${monday + 7 > s.lastDay} onClick=${() => go(shown + 7)}><${Icon} name="next" /></button>
    </div></nav>

    <div class="columns"><div class="main-col">
      ${total > 0 && !past && html`<div class="bubbles" role="img" aria-label=${tr('{n} of {points}', { n: earned, points: plural(total, 'point') })}>
        <span class="bubble-row">${Array.from({ length: Math.min(total, 15) }, (_, i) => html`<i class=${i < earned ? 'full' : ''}></i>`)}</span><span><strong>${earned}</strong> ${tr('of {points}', { points: plural(total, 'point') })}</span></div>`}

      ${past ? (log.length ? html`<${LogList} entries=${log} />` : html`<${Empty} title=${tr('Nothing was done this day')} mood="cheeky"><p>${tr('Every home has days like that.')}</p><//>`) : html`
        ${myRows.length > 0 && html`<ul class="tasks card">${myRows.map((r) => html`<${TaskRow} key=${r.taskId} task=${taskById(r.taskId)} row=${r} who=${false} />`)}</ul>`}
        ${extra.length > 0 && html`<h2 class="list-title">${tr('Extra, not on the list')}</h2><${LogList} entries=${extra} />`}
        ${!myRows.length && !extra.length && html`<${Quiet} day=${shown} others=${others.length > 0} />`}
        ${others.length > 0 && html`<button class="button quiet reveal" aria-expanded=${everyone} onClick=${() => setEveryone(!everyone)}>${everyone ? tr('Hide the others') : tr('Show what the others have ({n})', { n: others.reduce((n, [, l]) => n + l.length, 0) })}</button>`}
        ${everyone && others.map(([m, list]) => html`<section key=${m.id}><h2 class="list-title"><${Avatar} id=${m.id} size=${24} title=${false} /> ${m.name}</h2>
          <ul class="tasks card">${list.map((r) => html`<${TaskRow} key=${r.taskId} task=${taskById(r.taskId)} row=${r} who=${false} />`)}</ul></section>`)}
        ${!isToday && rows.length > 0 && html`<p class="hint">${tr('This is a forecast, so it shifts as chores get done. Tap a chore to fix it to a day.')}</p>`}`}
    </div>
    <aside class="side-col"><${Approvals} /><${StreakCard} /></aside></div>
  </div>`;
}

function Quiet({ day, others }) {
  const { s } = app;
  if (s.home.paused && day === s.today) {
    return html`<${Empty} title=${tr('Vacation mode is on')}><p>${tr('Bars and streaks are frozen until you are back.')}</p>${isAdult() && html`<button class="button" onClick=${() => act('vacation.stop')}>${tr('We\'re back')}</button>`}<//>`;
  }
  if (!s.tasks.length) return html`<${Empty} title=${tr('No chores yet')} mood="cheeky"><a class="button primary" href=${link('rooms')}>${tr('Add rooms and tasks')}</a><//>`;
  const off = !me().capacity[weekday(day)];
  return html`<${Empty} title=${tr(off ? 'Your day off' : 'Nothing for you')}><p>${tr(off ? 'Availability for this weekday is set to zero.' : others ? 'The others have this one covered.' : 'Everything is clean enough to leave alone.')}</p>
    <a class="button" href=${link(off ? 'settings' : 'rooms')}>${tr(off ? 'Change availability' : 'Look around the rooms')}</a><//>`;
}

/** Finished chores, for past days and the timeline. */
export const LogList = ({ entries }) => html`<ul class="tasks card log">${entries.map((h) => html`<li class=${`task ${h.status}`} key=${h.id}>
  <${Avatar} id=${h.personId} /><div class="task-main"><span class="task-name">${h.task}</span><span class="task-meta">${h.room}, ${person(h.personId).name}, ${h.status === 'pending' ? tr('waiting for approval') : timeOf(h.at)}</span></div>
  <span class="points">+${h.points}</span>
  ${(isAdult() || (h.personId === app.s.me.id && h.day === app.s.today)) && html`<button class="icon-button" aria-label=${tr('Remove {task}', { task: h.task })} title=${tr('Remove')} onClick=${() => act('completion.remove', { id: h.id })}><${Icon} name="close" size=${18} /></button>`}</li>`)}</ul>`;
