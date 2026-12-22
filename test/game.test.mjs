import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAY, STEPS, rng, drawMove, limitFor, valueOf, lotsToGrams, gramsToLots,
  worstLoss, safeGrams, pointsFor, pricePath, mtmAt, playDay,
} from "../src/game.js";

// 10 kg vault, gold at ₹13,000 a gram (₹1,30,000 per 10 g, the unit the maths uses): worth ₹13 crore.
const grams = 10_000;
const open = 1_30_000;

test("same seed, same moves; every move inside the range in 0.5% steps", () => {
  const a = rng(42), b = rng(42);
  for (let i = 0; i < 500; i++) {
    const range = [2, 4, 8][i % 3];
    const m = drawMove(a, range);
    assert.equal(m, drawMove(b, range));
    assert.ok(m >= -range && m <= range, `${m} in ±${range}`);
    assert.equal(m * 2, Math.round(m * 2));
    assert.ok(!Object.is(m, -0));
  }
});

test("MCX lots: GOLD is 1 kg, GOLD Mini is 100 g", () => {
  assert.equal(lotsToGrams(6, 2), 6200);
  assert.deepEqual(gramsToLots(6300), { gold: 6, mini: 3 });
  assert.deepEqual(gramsToLots(900), { gold: 0, mini: 9 });
  assert.equal(valueOf(grams, open), 13_00_00_000);
});

test("the day's prices: open to close in whole rupees, ending on the day's move", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed), check = rng(seed);
    const path = pricePath(r, open, DAY.range);
    assert.equal(path.length, STEPS + 1);
    assert.equal(path[0], open);
    for (const p of path) assert.ok(Number.isInteger(p) && p > 0);
    const move = drawMove(check, DAY.range); // the path draws the day's move first
    assert.equal(path[STEPS], Math.round(open * (1 + move / 100)));
  }
});

test("the price goes both ways during the day (not a straight line)", () => {
  const path = pricePath(rng(3), open, DAY.range);
  const ups = path.slice(1).filter((p, i) => p > path[i]).length;
  const downs = path.slice(1).filter((p, i) => p < path[i]).length;
  assert.ok(ups > 0 && downs > 0, `${ups} up, ${downs} down`);
});

test("Budget day: ±4%, board's maximum 1.5% (₹19,50,000); smallest safe hedge 6 GOLD + 3 GOLD Mini", () => {
  const limit = limitFor(valueOf(grams, open), DAY.limitPct);
  assert.equal(limit, 19_50_000);
  // 6.2 kg hedged leaves 3.8 kg: a 4% fall loses 3,800 × 13,000 × 4% = ₹19,76,000 (over).
  assert.equal(worstLoss(grams, open, 4, 6200), 19_76_000);
  // 6.3 kg hedged leaves 3.7 kg: ₹19,24,000 (within).
  assert.equal(worstLoss(grams, open, 4, 6300), 19_24_000);
  assert.equal(safeGrams(grams, open, DAY.range, limit), 6300);
});

test("MTM at the close: a short pays MCX when gold closes higher", () => {
  // Gold ₹13,000 → ₹13,520 a gram (+4%), 6.2 kg sold: pay MCX 6,200 × ₹520 = ₹32,24,000.
  const path = [1_30_000, 1_31_200, 1_29_400, 1_35_200];
  assert.equal(mtmAt(6200, open, 1_31_200), -7_44_000); // if settled mid-day
  const d = playDay({ grams, path, hedgedGrams: 6200, day: DAY });
  assert.equal(d.mtm, -32_24_000);
  assert.equal(d.inventoryChange, 52_00_000);
  assert.equal(d.netChange, 19_76_000);
  assert.equal(d.movePct, 4);
  assert.equal(d.hedgePct, 62);
  assert.equal(d.limit, 19_50_000);
  assert.equal(d.breached, false);
  assert.equal(d.points, 69); // 50 + round(38 / 2)
  assert.equal(d.safeGrams, 6300);
});

test("MTM at the close: MCX pays you when gold closes lower; a big enough fall still breaks the board's maximum", () => {
  // Gold falls 4%, 6 kg sold: gold −₹52,00,000, MCX pays +₹31,20,000, net −₹20,80,000 (over ₹19,50,000).
  const d = playDay({ grams, path: [1_30_000, 1_28_000, 1_24_800], hedgedGrams: 6000, day: DAY });
  assert.equal(d.inventoryChange, -52_00_000);
  assert.equal(d.mtm, 31_20_000);
  assert.equal(d.netChange, -20_80_000);
  assert.equal(d.breached, true);
  assert.equal(d.points, 0);
});

test("net loss exactly at the board's maximum is within it", () => {
  // 4% fall with 6.25 kg hedged loses exactly 1.5%.
  const d = playDay({ grams, path: [1_30_000, 1_24_800], hedgedGrams: 6250, day: DAY });
  assert.equal(d.netChange, -19_50_000);
  assert.equal(d.breached, false);
});

test("no futures sold: no MTM, and no −0", () => {
  const d = playDay({ grams, path: [1_30_000, 1_31_000, 1_29_000], hedgedGrams: 0, day: DAY });
  assert.ok(Object.is(d.mtm, 0));
  assert.equal(d.netChange, d.inventoryChange);
});

test("points: 0 when breached, 50–100 when within the board's maximum", () => {
  assert.equal(pointsFor(100, false), 50);
  assert.equal(pointsFor(0, false), 100);
  assert.equal(pointsFor(10, true), 0);
});
