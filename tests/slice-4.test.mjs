import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OPEN_WHEN_LETTERS,
  formatOpenedDate,
  escapeHtml as escapeHtmlLetters,
} from '../assets/js/open-when-letters.js';
import {
  mergeFound,
  secretsProgress,
  stageLabel,
  createSecretsState,
} from '../assets/js/secrets.js';
import {
  findNewId,
} from '../assets/js/rules.js';
import {
  isValidGuess,
} from '../assets/js/our-word.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// ---------- Slice 4 wiring: the four rewritten scripts ----------

test('the four slice pages load the rewritten scripts at their new versions', () => {
  assert.ok(read('open-when.html').includes('open-when-letters.js?v=1'), 'open-when does not import open-when-letters.js?v=1');
  assert.ok(read('secrets.html').includes('assets/js/secrets.js?v=2'), 'secrets does not load secrets.js?v=2');
  assert.ok(read('rules.html').includes('assets/js/rules.js?v=2'), 'rules does not load rules.js?v=2');
  assert.ok(read('our-word.html').includes('assets/js/our-word.js?v=4'), 'our-word does not load our-word.js?v=4');
});

test('the service worker precaches the rewritten scripts on cache v42', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"), 'service worker cache is not v42');
  assert.ok(sw.includes("'/assets/js/rules.js?v=2'"), 'precache is missing rules.js?v=2');
  assert.ok(sw.includes("'/assets/js/secrets.js'"), 'precache is missing secrets.js');
});

test('the rewrites keep their shared-code links and live protocol', () => {
  // secrets.js still gets the journey through its import, not a copy.
  assert.ok(read('assets/js/secrets.js').includes("from './journey.js'"), 'secrets.js lost its journey.js import');
  // our-word.js still talks to the room with the same actions and session.
  const word = read('assets/js/our-word.js');
  assert.ok(word.includes("action: 'our-word-guess'"), 'our-word.js lost the our-word-guess action');
  assert.ok(word.includes("action: 'playful-award'"), 'our-word.js lost the token award action');
  assert.ok(word.includes("LIVE_SESSION = '2000-01-04'"), 'our-word.js lost its live session date');
  assert.ok(word.includes('view=our-word'), 'our-word.js lost its live state fetch');
});

test('none of the four rewrites reintroduces dark mode, themes or the reaction line', () => {
  for (const file of ['assets/js/open-when-letters.js', 'assets/js/secrets.js', 'assets/js/rules.js', 'assets/js/our-word.js']) {
    const src = read(file);
    assert.doesNotMatch(src, /darkMode|couple-theme/, `${file} mentions dark mode or themes`);
    assert.doesNotMatch(src, /setPresence|shared-presence/, `${file} mentions the removed presence line`);
  }
});

// ---------- Open when: letters are the stored letters, word for word ----------

test('the built-in letters match data/open-when.json exactly', () => {
  const stored = JSON.parse(read('data/open-when.json')).letters;
  assert.equal(OPEN_WHEN_LETTERS.length, 8, 'eight letter shells for Alex to fill in');
  assert.deepEqual(OPEN_WHEN_LETTERS, stored, 'built-in fallback letters drifted from the stored letters');
});

test('open-when escapeHtml neutralises markup', () => {
  assert.equal(escapeHtmlLetters('<b>hi</b> & "bye"'), '&lt;b&gt;hi&lt;/b&gt; &amp; &quot;bye&quot;');
  assert.equal(escapeHtmlLetters(null), '');
});

test('opened dates fall back to the raw value when they cannot be parsed', () => {
  assert.equal(formatOpenedDate('2026-11-27T00:00:00.000Z'), '27 Nov 2026');
  assert.equal(formatOpenedDate('not a date'), 'not a date');
  assert.equal(formatOpenedDate(''), '');
});

// ---------- Secrets: merge + stage labels ----------

test('mergeFound reports new finds and dedupes', () => {
  const state = createSecretsState();
  assert.equal(mergeFound(state, ['w1', 'w2']), true, 'first finds should report a change');
  assert.deepEqual(state.found, ['w1', 'w2']);
  assert.equal(mergeFound(state, ['w2']), false, 'a repeat find should report no change');
  assert.deepEqual(state.found, ['w1', 'w2']);
  assert.equal(mergeFound(state, []), false, 'no ids should report no change');
});

test('stageLabel names each stage and the finished state', () => {
  assert.equal(stageLabel(secretsProgress({ found: [] })), 'Stage 1 of 3 · Find the three hidden whispers');
  assert.equal(stageLabel(secretsProgress({ found: ['w1', 'w2', 'w3'] })), 'Stage 2 of 3 · Solve the riddle');
  assert.equal(stageLabel(secretsProgress({ found: ['w1', 'w2', 'w3', 'riddle'] })), 'Stage 3 of 3 · Catch the five glimmers of starlight');
  assert.equal(stageLabel(secretsProgress({ found: ['w1', 'w2', 'w3', 'riddle', '1', '2', '3', '4', '5'] })), 'All secrets found! 🎉');
});

// ---------- Rules: findNewId null case ----------

test('findNewId returns null when nothing was added', () => {
  assert.equal(findNewId([{ id: 'a' }], [{ id: 'a' }]), null);
  assert.equal(findNewId([], []), null);
  assert.equal(findNewId(null, null), null);
});

// ---------- Our Word: uppercase guesses are valid ----------

test('isValidGuess accepts an answer in any case', () => {
  assert.equal(isValidGuess('HEART'), true, 'uppercase answer should be valid');
  assert.equal(isValidGuess('Heart'), true, 'mixed-case answer should be valid');
  assert.equal(isValidGuess('zzzzz'), false, 'a non-word should still be rejected');
});

// ---------- Slice 4 pages: the IDs their scripts need ----------

function assertIds(page, ids) {
  const html = read(page);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `${page} is missing #${id}`);
  }
}

test('journal.html carries the IDs its inline script needs', () => {
  assertIds('journal.html', ['journalTitle', 'journalBody', 'journalSave', 'journalStatus', 'journalEntries', 'journalEmpty']);
  const html = read('journal.html');
  assert.ok(html.includes('assets/js/format-time.js?v=1'), 'journal does not load format-time.js?v=1');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'journal does not load dialog.js?v=2');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'journal does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'journal does not load stickers-overlay.js?v=4');
  assert.ok(html.includes('async function postJson'), 'journal lost its postJson helper');
  assert.ok(html.includes('[hidden] { display: none !important; }'), 'journal lost its [hidden] rule for the empty state');
});

test('our-word.html carries the IDs our-word.js needs', () => {
  assertIds('our-word.html', ['wordBoard', 'wordKeyboard', 'wordStatus', 'tokenCount', 'streakCount', 'bestStreak', 'wordShare', 'wordDate', 'wordConfetti', 'wordTheirProgress']);
  const html = read('our-word.html');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'our-word does not load avatar.js?v=8');
  assert.ok(html.includes('.swatch-correct'), 'our-word lost its swatch-correct class');
  assert.ok(html.includes('id="wordShare" style="display:none"'), 'wordShare must start hidden until the script reveals it');
});

test('secrets.html carries the IDs secrets.js needs', () => {
  assertIds('secrets.html', ['stageBanner', 'huntArea', 'foundCount', 'clue-w1', 'clue-w2', 'clue-w3', 'riddleCard', 'riddleText', 'riddleAnswer', 'riddleSubmit', 'riddleHintBtn', 'riddleHint', 'secretBox', 'huntStatus', 'journey', 'journeyStops', 'journeyWords', 'journeyReveal', 'journeyFinalWords', 'journeyStart']);
  const html = read('secrets.html');
  assert.ok(html.includes('.at-w1'), 'secrets lost its at-w1 hotspot position class');
  for (const id of ['w1', 'w2', 'w3', '1', '2', '3', '4', '5']) {
    assert.ok(html.includes(`data-id="${id}"`), `secrets lost hotspot data-id ${id}`);
  }
  assert.ok(html.includes('class="hotspot glimmer at-g1" style="display:none"'), 'glimmers must start hidden until the script reveals them');
});

test('none of the three rewritten pages reintroduces dark mode, themes or the reaction line', () => {
  for (const page of ['journal.html', 'our-word.html', 'secrets.html']) {
    const html = read(page);
    assert.doesNotMatch(html, /dark-?mode|data-theme|theme-toggle|couple-theme/i, `${page} mentions dark mode or themes`);
    assert.doesNotMatch(html, /setPresence|shared-presence|reaction-line/i, `${page} mentions the removed presence/reaction line`);
  }
});

// ---------- Slice 4 pages, part 2: open-when, rules, messages ----------

test('open-when.html carries the IDs its inline script needs', () => {
  assertIds('open-when.html', ['countBanner', 'envelopeGrid', 'alexNote', 'overlay', 'letterEmoji', 'letterTitle', 'letterBody', 'letterWritten', 'editArea', 'editText', 'editStatus', 'saveEditBtn', 'cancelEditBtn', 'editBtn', 'sealBtn']);
  const html = read('open-when.html');
  assert.ok(html.includes("from './assets/js/open-when-letters.js?v=1'"), 'open-when does not import open-when-letters.js?v=1');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'open-when does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'open-when does not load stickers-overlay.js?v=4');
  assert.ok(html.includes('function renderAll()'), 'open-when lost its renderAll helper');
  assert.ok(html.includes("fetch('/api/open-when'"), 'open-when lost its letters fetch');
  assert.ok(html.includes("action: 'edit'"), 'open-when lost its letter edit action');
  assert.ok(html.includes('id="editBtn" type="button" style="display:none"'), 'editBtn must start hidden until a letter is opened by Alex');
  assert.ok(!html.includes('id="overlay" class="overlay open"'), 'the letter overlay must start closed');
});

test('rules.html carries the IDs rules.js needs', () => {
  assertIds('rules.html', ['rulesChip', 'boundariesChip', 'rulesHeading', 'rulesCount', 'rulesInput', 'rulesCounter', 'rulesList', 'boundariesHeading', 'boundariesCount', 'boundariesInput', 'boundariesCounter', 'boundariesList']);
  const html = read('rules.html');
  assert.ok(html.includes('assets/js/rules.js?v=2'), 'rules does not load rules.js?v=2');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'rules does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'rules does not load dialog.js?v=2');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'rules does not load stickers-overlay.js?v=4');
  assert.ok(html.includes('/* Panels */'), 'rules lost its Panels CSS section');
  assert.ok(html.includes('data-section="rules"'), 'rules lost its rules add button');
  assert.ok(html.includes('data-section="boundaries"'), 'rules lost its boundaries add button');
});

test('messages.html carries the IDs its inline notes script needs', () => {
  assertIds('messages.html', ['noteAuthor', 'noteTitle', 'noteBody', 'addNote', 'notesList']);
  const html = read('messages.html');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'messages does not load avatar.js?v=8');
  assert.ok(html.includes('assets/js/dialog.js?v=2'), 'messages does not load dialog.js?v=2');
  assert.ok(html.includes('assets/js/stickers-overlay.js?v=4'), 'messages does not load stickers-overlay.js?v=4');
  assert.ok(html.includes('async function postNotes(payload)'), 'messages lost its postNotes helper');
  assert.ok(html.includes("fetch('/api/notes')"), 'messages lost its notes load');
  assert.ok(html.includes("action: 'delete'"), 'messages lost its delete action');
  assert.ok(html.includes("action: 'edit'"), 'messages lost its edit action');
  assert.ok(html.includes("action: lock ? 'lock' : 'unlock'"), 'messages lost its lock/unlock action');
  assert.ok(html.includes("fetch('/api/profile?user='"), 'messages lost its profile picture fetch');
  assert.ok(html.includes("'charlotte-avatar-'"), 'messages lost its avatar cache key');
});

test('none of the three part 2 pages reintroduces dark mode, themes or the reaction line', () => {
  for (const page of ['open-when.html', 'rules.html', 'messages.html']) {
    const html = read(page);
    assert.doesNotMatch(html, /dark-?mode|data-theme|theme-toggle|couple-theme/i, `${page} mentions dark mode or themes`);
    assert.doesNotMatch(html, /setPresence|shared-presence|reaction-line/i, `${page} mentions the removed presence/reaction line`);
  }
});
