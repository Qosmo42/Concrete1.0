import assert from "node:assert/strict";
import { allocateBeds, DEFAULT_PARAMS, DEFAULT_ZONES, simulateEuler } from "./seir.ts";

const base = simulateEuler(DEFAULT_PARAMS, false);

assert.equal(Math.round(base.peakI), 9716, `Expected peak I 9716, got ${base.peakI}`);
assert.equal(Math.round(base.peakIDay), 110, `Expected peak I day 110, got ${base.peakIDay}`);
assert.equal(Math.round(base.peakH), 439, `Expected peak H 439, got ${base.peakH}`);
assert.equal(Math.round(base.peakHDay), 111, `Expected peak H day 111, got ${base.peakHDay}`);
assert.ok(Math.abs(base.attackRate * 100 - 82.26) < 0.2, `Attack rate mismatch: ${base.attackRate}`);
assert.equal(Math.round(base.sEnd), 17737, `Expected S(300)=17737, got ${base.sEnd}`);
assert.ok(base.maxDrift < 1e-9, `Drift too high: ${base.maxDrift}`);
assert.equal(Math.round(base.overStart ?? -1), 95, `Overload start mismatch: ${base.overStart}`);
assert.equal(Math.round(base.overEnd ?? -1), 128, `Overload end mismatch: ${base.overEnd}`);
assert.equal(Math.round(base.daysOver), 33, `Days over mismatch: ${base.daysOver}`);
assert.equal(Math.round(base.shortfall), 111, `Shortfall mismatch: ${base.shortfall}`);
assert.equal(Math.round(base.buildByDay ?? -1), 85, `Build-by day mismatch: ${base.buildByDay}`);

const d40 = simulateEuler({ ...DEFAULT_PARAMS, intDay: 40, intEff: 33 }, true);
const d80 = simulateEuler({ ...DEFAULT_PARAMS, intDay: 80, intEff: 33 }, true);
const d100 = simulateEuler({ ...DEFAULT_PARAMS, intDay: 100, intEff: 33 }, true);
assert.equal(Math.round(d40.peakH), 128, `Day 40 peak H mismatch: ${d40.peakH}`);
assert.equal(Math.round(d80.peakH), 227, `Day 80 peak H mismatch: ${d80.peakH}`);
assert.equal(Math.round(d100.peakH), 398, `Day 100 peak H mismatch: ${d100.peakH}`);
assert.equal(Math.round(d100.daysOver), 20, `Day 100 days over mismatch: ${d100.daysOver}`);

const alloc = allocateBeds(DEFAULT_PARAMS.beds, base.peakH, DEFAULT_ZONES);
assert.equal(Math.round(alloc.wsGreedy), 111, `Greedy shortfall mismatch: ${alloc.wsGreedy}`);
assert.equal(Math.round(alloc.wsEqual), 186, `Equal shortfall mismatch: ${alloc.wsEqual}`);
assert.equal(Math.round(alloc.wsProportional), 252, `Proportional shortfall mismatch: ${alloc.wsProportional}`);
assert.ok(Math.abs(alloc.pctLowerVsEqual - 40.6) < 0.2, `Pct lower mismatch: ${alloc.pctLowerVsEqual}`);

console.log("ALL SURGEWATCH ENGINE UNIT TESTS PASSED");
