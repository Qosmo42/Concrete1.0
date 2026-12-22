import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/js/format-time.js'; // loads window.formatTime12h for the panel
import {
  isWeekEvent,
  formatEventTime,
  weekDays,
  renderWeek
} from '../assets/js/calendar-hub.js';

// Tuesday 1 Dec 2026, 9:00am local — the week the panel was built.
function morning() {
  return new Date(2026, 11, 1, 9, 0, 0);
}

const EVENTS = {
  '2026-12-01': [
    { title: 'Chloe kisses Alex' },
    { title: 'Wash Hair', startTime: '05:00', endTime: '05:01' },
    { title: 'Coffee with Chloe', startTime: '15:00' },
    { title: 'WhatsApp video call', kind: 'whatsapp-call', startTime: '20:00' }
  ],
  '2026-12-02': [
    { title: 'Chloe kisses Alex' }
  ],
  '2026-12-03': [
    { title: 'Quiet day', quietDay: true }
  ],
  '2026-12-04': [
    { title: "Alex's job shift", startTime: '16:00', endTime: '20:00' }
  ],
  '2026-12-05': [
    { title: "Alex's job shift", startTime: '14:00', endTime: '21:00' }
  ],
  '2026-12-06': [
    { title: "Alex's job shift", startTime: '16:00', endTime: '20:30' }
  ],
  '2026-12-08': [
    { title: 'Too far away' }
  ]
};

test('the week covers today through six days out, labelled', () => {
  const days = weekDays(EVENTS, morning());
  assert.deepEqual(days.map(day => day.dateKey), [
    '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'
  ]);
  assert.deepEqual(days.map(day => day.label), [
    'Today', 'Tomorrow', 'Thu 3 Dec', 'Fri 4 Dec', 'Sat 5 Dec', 'Sun 6 Dec'
  ]);
});

test('empty days are left out and an empty week is empty', () => {
  // Monday 7 Dec has nothing on, and Tuesday 8 Dec is outside the week.
  const days = weekDays(EVENTS, morning());
  assert.equal(days.some(day => day.dateKey === '2026-12-07'), false);
  assert.equal(days.some(day => day.dateKey === '2026-12-08'), false);
  assert.deepEqual(weekDays({}, morning()), []);
  assert.deepEqual(weekDays({ '2026-12-08': [{ title: 'Too far away' }] }, morning()), []);
});

test('shifts, kisses and quiet days count; calls and ended events do not', () => {
  assert.equal(isWeekEvent({ title: "Alex's job shift", startTime: '16:00' }), true);
  assert.equal(isWeekEvent({ title: 'Chloe kisses Alex' }), true);
  assert.equal(isWeekEvent({ title: 'Quiet day', quietDay: true }), true);
  assert.equal(isWeekEvent({ title: 'WhatsApp video call', kind: 'whatsapp-call' }), false);
  assert.equal(isWeekEvent(null), false);
  const days = weekDays(EVENTS, morning());
  const today = days.find(day => day.dateKey === '2026-12-01');
  assert.deepEqual(today.items.map(item => item.title), [
    'Chloe kisses Alex', 'Coffee with Chloe'
  ]);
});

test('times are 12-hour, all-day first, then by start time', () => {
  const day = new Date(2026, 11, 1);
  assert.equal(formatEventTime({ title: 'Chloe kisses Alex' }, day), 'All day');
  assert.equal(formatEventTime({ title: 'Coffee', startTime: '15:00' }, day), '3:00 PM');
  assert.equal(formatEventTime({ title: 'Shift', startTime: '16:00', endTime: '20:00' }, day), '4:00 PM – 8:00 PM');
  // A shift with a break note in `time` still shows its hours, not the note.
  assert.equal(
    formatEventTime({ title: "Alex's job shift", startTime: '14:00', endTime: '21:00', time: 'Break 6:30 PM - 7:00 PM' }, day),
    '2:00 PM – 9:00 PM'
  );
  // A free-text time with no start time is shown as-is.
  assert.equal(formatEventTime({ title: 'Coffee', time: 'after school' }, day), 'after school');
  const days = weekDays(EVENTS, morning());
  const friday = days.find(d => d.dateKey === '2026-12-04');
  assert.deepEqual(friday.items, [{ title: "Alex's job shift", time: '4:00 PM – 8:00 PM' }]);
});

test('renderWeek fills the panel and escapes titles', () => {
  const el = { innerHTML: '' };
  renderWeek(el, weekDays(EVENTS, morning()));
  assert.ok(el.innerHTML.includes('Today'));
  assert.ok(el.innerHTML.includes('Chloe kisses Alex'));
  assert.ok(el.innerHTML.includes('4:00 PM – 8:00 PM'));
  assert.ok(el.innerHTML.includes('Fri 4 Dec'));

  const nasty = { innerHTML: '' };
  renderWeek(nasty, [{ dateKey: '2026-12-01', label: 'Today', items: [{ title: '<b>nope</b>', time: 'All day' }] }]);
  assert.ok(!nasty.innerHTML.includes('<b>nope</b>'));
  assert.ok(nasty.innerHTML.includes('&lt;b&gt;nope&lt;/b&gt;'));

  const empty = { innerHTML: '' };
  renderWeek(empty, []);
  assert.ok(empty.innerHTML.includes('Nothing on this week'));
});

test('the hub has a week panel beside the plant panel', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const root = dirname(fileURLToPath(import.meta.url)).replace(/\/tests$/, '');
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  // Slice 3 moved the hub styles out of index.html into the bundle.
  const bundle = readFileSync(join(root, 'assets', 'css', 'site-bundle.css'), 'utf8');
  assert.ok(html.includes('<aside class="week-side"'), 'hub has no week side panel');
  assert.ok(html.includes('id="weekList"'), 'week panel has no list element');
  assert.ok(html.includes('assets/js/calendar-hub.js?v=4'), 'hub does not load calendar-hub.js');
  assert.ok(html.includes('See the calendar'), 'week panel has no link to the calendar page');
  assert.ok(
    html.indexOf('<aside class="week-side"') > html.indexOf('<div class="hub-side">'),
    'week panel is not inside the side column'
  );
  assert.ok(
    html.indexOf('<aside class="week-side"') > html.indexOf('<aside class="plant-side"'),
    'week panel is not stacked under the plant panel'
  );
  assert.ok(bundle.includes('.page-hub .calm-wrap { order: 1; }'), 'sections do not come first on phones');
  assert.ok(
    bundle.includes('.page-hub .hub-side { display: grid; gap: 24px; align-content: start; order: 2; }'),
    'side panels do not sit below the sections on phones'
  );
});
