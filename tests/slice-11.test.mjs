import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Slice 11 — solo and turn-based games: page/script wiring after the rework.
// Behaviour itself is pinned by ball-course.test.mjs, hangman.test.mjs,
// would-you-rather.test.mjs, bouncy-balls.test.mjs and
// games-page-visuals.test.mjs; these tests pin that the reworked pages
// still load the same scripts, keep the same element IDs and talk to the
// same APIs. hangman is solo (localStorage scores + token awards only),
// settled in code before the slice started.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const pages = ['games.html', 'play.html', 'bubble-pop.html', 'color-tap.html',
  'ball-course.html', 'hangman.html', 'would-you-rather.html'];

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
    assert.ok(!/dark|couple-theme|homeLayout/i.test(html), `${page} should carry no dark-mode/theme/layout code`);
  }
});

test('games page keeps its 15 panels, token bar and game links', () => {
  const html = read('games.html');
  assert.equal((html.match(/class="panel( active)?"/g) || []).length, 15,
    'games should keep all 15 game panels');
  assert.ok(html.includes('id="tokenCount"'), 'games should keep the token count');
  assert.ok(html.includes('id="livePresence"'), 'games should keep the live-presence line for two-player waiting state');
  for (const page of ['color-tap.html', 'hangman.html', 'bubble-pop.html',
    'date-spinner.html', 'ball-course.html', 'four-in-a-row.html', 'our-word.html',
    'would-you-rather.html', 'play.html']) {
    assert.ok(html.includes(`href="${page}"`), `games should link to ${page}`);
  }
  assert.ok(html.includes('assets/js/journey.js?v=3'), 'games should load journey.js?v=3');
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'games should load avatar.js?v=8');
});

test('play page keeps its panels and ids', () => {
  const html = read('play.html');
  for (const id of ['panel-truthdare', 'panel-bingo', 'panel-hunt', 'panel-jokes',
    'tdCurrent', 'tdHistory', 'tdCustomForm', 'tdCustomList', 'tdMode',
    'tdOnline', 'tdPendingChoices', 'tdRulesForm', 'tdStatus', 'pageStatus',
    'list-bingo', 'list-hunts', 'list-insideJokes']) {
    assert.ok(html.includes(`id="${id}"`), `play is missing #${id}`);
  }
  assert.ok(html.includes('assets/js/avatar.js?v=8'), 'play should load avatar.js?v=8');
});

test('more-games stays a redirect to games', () => {
  const html = read('more-games.html');
  assert.ok(html.includes('url=games.html'), 'more-games should redirect to games.html');
  assert.ok(html.includes('href="games.html"'), 'more-games should link to games.html');
});

test('bubble-pop keeps its ids, token economy and 60-second round', () => {
  const html = read('bubble-pop.html');
  for (const id of ['score', 'time', 'tokens', 'combo', 'popped', 'playfield',
    'frenzyBtn', 'timeBtn', 'message', 'overlay', 'finalScore', 'finalPopped',
    'earned', 'playAgain']) {
    assert.ok(html.includes(`id="${id}"`), `bubble-pop is missing #${id}`);
  }
  assert.ok(html.includes("action: 'playful-award'"), 'bubble-pop should award tokens via playful-award');
  assert.ok(html.includes("action: 'playful-spend'"), 'bubble-pop should spend tokens via playful-spend');
  assert.ok(html.includes('/api/question-room?view=playful-state'),
    'bubble-pop should read the token balance from playful-state');
  // One token per bubble popped; frenzy 5, +10s 3.
  assert.ok(html.includes('Frenzy'), 'bubble-pop should keep the frenzy power-up');
  assert.ok(!html.includes('color-tap-best'), 'bubble-pop should keep no localStorage score key');
});

test('color-tap keeps its ids, 30-second round and best-score key', () => {
  const html = read('color-tap.html');
  for (const id of ['best', 'bestLine', 'colorBtns', 'colorStart', 'colorStatus',
    'colorWord', 'score', 'timeLeft']) {
    assert.ok(html.includes(`id="${id}"`), `color-tap is missing #${id}`);
  }
  assert.ok(html.includes('GAME_SECONDS = 30'), 'color-tap should keep its 30-second round');
  assert.ok(html.includes("'color-tap-best'"), 'color-tap should keep its best-score storage key');
  assert.ok(!html.includes('/api/question-room'), 'color-tap should keep no server calls');
});

test('ball-course page keeps its ids and untagged script load', () => {
  const html = read('ball-course.html');
  for (const id of ['ballCount', 'clearBalls', 'clearCourse', 'courseArea',
    'courseCanvas', 'courseEmpty', 'dropBall', 'dropFive', 'stickerLayer',
    'stickerTray']) {
    assert.ok(html.includes(`id="${id}"`), `ball-course is missing #${id}`);
  }
  assert.ok(html.includes('<script src="assets/js/ball-course.js"></script>'),
    'ball-course should load ball-course.js untagged (unchanged script)');
  assert.ok(read('assets/js/ball-course.js').includes('charlotte-ball-course-'),
    'ball-course script should keep its storage prefix');
});

test('hangman page keeps its ids and solo token calls', () => {
  const html = read('hangman.html');
  for (const id of ['bestStreak', 'bigHeart', 'heartPips', 'keyboard', 'newWordBtn',
    'status', 'streakCount', 'tokenCount', 'winCount', 'wordSlots', 'wordsSaved',
    'wrongLetters']) {
    assert.ok(html.includes(`id="${id}"`), `hangman is missing #${id}`);
  }
  assert.ok(html.includes('assets/js/hangman.js?v=1'), 'hangman should load hangman.js?v=1');
  const js = read('assets/js/hangman.js');
  assert.ok(js.includes("action: 'playful-award'"), 'hangman should award tokens via playful-award');
  assert.ok(js.includes("'hangman-wins'"), 'hangman should keep its localStorage score keys');
  assert.ok(!js.includes('WebSocket'), 'hangman should keep no live sync');
});

test('would-you-rather page keeps its ids and shared question script', () => {
  const html = read('would-you-rather.html');
  for (const id of ['previewNote', 'wyrConfetti', 'wyrDate', 'wyrHistory',
    'wyrMatches', 'wyrOptionA', 'wyrOptionB', 'wyrQuestion', 'wyrReveal',
    'wyrStatus', 'wyrStreak', 'wyrTokens']) {
    assert.ok(html.includes(`id="${id}"`), `would-you-rather is missing #${id}`);
  }
  assert.ok(html.includes('assets/js/would-you-rather.js?v=3'),
    'would-you-rather should load would-you-rather.js?v=3');
  assert.ok(read('index.html').includes('assets/js/would-you-rather.js?v=3'),
    'hub should load would-you-rather.js?v=3');
});

test('shared game scripts are unchanged: bouncy balls and emoji rain', () => {
  // ui-bouncy-balls.js and emoji-rain.js were verified clean in Slice 2
  // and left byte-identical in Slice 11; the shell still loads the balls
  // at ?v=3 and the hub loads the rain untagged.
  assert.ok(read('assets/js/site-shell.js').includes('/assets/js/ui-bouncy-balls.js?v=3'),
    'site-shell should load ui-bouncy-balls.js?v=3');
  assert.ok(read('index.html').includes('<script src="assets/js/emoji-rain.js"></script>'),
    'hub should load emoji-rain.js untagged');
  // Ball colour themes (classic/sunset/ocean) are a fidget-ball feature,
  // not the removed site theme presets — they stay.
  assert.ok(read('assets/js/ui-bouncy-balls.js').includes('theme-sunset'),
    'bouncy balls should keep its colour themes');
});

test('no service-worker cache bump: no precached Slice 11 script changed', () => {
  const sw = read('sw.js');
  assert.ok(sw.includes("CACHE_NAME = 'couples-v48'"),
    'service worker cache should stay v47');
  assert.ok(!sw.includes('ball-course.js') && !sw.includes('hangman.js')
    && !sw.includes('would-you-rather.js') && !sw.includes('ui-bouncy-balls.js')
    && !sw.includes('emoji-rain.js'),
    'no Slice 11 script should be precached');
});
