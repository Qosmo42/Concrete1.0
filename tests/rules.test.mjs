import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  escapeHtml,
  isUnknownAuthor,
  canDelete,
  emptyText,
  countText,
  charCounterText,
  formatMeta,
  itemHtml,
  itemClasses,
  findNewId
} from '../assets/js/rules.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const rulesHtml = read('rules.html');
const rulesJs = read('assets/js/rules.js');
const sw = read('sw.js');

/* ---------------- Delete permissions (unchanged contract) ---------------- */

test('Unknown-author items can be deleted by anyone, own items by their author only', () => {
  assert.equal(canDelete({ author: 'Unknown', text: 'x' }, 'Alex'), true);
  assert.equal(canDelete({ text: 'x' }, 'Chloe'), true);
  assert.equal(canDelete({ author: 'Alex', text: 'x' }, 'Alex'), true);
  assert.equal(canDelete({ author: 'Alex', text: 'x' }, 'Chloe'), false);
  assert.equal(canDelete({ author: 'Chloe', text: 'x' }, 'Chloe'), true);
});

test('isUnknownAuthor treats a missing author as Unknown', () => {
  assert.equal(isUnknownAuthor({}), true);
  assert.equal(isUnknownAuthor({ author: '' }), true);
  assert.equal(isUnknownAuthor({ author: 'Alex' }), false);
});

/* ---------------- Counts, empty states, counters ---------------- */

test('count text uses the singular for one item', () => {
  assert.equal(countText(0, 'rule', 'rules'), '0 rules');
  assert.equal(countText(1, 'rule', 'rules'), '1 rule');
  assert.equal(countText(4, 'boundary', 'boundaries'), '4 boundaries');
  assert.equal(countText(1, 'boundary', 'boundaries'), '1 boundary');
});

test('empty states invite adding the first one together', () => {
  assert.match(emptyText('rules'), /No rules yet/);
  assert.match(emptyText('boundaries'), /No boundaries yet/);
  assert.match(emptyText('rules'), /together/);
});

test('character counter shows used over max', () => {
  assert.equal(charCounterText(''), '0 / 500');
  assert.equal(charCounterText('hello'), '5 / 500');
  assert.equal(charCounterText('x'.repeat(500)), '500 / 500');
});

test('meta line shows author and date, author only when there is no date', () => {
  assert.equal(formatMeta({ author: 'Alex', date: '31/10/2026, 5:13:17 pm' }), 'By Alex • 31/10/2026, 5:13:17 pm');
  assert.equal(formatMeta({ author: 'Chloe' }), 'By Chloe');
  assert.equal(formatMeta({}), 'By Unknown');
});

/* ---------------- Item rendering ---------------- */

test('item HTML escapes text and author, numbers the item, and keeps delete for allowed users', () => {
  const html = itemHtml({ id: '1', text: '<b>no</b> secrets & lies', author: 'Alex', date: '31/10/2026' }, 'Alex', 2);
  assert.doesNotMatch(html, /<b>no<\/b>/, 'item text must be escaped');
  assert.match(html, /&lt;b&gt;no&lt;\/b&gt; secrets &amp; lies/);
  assert.match(html, /<span class="item-num"[^>]*>2<\/span>/, 'item should carry its number badge');
  assert.match(html, /By Alex • 31\/10\/2026/);
  assert.match(html, /Delete/, 'own item should offer delete');
});

test('item HTML omits the delete button for another user’s item', () => {
  const html = itemHtml({ id: '1', text: 'something', author: 'Chloe', date: '' }, 'Alex', 1);
  assert.doesNotMatch(html, /Delete/);
});

test('item classes mark a just-added item for the highlight flash', () => {
  assert.equal(itemClasses(true), 'item is-new');
  assert.equal(itemClasses(false), 'item');
});

test('findNewId spots the id that appeared after an add', () => {
  const prev = [{ id: 'a' }, { id: 'b' }];
  const next = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(findNewId(prev, next), 'c');
  assert.equal(findNewId(prev, prev), null);
  assert.equal(findNewId([], next), 'a');
});

test('escapeHtml neutralises markup', () => {
  assert.equal(escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
});

/* ---------------- Page wiring (file-level) ---------------- */

test('rules.html loads the extracted rules script and keeps the login guard', () => {
  assert.match(rulesHtml, /<script type="module" src="assets\/js\/rules\.js\?v=2"><\/script>/, 'page should load rules.js?v=2 as a module (rules.js uses export, so a classic script tag throws and nothing runs)');
  assert.match(rulesHtml, /localStorage\.getItem\('charlotte-user'\)/, 'login guard must stay');
  assert.doesNotMatch(rulesHtml, /fetch\('\/api\/rules'\)/, 'page logic should live in rules.js, not inline');
  assert.match(rulesJs, /fetch\('\/api\/rules'\)/, 'rules.js should fetch the rules API');
});

test('rules.html shows counts, a shared header line, and distinct panel accents', () => {
  assert.match(rulesHtml, /id="rulesCount"/, 'rules panel should have a count pill');
  assert.match(rulesHtml, /id="boundariesCount"/, 'boundaries panel should have a count pill');
  assert.match(rulesHtml, /id="rulesChip"/, 'header should have a rules summary chip');
  assert.match(rulesHtml, /id="boundariesChip"/, 'header should have a boundaries summary chip');
  assert.match(rulesHtml, /Agreed together, kept together/, 'header should explain the page is shared');
  assert.match(rulesHtml, /class="panel panel-rules"/, 'rules panel should carry its own accent class');
  assert.match(rulesHtml, /class="panel panel-boundaries"/, 'boundaries panel should carry its own accent class');
});

test('rules.html has loading skeletons, an error state, and Enter-to-add', () => {
  assert.match(rulesJs, /className = 'skeleton'/, 'loading state should render skeleton rows');
  assert.match(rulesJs, /className = 'load-error'/, 'failed fetch should render a friendly error state');
  assert.match(rulesJs, /Try again/, 'error state should offer a retry');
  assert.match(rulesHtml, /\.skeleton \{/, 'skeleton styling should exist on the page');
  assert.match(rulesHtml, /Enter to add · Shift\+Enter for a new line/, 'add hint should explain Enter to add');
  assert.match(rulesJs, /event\.key === 'Enter' && !event\.shiftKey/, 'Enter should add, Shift+Enter should make a new line');
  assert.match(rulesHtml, /id="rulesCounter"/, 'rules add box should have a character counter');
  assert.match(rulesHtml, /id="boundariesCounter"/, 'boundaries add box should have a character counter');
});

test('rules.html keeps the add buttons wired per section and the back-to-hub link', () => {
  assert.match(rulesHtml, /class="button add-button" data-section="rules"/);
  assert.match(rulesHtml, /class="button add-button" data-section="boundaries"/);
  assert.match(rulesHtml, /href="index\.html">← Back to hub<\/a>/);
});

/* ---------------- Service worker ---------------- */

test('service worker precaches rules.js and the cache name is bumped', () => {
  assert.match(sw, /\/assets\/js\/rules\.js\?v=2/, 'sw precache should include rules.js?v=2');
  assert.match(sw, /CACHE_NAME = 'couples-v48'/, 'cache should be bumped to v39 for the new precache entry');
});
