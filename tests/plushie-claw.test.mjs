import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLUSHIES, RARE_IDS, STORAGE_KEY, SHELF_KEY, CURRENT_SHELF_VERSION,
  RARE_TOKEN_REWARD, TOKEN_REWARD, IDLE_MS, MAX_PLUSHIES_ON_PILE,
  MIN_PLUSHIES_ON_PILE, REFILL_MESSAGE, CLAW_Y, HINT_MESSAGE,
  createPile, topUpPile, randomPlushie, tokenRewardFor, gripChanceFor, pickPlushie, shouldHold,
  getPlushieById, plushiesFromShelf, updateShelf, applyCatch, loadShelf, saveShelf,
  loadPlushies, savePlushies, migratePlushiesToShelf, loadLegacyPlushies,
  shelfTotal, shelfUnique, clawGameState, clampClaw, clawPositionFromEvent, moveClaw,
} from '../assets/js/plushie-claw.js';

// Node has no localStorage — the shelf tests exercise the real load/save
// logic against a small in-memory store with the same string semantics.
if (typeof localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(String(key)) ? store.get(String(key)) : null),
    setItem: (key, value) => { store.set(String(key), String(value)); },
    removeItem: (key) => { store.delete(String(key)); },
    clear: () => { store.clear(); },
  };
}

const farApart = (pile) => pile.every((a, i) => pile.slice(i + 1).every((b) => Math.hypot(a.x - b.x, a.y - b.y) > 13));

test('PLUSHIES has 12 plushies with two rares', () => {
  assert.equal(PLUSHIES.length, 12);
  assert.equal(PLUSHIES.filter((p) => p.rare).length, 2);
  assert.deepEqual([...RARE_IDS].sort(), ['golden-teddy', 'unicorn']);
  assert.equal(new Set(PLUSHIES.map((p) => p.id)).size, 12);
  for (const p of PLUSHIES) {
    assert.ok(p.name.length > 0);
    assert.ok(p.emoji.length > 0);
  }
  assert.ok(PLUSHIES.some((p) => p.id === 'frog'));
});

test('createPile returns 5-8 spread-out plushies with valid ids (repeatable)', () => {
  for (let n = 0; n < 50; n += 1) {
    const pile = createPile();
    assert.ok(pile.length >= 5 && pile.length <= 8);
    for (const item of pile) {
      assert.equal(typeof item.id, 'string');
      assert.ok(PLUSHIES.some((p) => p.id === item.plushie.id));
      assert.ok(item.x >= 0 && item.x <= 100);
      assert.ok(item.y >= 0 && item.y <= 100);
    }
    assert.ok(farApart(pile));
  }
});

test('createPile is deterministic with a seeded random function', () => {
  const seeded = () => 0.5;
  assert.deepEqual(createPile(seeded), createPile(seeded));
});

test('topUpPile adds only the missing plushies, never overlapping and never over the cap', () => {
  const start = createPile().slice(0, 2);
  const filled = topUpPile(start);
  assert.ok(filled.length >= 5 && filled.length <= 8);
  assert.deepEqual(filled.slice(0, 2), start);
  assert.ok(farApart(filled));
  assert.equal(topUpPile([], Math.random, 99).length <= MAX_PLUSHIES_ON_PILE, true);
});

test('randomPlushie returns rares on low rolls and only commons otherwise', () => {
  let calls = 0;
  const fake = () => [0.01, 0.99, 0.5][calls++] ?? 0.5;
  assert.equal(randomPlushie(fake).id, 'unicorn');
  calls = 0;
  const fake2 = () => [0.99, 0.01, 0.5][calls++] ?? 0.5;
  assert.equal(randomPlushie(fake2).id, 'golden-teddy');
  for (let n = 0; n < 100; n += 1) assert.equal(randomPlushie(() => 0.5).rare, false);
});

test('tokenRewardFor returns 1 for common and 5 for rare', () => {
  assert.equal(tokenRewardFor({ rare: false }), 1);
  assert.equal(tokenRewardFor({ rare: true }), 5);
  assert.equal(RARE_TOKEN_REWARD, 5);
  assert.equal(TOKEN_REWARD, 1);
});

test('gripChanceFor is 1 dead centre, 0 far away, and falls with distance', () => {
  assert.equal(gripChanceFor(0), 1);
  assert.equal(gripChanceFor(6), 1);
  assert.equal(gripChanceFor(12), 0.75);
  assert.equal(gripChanceFor(18), 0.45);
  assert.equal(gripChanceFor(24), 0.2);
  assert.equal(gripChanceFor(25), 0);
  assert.equal(gripChanceFor(100), 0);
});

test('pickPlushie picks the nearest plushie and reports its grip chance', () => {
  const pile = [
    { id: 'a', plushie: PLUSHIES[0], x: 50, y: 62 },
    { id: 'b', plushie: PLUSHIES[1], x: 80, y: 62 },
  ];
  const picked = pickPlushie(pile, 51, 62);
  assert.equal(picked.item.id, 'a');
  assert.equal(picked.plushie.id, 'teddy');
  assert.equal(picked.distance, 1);
  assert.equal(picked.chance, 1);
});

test('pickPlushie returns null for an empty pile', () => {
  assert.equal(pickPlushie([], 50, 62), null);
});

test('shouldHold always holds dead centre, never far away, and uses random in between', () => {
  assert.equal(shouldHold(0), true);
  assert.equal(shouldHold(6), true);
  assert.equal(shouldHold(25), false);
  assert.equal(shouldHold(12, () => 0.5), true);
  assert.equal(shouldHold(12, () => 0.9), false);
});

test('getPlushieById finds a plushie and returns null for an unknown id', () => {
  assert.equal(getPlushieById('frog').name, 'Frog');
  assert.equal(getPlushieById('nope'), null);
});

test('plushiesFromShelf joins shelf entries with the catalogue and drops bad entries', () => {
  const joined = plushiesFromShelf([
    { id: 'frog', count: 2 },
    { id: 'unicorn', count: 1 },
    { id: 'nope', count: 1 },
    { id: 'frog', count: 0 },
    { id: 'frog', count: -1 },
    { id: 'frog', count: '2' },
  ]);
  assert.deepEqual(joined, [
    { id: 'frog', name: 'Frog', emoji: '🐸', rare: false, count: 2 },
    { id: 'unicorn', name: 'Unicorn', emoji: '🦄', rare: true, count: 1 },
  ]);
  assert.deepEqual(plushiesFromShelf(null), []);
  assert.deepEqual(plushiesFromShelf('nope'), []);
});

test('updateShelf increments an existing entry and adds a new one without mutating the input', () => {
  const before = [{ id: 'frog', count: 1 }];
  assert.deepEqual(updateShelf(before, 'frog'), [{ id: 'frog', count: 2 }]);
  assert.deepEqual(before, [{ id: 'frog', count: 1 }]);
  assert.deepEqual(updateShelf([], 'frog'), [{ id: 'frog', count: 1 }]);
});

test('applyCatch updates the shelf and returns the token reward', () => {
  assert.deepEqual(applyCatch([], 'frog'), { shelf: [{ id: 'frog', count: 1 }], reward: 1 });
  assert.deepEqual(applyCatch([], 'unicorn'), { shelf: [{ id: 'unicorn', count: 1 }], reward: 5 });
  assert.deepEqual(applyCatch([], 'nope'), { shelf: [{ id: 'nope', count: 1 }], reward: 0 });
});

test('loadShelf and saveShelf round-trip, and loadShelf rejects a bad version or bad entries', () => {
  localStorage.clear();
  assert.deepEqual(loadShelf(), []);
  saveShelf([{ id: 'frog', count: 2 }, { id: 'unicorn', count: 1 }]);
  assert.deepEqual(loadShelf(), [{ id: 'frog', count: 2 }, { id: 'unicorn', count: 1 }]);
  localStorage.setItem('charlotte-plushie-shelf-version', '999');
  assert.deepEqual(loadShelf(), []);
  localStorage.setItem('charlotte-plushie-shelf-version', String(CURRENT_SHELF_VERSION));
  localStorage.setItem(SHELF_KEY, JSON.stringify([{ id: 'frog', count: 2 }, { id: 'nope', count: 1 }, { id: 'unicorn', count: 0 }]));
  assert.deepEqual(loadShelf(), [{ id: 'frog', count: 2 }]);
  localStorage.setItem(SHELF_KEY, 'not json');
  assert.deepEqual(loadShelf(), []);
  localStorage.setItem(SHELF_KEY, JSON.stringify({ nope: true }));
  assert.deepEqual(loadShelf(), []);
});

test('loadPlushies and savePlushies round-trip a legacy id list', () => {
  localStorage.clear();
  assert.deepEqual(loadPlushies(), []);
  savePlushies(['frog', 'unicorn']);
  assert.deepEqual(loadPlushies(), ['frog', 'unicorn']);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(['frog', 'nope']));
  assert.deepEqual(loadPlushies(), ['frog']);
  localStorage.setItem(STORAGE_KEY, 'not json');
  assert.deepEqual(loadPlushies(), []);
});

test('migratePlushiesToShelf converts a legacy list and removes it', () => {
  localStorage.clear();
  assert.equal(migratePlushiesToShelf(), null);
  savePlushies(['frog', 'frog', 'unicorn']);
  assert.deepEqual(migratePlushiesToShelf(), [{ id: 'frog', count: 2 }, { id: 'unicorn', count: 1 }]);
  assert.deepEqual(loadPlushies(), []);
  assert.deepEqual(loadShelf(), [{ id: 'frog', count: 2 }, { id: 'unicorn', count: 1 }]);
});

test('loadLegacyPlushies reads the legacy list without removing it', () => {
  localStorage.clear();
  savePlushies(['frog']);
  assert.deepEqual(loadLegacyPlushies(), ['frog']);
  assert.deepEqual(loadPlushies(), ['frog']);
});

test('shelfTotal and shelfUnique count entries', () => {
  const shelf = [{ id: 'frog', count: 2 }, { id: 'unicorn', count: 1 }];
  assert.equal(shelfTotal(shelf), 3);
  assert.equal(shelfUnique(shelf), 2);
  assert.equal(shelfTotal([]), 0);
  assert.equal(shelfUnique([]), 0);
});

test('clawGameState starts centred with a pile, not busy, and a fresh interaction time', () => {
  const before = Date.now();
  const state = clawGameState();
  assert.equal(state.clawX, 50);
  assert.ok(state.pile.length >= 5);
  assert.equal(state.busy, false);
  assert.ok(state.lastInteraction >= before);
});

test('clawPositionFromEvent converts a tap into a clamped claw position', () => {
  const rect = { left: 100, width: 400 };
  assert.equal(clawPositionFromEvent({ clientX: 300 }, rect), 50);
  assert.equal(clawPositionFromEvent({ clientX: 0 }, rect), 4);
  assert.equal(clawPositionFromEvent({ clientX: 1000 }, rect), 96);
});

test('moveClaw moves within bounds and updates the interaction time', () => {
  const state = { clawX: 50, lastInteraction: 0 };
  assert.equal(moveClaw(state, 1), 56);
  assert.equal(moveClaw(state, -1), 50);
  state.clawX = 95;
  assert.equal(moveClaw(state, 1), 96);
  state.clawX = 5;
  assert.equal(moveClaw(state, -1), 4);
  assert.ok(state.lastInteraction > 0);
});

test('constants match the intended behaviour', () => {
  assert.equal(IDLE_MS, 12000);
  assert.equal(MAX_PLUSHIES_ON_PILE, 8);
  assert.equal(REFILL_MESSAGE, 'Fresh pile!');
});

test('new exports: pile minimum, claw height, hint and clamp', () => {
  assert.equal(MIN_PLUSHIES_ON_PILE, 5);
  assert.equal(CLAW_Y, 62);
  assert.equal(HINT_MESSAGE, 'Hold ◀ or ▶ to move the claw — or tap the glass — then hit DROP!');
  assert.equal(clampClaw(50), 50);
  assert.equal(clampClaw(0), 4);
  assert.equal(clampClaw(100), 96);
  assert.equal(clampClaw(-10), 4);
  assert.equal(clampClaw(200), 96);
});
