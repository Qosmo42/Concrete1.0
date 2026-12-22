import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------- Slice 6 scripts: site-reminders pure helpers ----------

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../assets/js/site-reminders.js');
const SR = globalThis.SiteReminders;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const pages = [
  'calendar.html',
  'timeline.html',
  'milestones.html',
  'advent.html',
  'apart.html',
  'our-life.html',
];

// ---------- Slice 6 wiring: the six reworked pages ----------

test('every slice page loads the shared bundle once and no other shared sheet', () => {
  for (const page of pages) {
    const html = read(page);
    assert.equal(
      (html.match(/site-bundle\.css\?v=5/g) || []).length, 1,
      `${page} should load site-bundle.css?v=5 exactly once`,
    );
    assert.ok(!html.includes('assets/css/theme.css'), `${page} should not load theme.css`);
    assert.ok(!html.includes('assets/css/site-polish.css'), `${page} should not load site-polish.css directly`);
    assert.ok(!html.includes('assets/css/motion.css'), `${page} should not load motion.css directly`);
  }
});

test('calendar page loads its slice scripts and keeps its ids', () => {
  const html = read('calendar.html');
  assert.ok(html.includes('<script src="assets/js/special-dates.js">'), 'calendar should load special-dates.js');
  assert.ok(html.includes('assets/js/roster-scan-ui.js?v=3'), 'calendar should load roster-scan-ui.js?v=3');
  assert.ok(html.includes('assets/js/next-up.js?v=7'), 'calendar should load next-up.js?v=7');
  assert.ok(html.includes('assets/js/journey.js?v=3'), 'calendar should load journey.js?v=3');
  for (const id of ['monthLabel', 'weekdayRow', 'daysGrid', 'eventModal', 'eventTitle',
    'eventDate', 'eventStart', 'eventEnd', 'eventFor', 'eventRepeat', 'eventTime',
    'saveEvent', 'deleteEvent', 'cancelEvent', 'feedLink', 'feedStatus', 'callHistory',
    'rosterFile', 'rosterStatus', 'rosterPreview', 'saveRosterShifts', 'nowLabel']) {
    assert.ok(html.includes(`id="${id}"`), `calendar is missing #${id}`);
  }
  // Inline styles are classes now, except the delete button, whose display
  // the script toggles.
  assert.ok(html.includes('class="top-bar top-bar-right"'), 'calendar TikTok link bar should use .top-bar-right');
  assert.ok(html.includes('class="modal-title"'), 'calendar modal title should use .modal-title');
  assert.ok(html.includes('class="feed-status"'), 'calendar feed status should use .feed-status');
  assert.ok(html.includes('tool-actions-spaced'), 'calendar tool actions should use .tool-actions-spaced');
  assert.ok(html.includes('class="calendar-tools tools-below"'), 'calendar roster section should use .tools-below');
  assert.ok(html.includes('id="deleteEvent" type="button" style="display:none;"'),
    'delete button must still start hidden via its inline style (the script toggles it)');
});

test('timeline page keeps one style block and its ids', () => {
  const html = read('timeline.html');
  assert.equal((html.match(/<style>/g) || []).length, 1,
    'timeline should have a single merged <style> block');
  assert.ok(html.includes('assets/js/google-photos.js?v=2'), 'timeline should load google-photos.js?v=1');
  for (const id of ['momentForm', 'momentTitle', 'momentDate', 'momentBody', 'photoPick',
    'choosePhoto', 'clearPhoto', 'connectGooglePhotos', 'photoPickerModal', 'photoPickerGrid',
    'photoPickerStatus', 'timeline', 'momentCount', 'status', 'addMoment']) {
    assert.ok(html.includes(`id="${id}"`), `timeline is missing #${id}`);
  }
  // The merged scroll-performance rules keep their original order: the
  // 0 200px intrinsic size comes first, the 0 120px override second.
  const first = html.indexOf('contain-intrinsic-size: 0 200px');
  const second = html.indexOf('contain-intrinsic-size: 0 120px');
  assert.ok(first !== -1 && second !== -1 && first < second,
    'timeline content-visibility override order changed');
});

test('milestones page loads milestones.js and keeps its ids', () => {
  const html = read('milestones.html');
  assert.ok(html.includes('<script src="assets/js/milestones.js?v=2">'), 'milestones should load milestones.js?v=2');
  assert.ok(html.includes('assets/js/journey.js?v=3'), 'milestones should load journey.js?v=3');
  for (const id of ['daysTogether', 'nextMilestone', 'nextMilestoneText', 'nextMilestoneBar',
    'nextMilestoneFill', 'statsGrid']) {
    assert.ok(html.includes(`id="${id}"`), `milestones is missing #${id}`);
  }
  assert.ok(html.includes('id="nextMilestoneBar" style="display:none"'),
    'next milestone bar should still start hidden');
});

test('advent page loads its slice script and tags its shared scripts', () => {
  const html = read('advent.html');
  assert.ok(html.includes('<script type="module" src="assets/js/advent.js?v=2">'),
    'advent should load advent.js?v=2 as a module');
  assert.ok(html.includes('<script src="assets/js/avatar.js?v=8">'),
    'advent should load the tagged avatar.js?v=8 like every other page');
  assert.ok(html.includes('<script src="assets/js/dialog.js?v=2">'),
    'advent should load the tagged dialog.js?v=2 like every other page');
  for (const id of ['adventGrid', 'adventOpened', 'adventTokens', 'adventDate', 'adventStatus']) {
    assert.ok(html.includes(`id="${id}"`), `advent is missing #${id}`);
  }
});

test('apart page keeps its quiet-days ids and calm theme', () => {
  const html = read('apart.html');
  for (const id of ['apartForm', 'fromDate', 'untilDate', 'apartNote', 'saveApart', 'formStatus',
    'entries', 'entryCount', 'statusCard', 'statusEyebrow', 'statusTitle', 'statusText',
    'quietDayCount']) {
    assert.ok(html.includes(`id="${id}"`), `apart is missing #${id}`);
  }
  assert.ok(html.includes('body.quiet-active'), 'apart should keep its quiet-active theme');
  assert.ok(html.includes("fetch('/api/apart'"), 'apart should still talk to /api/apart');
  assert.ok(html.includes("fetch('/api/profile?user='"), 'apart should still load author avatars');
});

const DATES = [
  { id: 'anniversary', title: 'Our anniversary', date: '12-20', icon: '💛' },
];

test('site-reminders rolls dates to next year and counts whole days', () => {
  const upcoming = SR.upcomingDates(DATES, new Date(2026, 9, 20));
  assert.deepEqual(upcoming.map((d) => [d.id, d.days]),
    [['anniversary', 61]]);
  const rolled = SR.upcomingDates(DATES, new Date(2026, 9, 27));
  assert.deepEqual(rolled.map((d) => [d.id, d.days]),
    [['anniversary', 54]]);
  assert.equal(SR.upcomingDates(DATES, new Date(2026, 11, 20))[0].days, 0,
    'a special day today is zero days away');
});

test('site-reminders banner shows within a week or the heads-up lead', () => {
  assert.equal(SR.shouldShowBanner({ days: 6 }, 1), true);
  assert.equal(SR.shouldShowBanner({ days: 8 }, 1), false);
  assert.equal(SR.shouldShowBanner({ days: 10 }, 14), true);
  assert.equal(SR.shouldShowBanner(null, 1), false);
  assert.equal(SR.bannerWhen(0), 'Today is our special day');
  assert.equal(SR.bannerWhen(1), 'Tomorrow is our special day');
  assert.equal(SR.bannerWhen(5), 'Our special day is in 5 days');
  assert.equal(SR.bannerHeadline({ days: 0, title: 'Our anniversary' }),
    'Today is our special day: Our anniversary');
  assert.equal(SR.bannerHref({ target: new Date(2026, 11, 20) }), 'calendar.html#2026-12-20');
});

test('site-reminders notification keys and timing match the original', () => {
  assert.equal(SR.dateKeyOf(new Date(2026, 11, 20)), '2026-12-20');
  assert.equal(SR.minutesOfTime('09:00'), 540);
  assert.equal(SR.minutesOfTime(undefined), 540);
  assert.equal(SR.isBeforeReminderTime(new Date(2026, 9, 20, 8, 30), '09:00'), true);
  assert.equal(SR.isBeforeReminderTime(new Date(2026, 9, 20, 9, 30), '09:00'), false);
  assert.deepEqual(SR.reminderOffsets(1), [0, 1]);
  assert.deepEqual(SR.reminderOffsets(0), [0]);
  assert.equal(
    SR.reminderKey('Alex', { id: 'anniversary', target: new Date(2026, 11, 20), days: 0 }),
    'charlotte-reminder-shown-Alex-anniversary-2026-0');
  assert.equal(SR.reminderDescription({ days: 0, title: 'Our anniversary' }),
    'Our anniversary is today');
  assert.equal(SR.reminderDescription({ days: 3, title: 'Our anniversary' }),
    'Our anniversary is in 3 days');
  assert.equal(SR.reminderTitle({ icon: '💛', days: 0, title: 'Our anniversary' }),
    '💛 Our anniversary is today');
  assert.equal(SR.CHECK_EVERY_MS, 60 * 1000);
  assert.equal(SR.BANNER_MIN_DAYS, 7);
  assert.equal(SR.leadDaysOf({ reminderLeadDays: 3 }), 3);
  assert.equal(SR.leadDaysOf({}), 0);
});

test('site-reminders keeps its banner id, keys and API path', () => {
  const js = read('assets/js/site-reminders.js');
  assert.match(js, /special-date-reminder/, 'site-reminders lost its banner id');
  assert.match(js, /charlotte-reminder-shown-/, 'site-reminders lost its shown-key format');
  assert.match(js, /\/api\/question-room\?view=preferences/, 'site-reminders lost its preferences fetch');
  assert.match(js, /CHLOE_ALEX_SPECIAL_DATES/, 'site-reminders lost its special-dates read');
  assert.match(js, /Our reminder is here whenever we open the site\./, 'site-reminders lost its banner line');
  assert.ok(!js.includes("createElement('style')"), 'site-reminders still injects a <style> block');
});

test('slice 6 rewrites carry no dark-mode, theme or reaction code', () => {
  for (const file of ['assets/js/calendar-hub.js', 'assets/js/milestones.js',
    'assets/js/advent.js', 'assets/js/site-reminders.js']) {
    const js = read(file);
    assert.ok(!/dark|couple-theme|homeLayout|reaction|presence/i.test(js),
      `${file} must not contain dark/theme/reaction/presence code`);
  }
});
test('our-life page keeps one style block and its four lists', () => {
  const html = read('our-life.html');
  assert.equal((html.match(/<style>/g) || []).length, 1,
    'our-life should have a single merged <style> block');
  for (const id of ['list-recipes', 'list-shelf', 'list-awards', 'list-projects', 'pageStatus']) {
    assert.ok(html.includes(`id="${id}"`), `our-life is missing #${id}`);
  }
  // The card sticker rule still hides the default star before the override
  // adds it back — same cascade order as the three original blocks.
  const hidden = html.indexOf('.card:before { display: none; }');
  const star = html.indexOf('.card:before { content: "✧"');
  assert.ok(hidden !== -1 && star !== -1 && hidden < star,
    'our-life card :before override order changed');
  assert.ok(html.includes("fetch('/api/heart'"), 'our-life should still talk to /api/heart');
});

test('surprises.js v4 is wired in and shares one drag handler', () => {
  const avatarJs = read('assets/js/avatar.js');
  assert.ok(avatarJs.includes("'surprises.js?v=4'"), 'avatar.js should inject surprises.js?v=4');
  const sw = read('sw.js');
  assert.ok(sw.includes("'/assets/js/surprises.js?v=4'"), 'sw precache should list surprises.js?v=4');
  const js = read('assets/js/surprises.js');
  assert.equal((js.match(/function enableDrag/g) || []).length, 1,
    'surprises should define enableDrag once, shared by spinner and stress ball');
  assert.ok(js.includes("enableDrag(sp, {"), 'spinner should use the shared drag handler');
  assert.ok(js.includes("enableDrag(ball, {"), 'stress ball should use the shared drag handler');
  assert.ok(js.includes("sessionDate=2000-01-06"), 'surprises should keep its live-sync session date');
  assert.ok(js.includes("const sp = document.getElementById('fidgetSpinner');"),
    'surprises live sync should look up the spinner before moving it');
});
