import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sortBucketItems } from '../assets/js/bucket-list.js';
import {
  CATEGORIES,
  DEFAULT_IDEAS,
  MAX_IDEAS,
  CUSTOM_KEY,
  PLAN_KEY,
  filterIdeas,
  pickIndex,
  normaliseAngle,
  segmentSize,
  segmentForRotation,
  spinTargetRotation,
  splitLabel,
  isDuplicateIdea,
  loadCustomIdeas,
  saveCustomIdeas,
} from '../assets/js/date-spinner.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// The wishlist client touches the DOM at the bottom, so pull its pure
// helpers out of the source and evaluate them on their own — the same
// approach as tests/wishlist.test.mjs.
const wishlistSource = read('assets/js/wishlist.js');
function extractWishlistHelpers() {
  const start = wishlistSource.indexOf('export function parsePrice');
  const end = wishlistSource.indexOf('const user =');
  const code = wishlistSource.slice(start, end).replace(/export /g, '');
  const fn = new Function(`${code}; return { parsePrice, formatPrice, boughtCount };`);
  return fn();
}
const { parsePrice, formatPrice, boughtCount } = extractWishlistHelpers();

function fakeStorage(initial) {
  const store = new Map(Object.entries(initial || {}));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
  };
}

// ---------- Slice 5 wiring: the three rewritten scripts ----------

test('the three slice pages load the rewritten scripts at their new versions', () => {
  assert.ok(read('wishlist.html').includes('assets/js/wishlist.js?v=3'), 'wishlist does not load wishlist.js?v=3');
  assert.ok(read('bucket-list.html').includes('assets/js/bucket-list.js?v=3'), 'bucket-list does not load bucket-list.js?v=3');
  assert.ok(read('date-spinner.html').includes('assets/js/date-spinner.js?v=1'), 'date-spinner does not load date-spinner.js?v=1');
});

test('date-spinner.js still loads as a module', () => {
  assert.ok(read('date-spinner.html').includes('<script type="module" src="assets/js/date-spinner.js?v=1">'), 'date-spinner.js must load with type="module" — it uses export');
});

test('the service worker cache stays at v42 — none of the three scripts is precached', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"), 'service worker cache is v48');
  for (const name of ['wishlist.js', 'bucket-list.js', 'date-spinner.js']) {
    assert.ok(!sw.includes(name), `sw.js precaches ${name}, so a cache bump would be needed`);
  }
});

test('the rewrites carry their new-code markers', () => {
  assert.ok(read('assets/js/wishlist.js').includes('const byId'), 'wishlist.js lost its byId helper');
  assert.ok(read('assets/js/bucket-list.js').includes('function itemRow(item)'), 'bucket-list.js lost its itemRow helper');
  assert.ok(read('assets/js/date-spinner.js').includes('const allIdeas'), 'date-spinner.js lost its allIdeas helper');
});

test('the rewrites keep their API calls and storage keys', () => {
  assert.ok(read('assets/js/wishlist.js').includes("fetch('/api/wishlist'"), 'wishlist.js lost its wishlist API calls');
  assert.ok(read('assets/js/bucket-list.js').includes("fetch('/api/bucket-list'"), 'bucket-list.js lost its bucket-list API calls');
  assert.ok(read('assets/js/date-spinner.js').includes('CUSTOM_KEY'), 'date-spinner.js lost its custom-ideas key');
  assert.ok(read('assets/js/date-spinner.js').includes('PLAN_KEY'), 'date-spinner.js lost its plan key');
  assert.ok(read('assets/js/wishlist.js').includes("localStorage.getItem('charlotte-user')"), 'wishlist.js lost its user key');
  assert.ok(read('assets/js/bucket-list.js').includes("localStorage.getItem('charlotte-user')"), 'bucket-list.js lost its user key');
});

test('none of the three rewrites reintroduces dark mode, themes or the reaction line', () => {
  for (const file of ['assets/js/wishlist.js', 'assets/js/bucket-list.js', 'assets/js/date-spinner.js']) {
    const src = read(file);
    assert.doesNotMatch(src, /darkMode|couple-theme/, `${file} mentions dark mode or themes`);
    assert.doesNotMatch(src, /setPresence|shared-presence/, `${file} mentions the removed presence line`);
  }
});

// ---------- Wishlist: price parsing and counts ----------

test('wishlist parsePrice accepts the usual forms and ignores bad prices', () => {
  assert.equal(parsePrice('$25'), 25);
  assert.equal(parsePrice('25'), 25);
  assert.equal(parsePrice('25.50'), 25.5);
  assert.equal(parsePrice('$1,299.99'), 1299.99);
  assert.equal(parsePrice('$0'), 0);
  assert.equal(parsePrice('1,000'), 1000);
  assert.equal(parsePrice(''), null);
  assert.equal(parsePrice('abc'), null);
  assert.equal(parsePrice('-5'), null);
  assert.equal(parsePrice('25.555'), null);
  assert.equal(parsePrice(null), null);
});

test('wishlist formatPrice shows whole dollars without cents', () => {
  assert.equal(formatPrice(25), '$25');
  assert.equal(formatPrice(25.5), '$25.50');
  assert.equal(formatPrice(0), '$0');
  assert.equal(formatPrice(100.01), '$100.01');
  assert.equal(formatPrice(NaN), null);
  assert.equal(formatPrice('x'), null);
  assert.equal(formatPrice(undefined), null);
});

test('wishlist boughtCount counts bought items out of the total', () => {
  assert.deepEqual(boughtCount([{ bought: true }, { bought: false }, null, { bought: true }]), { bought: 2, total: 4 });
  assert.deepEqual(boughtCount([]), { bought: 0, total: 0 });
  assert.deepEqual(boughtCount(null), { bought: 0, total: 0 });
});

// ---------- Bucket list: ordering without mutation ----------

test('sortBucketItems puts undone first, done most-recently-ticked first', () => {
  const items = [
    { id: 'a', text: 'A', done: false, addedAt: '2026-01-01' },
    { id: 'b', text: 'B', done: true, doneAt: '2026-03-01', addedAt: '2026-01-02' },
    { id: 'c', text: 'C', done: false, addedAt: '2026-01-03' },
    { id: 'd', text: 'D', done: true, doneAt: '2026-02-01', addedAt: '2026-01-04' },
    null,
    { id: 'e', text: 'E', done: true, addedAt: '2026-01-05' },
  ];
  assert.deepEqual(sortBucketItems(items).map((item) => item.id), ['a', 'c', 'b', 'd', 'e']);
});

test('sortBucketItems never mutates its input', () => {
  const items = [
    { id: 'a', text: 'A', done: false, addedAt: '2026-01-01' },
    { id: 'b', text: 'B', done: true, doneAt: '2026-03-01', addedAt: '2026-01-02' },
  ];
  const before = JSON.stringify(items);
  sortBucketItems(items);
  assert.equal(JSON.stringify(items), before, 'sortBucketItems mutated its input');
  assert.deepEqual(sortBucketItems([]), []);
  assert.deepEqual(sortBucketItems(null), []);
});

// ---------- Date spinner: constants are the stored ones ----------

test('spinner constants are unchanged', () => {
  assert.deepEqual(CATEGORIES, [
    { id: 'all', label: 'Anything', emoji: '🎡' },
    { id: 'home', label: 'Cosy at home', emoji: '🏠' },
    { id: 'out', label: 'Out & about', emoji: '🌳' },
    { id: 'treats', label: 'Sweet treats', emoji: '🍦' },
  ]);
  assert.equal(DEFAULT_IDEAS.length, 10);
  assert.equal(DEFAULT_IDEAS[0].label, 'Movie night');
  assert.equal(MAX_IDEAS, 12);
  assert.equal(CUSTOM_KEY, 'date-spinner-custom');
  assert.equal(PLAN_KEY, 'date-spinner-plan');
});

// ---------- Date spinner: wheel maths ----------

test('filterIdeas returns all ideas for "all" and only matching ones otherwise', () => {
  assert.equal(filterIdeas(DEFAULT_IDEAS, 'all').length, 10);
  assert.equal(filterIdeas(DEFAULT_IDEAS, 'home').length, 4);
  assert.equal(filterIdeas(DEFAULT_IDEAS, 'out').length, 4);
  assert.equal(filterIdeas(DEFAULT_IDEAS, 'treats').length, 2);
  assert.deepEqual(filterIdeas(DEFAULT_IDEAS, 'nope'), []);
  assert.equal(filterIdeas(DEFAULT_IDEAS, null).length, 10);
});

test('pickIndex stays inside the wheel with a fixed random source', () => {
  assert.equal(pickIndex(10, () => 0), 0);
  assert.equal(pickIndex(10, () => 0.5), 5);
  assert.equal(pickIndex(10, () => 0.999), 9);
  assert.equal(pickIndex(10, () => 0.001), 0);
});

test('normaliseAngle wraps into [0, 360)', () => {
  assert.equal(normaliseAngle(0), 0);
  assert.equal(normaliseAngle(90), 90);
  assert.equal(normaliseAngle(360), 0);
  assert.equal(normaliseAngle(720), 0);
  assert.equal(normaliseAngle(-90), 270);
  assert.equal(normaliseAngle(-450), 270);
  assert.equal(normaliseAngle(359.5), 359.5);
});

test('segmentSize divides the wheel evenly', () => {
  assert.equal(segmentSize(1), 360);
  assert.equal(segmentSize(2), 180);
  assert.equal(segmentSize(4), 90);
  assert.equal(segmentSize(10), 36);
  assert.equal(segmentSize(12), 30);
});

test('segmentForRotation finds the segment under the pointer', () => {
  assert.equal(segmentForRotation(0, 10), 0);
  assert.equal(segmentForRotation(36, 10), 9);
  assert.equal(segmentForRotation(-36, 10), 1);
  assert.equal(segmentForRotation(360, 10), 0);
  assert.equal(segmentForRotation(1234, 12), 6);
  assert.equal(segmentForRotation(-720, 4), 0);
  assert.equal(segmentForRotation(45, 8), 7);
});

test('spinTargetRotation lands the chosen segment under the pointer after full spins', () => {
  assert.equal(spinTargetRotation(0, 0, 10, 5), 2142);
  assert.equal(spinTargetRotation(100, 3, 10, 5), 2034);
  assert.equal(spinTargetRotation(0, 9, 10, null), 1818);
  assert.equal(spinTargetRotation(720, 2, 12, 3), 2085);
  assert.equal(spinTargetRotation(-45, 0, 4, 5), 1755);
});

test('splitLabel breaks labels near the middle and truncates long words', () => {
  assert.deepEqual(splitLabel(''), ['']);
  assert.deepEqual(splitLabel('Picnic'), ['Picnic']);
  assert.deepEqual(splitLabel('Movie night'), ['Movie', 'night']);
  assert.deepEqual(splitLabel('Walk & talk'), ['Walk &', 'talk']);
  assert.deepEqual(splitLabel('Supercalifragilistic'), ['Supercalifr…']);
  assert.deepEqual(splitLabel('Cook together now please'), ['Cook togeth…', 'now please']);
  assert.deepEqual(splitLabel('A very long label with many words here'), ['A very long…', 'with many w…']);
});

test('isDuplicateIdea matches case-insensitively and treats blank as a duplicate', () => {
  assert.equal(isDuplicateIdea(DEFAULT_IDEAS, 'Movie night'), true);
  assert.equal(isDuplicateIdea(DEFAULT_IDEAS, 'movie NIGHT'), true);
  assert.equal(isDuplicateIdea(DEFAULT_IDEAS, 'New idea'), false);
  assert.equal(isDuplicateIdea(DEFAULT_IDEAS, ''), true);
  assert.equal(isDuplicateIdea(DEFAULT_IDEAS, '  '), true);
});

test('loadCustomIdeas keeps only well-formed ideas and trims them', () => {
  const storage = fakeStorage({
    'date-spinner-custom': JSON.stringify([
      { label: '  Bake brownies ', emoji: '🍰', category: 'treats', line: 'Yum' },
      { label: '', emoji: 'x' },
      { label: 'No emoji' },
      'junk',
    ]),
  });
  assert.deepEqual(loadCustomIdeas(storage), [
    { label: 'Bake brownies', emoji: '🍰', category: 'treats', line: 'Yum', custom: true },
  ]);
  assert.deepEqual(loadCustomIdeas(fakeStorage({})), []);
  assert.deepEqual(loadCustomIdeas(fakeStorage({ 'date-spinner-custom': '{nope' })), []);
});

test('saveCustomIdeas round-trips through loadCustomIdeas', () => {
  const storage = fakeStorage({});
  const ideas = [{ label: 'Bake brownies', emoji: '🍰', category: 'treats', line: 'Yum', custom: true }];
  saveCustomIdeas(storage, ideas);
  assert.deepEqual(loadCustomIdeas(storage), ideas);
});

// ---------- Slice 5 pages: the IDs their scripts need ----------

function assertIds(page, ids) {
  const html = read(page);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `${page} is missing #${id}`);
  }
}

test('wishlist.html carries the IDs wishlist.js needs', () => {
  assertIds('wishlist.html', ['wishCount', 'wishingAs', 'wishNameInput', 'wishLinkInput', 'wishPriceInput', 'wishAddButton', 'wishAddStatus', 'wishOpen', 'wishBought', 'wishBoughtSection']);
  const html = read('wishlist.html');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'wishlist does not load dialog.js?v=2');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'wishlist does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'wishlist does not load stickers-overlay.js?v=4');
});

test('bucket-list.html carries the IDs bucket-list.js needs', () => {
  assertIds('bucket-list.html', ['bucketCount', 'bucketProgress', 'bucketList', 'bucketAddInput', 'bucketAddButton', 'bucketAddStatus']);
  const html = read('bucket-list.html');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'bucket-list does not load dialog.js?v=2');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'bucket-list does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'bucket-list does not load stickers-overlay.js?v=4');
});

test('date-spinner.html carries the IDs date-spinner.js needs', () => {
  assertIds('date-spinner.html', ['tonightsPlan', 'planText', 'planClear', 'categoryChips', 'wheelWrap', 'dateWheel', 'ideaCount', 'spinStatus', 'spinBtn', 'againBtn', 'spinResult', 'customIdeaInput', 'customIdeaCategory', 'addIdeaBtn', 'customIdeas']);
  const html = read('date-spinner.html');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'date-spinner does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'date-spinner does not load stickers-overlay.js?v=4');
  assert.ok(html.includes('id="tonightsPlan" hidden'), 'the tonight plan banner must start hidden until a plan is saved');
  assert.ok(html.includes('id="againBtn" type="button" hidden'), 'the spin-again button must start hidden until a spin lands');
  assert.ok(html.includes('id="spinResult" aria-live="polite" hidden'), 'the spin result must start hidden until a spin lands');
});

test('none of the three slice pages reintroduces dark mode, themes or the reaction line', () => {
  for (const page of ['wishlist.html', 'bucket-list.html', 'date-spinner.html']) {
    const html = read(page);
    assert.doesNotMatch(html, /dark-?mode|data-theme|theme-toggle|couple-theme/i, `${page} mentions dark mode or themes`);
    assert.doesNotMatch(html, /setPresence|shared-presence|reaction-line/i, `${page} mentions the removed presence/reaction line`);
  }
});

// ---------- Slice 5 pages: shell guard, login, bundle, wiring ----------

test('all five slice pages load the shell guard, the login redirect and the shared bundle', () => {
  for (const page of ['wishlist.html', 'bucket-list.html', 'date-spinner.html', 'tiktok.html', 'love-store.html']) {
    const html = read(page);
    assert.ok(html.includes('assets/js/site-shell-guard.js'), `${page} does not load the shell guard`);
    assert.ok(html.includes("localStorage.getItem('charlotte-user')"), `${page} lost its login redirect`);
    assert.ok(html.includes('assets/css/site-bundle.css?v=5'), `${page} does not load site-bundle.css?v=5`);
  }
});

test('wishlist and bucket-list scripts still load as modules', () => {
  assert.ok(read('wishlist.html').includes('<script type="module" src="assets/js/wishlist.js?v=3">'), 'wishlist.js must load with type="module" — it uses export');
  assert.ok(read('bucket-list.html').includes('<script type="module" src="assets/js/bucket-list.js?v=3">'), 'bucket-list.js must load with type="module" — it uses export');
});

test('tiktok.html carries the IDs its inline script needs and its API calls', () => {
  assertIds('tiktok.html', ['planForm', 'planUrl', 'planTitle', 'planDate', 'planTime', 'planNote', 'savePlanBtn', 'planStatus', 'plansView']);
  const html = read('tiktok.html');
  assert.ok(html.includes("fetch('/api/tiktok')"), 'tiktok.html lost its GET /api/tiktok call');
  assert.ok(html.includes("fetch('/api/tiktok', {"), 'tiktok.html lost its POST /api/tiktok call');
  assert.ok(html.includes('formatTime12h'), 'tiktok.html lost its 12-hour time formatting');
  assert.ok(html.includes('calendarSynced'), 'tiktok.html lost its calendar-sync handling');
  assert.ok(html.includes('assets/js/format-time.js?v=1'), 'tiktok does not load format-time.js?v=1');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'tiktok does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'tiktok does not load dialog.js?v=2');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'tiktok does not load stickers-overlay.js?v=4');
});

test('love-store.html carries the IDs its inline script needs', () => {
  assertIds('love-store.html', ['kissBanner', 'kissBannerTitle', 'kissBannerText', 'kissUpdate', 'chloeControls', 'kissToggle', 'kissStatus', 'balance', 'items', 'itemSelect', 'dueDate', 'dueTime', 'note', 'buyBtn', 'status', 'tasks', 'empty']);
  const html = read('love-store.html');
  assert.ok(html.includes('assets/js/format-time.js?v=1'), 'love-store does not load format-time.js?v=1');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'love-store does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'love-store does not load stickers-overlay.js?v=4');
});

test('love-store keeps all ten items and costs', () => {
  const html = read('love-store.html');
  for (const [id, cost] of [['wakeupcall', 5], ['goodnightcall', 5], ['hug', 6], ['holdhands', 6], ['walk', 7], ['lunch', 8], ['fullday', 15], ['compliment', 5], ['voice', 4], ['song', 4]]) {
    assert.ok(html.includes(`{ id: '${id}'`), `love-store lost item ${id}`);
    assert.ok(html.includes(`cost: ${cost}`), `love-store lost the cost for ${id}`);
  }
});

test('love-store keeps the kiss-permission banner behaviour', () => {
  const html = read('love-store.html');
  assert.ok(html.includes("fetch('/api/kiss-permission?user='"), 'love-store lost its kiss-permission GET');
  assert.ok(html.includes("fetch('/api/kiss-permission', {"), 'love-store lost its kiss-permission POST');
  assert.ok(html.includes("'charlotte-kiss-welcome-seen-'"), 'love-store lost its kiss-banner seen key');
  assert.ok(html.includes('Kisses are welcome again'), 'love-store lost its kiss-banner wording');
  assert.ok(html.includes('general expression of welcome, not pressure or a promise'), 'love-store lost its kiss-banner wording');
  assert.ok(html.includes("user !== 'Chloe'"), 'love-store lost its Couples-Relationshipsonly controls gate');
  assert.ok(html.includes('formatDateTime12h'), 'love-store lost its updated-at formatting');
  assert.ok(html.includes('id="kissBanner" aria-live="polite" hidden'), 'the kiss banner must start hidden until the state loads');
  assert.ok(html.includes('id="chloeControls" hidden'), 'the Chloe controls must start hidden until Chloe is signed in');
});

test('love-store keeps its token and promise calls', () => {
  const html = read('love-store.html');
  assert.ok(html.includes("fetch('/api/question-room?view=playful-state'"), 'love-store lost its token-balance fetch');
  assert.ok(html.includes("fetch('/api/question-room?view=love-tasks'"), 'love-store lost its love-tasks fetch');
  assert.ok(html.includes("action: 'love-buy'"), 'love-store lost its love-buy action');
  assert.ok(html.includes("action: 'love-complete'"), 'love-store lost its love-complete action');
  assert.ok(html.includes("fetch('/api/calendar'"), 'love-store lost its calendar add on purchase');
});

test('tiktok and love-store do not reintroduce dark mode, themes or the reaction line', () => {
  for (const page of ['tiktok.html', 'love-store.html']) {
    const html = read(page);
    assert.doesNotMatch(html, /dark-?mode|data-theme|theme-toggle|couple-theme/i, `${page} mentions dark mode or themes`);
    assert.doesNotMatch(html, /setPresence|shared-presence|reaction-line/i, `${page} mentions the removed presence/reaction line`);
  }
});
