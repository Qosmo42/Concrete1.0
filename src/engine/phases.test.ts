import assert from "node:assert/strict";
import {
  computeAllocationOverTime,
  DEFAULT_MC_RANGES,
  fitBetaGoldenSection,
  runMonteCarlo,
  searchInterventions,
  simulateBedTypes,
  simulateDailyNewCases,
  simulateEulerCustomDt,
  simulateRK4,
  solveFinalSizeBisection,
} from "./analysis.ts";
import {
  allocateBeds,
  DEFAULT_PARAMS,
  DEFAULT_ZONES,
  simulateEuler,
} from "./seir.ts";

console.log("=== BASE REGRESSION TESTS ===");
const base = simulateEuler(DEFAULT_PARAMS, false);
console.log(
  `peakI=${Math.round(base.peakI)} (d${Math.round(base.peakIDay)}), peakH=${Math.round(base.peakH)} (d${Math.round(base.peakHDay)}), attack=${(base.attackRate * 100).toFixed(2)}%, S(300)=${Math.round(base.sEnd)}, drift=${base.maxDrift.toExponential(3)}`
);
console.log(
  `overLimit: d${base.overStart?.toFixed(1)} to d${base.overEnd?.toFixed(1)} (${base.daysOver.toFixed(1)}d), shortfall=${base.shortfall.toFixed(2)}, buildBy=d${base.buildByDay?.toFixed(1)}`
);
assert.equal(Math.round(base.peakI), 9716);
assert.equal(Math.round(base.peakIDay), 110);
assert.equal(Math.round(base.peakH), 439);
assert.equal(Math.round(base.peakHDay), 111);
assert.equal(Math.round(base.sEnd), 17737);
assert.ok(base.maxDrift < 1e-9);
assert.equal(Math.round(base.daysOver), 33);
assert.equal(Math.round(base.shortfall), 111);
assert.equal(Math.round(base.buildByDay ?? -1), 85);

const d40 = simulateEuler({ ...DEFAULT_PARAMS, intDay: 40, intEff: 33 }, true);
const d80 = simulateEuler({ ...DEFAULT_PARAMS, intDay: 80, intEff: 33 }, true);
const d100 = simulateEuler({ ...DEFAULT_PARAMS, intDay: 100, intEff: 33 }, true);
console.log(`33% cut: d40=${Math.round(d40.peakH)}, d80=${Math.round(d80.peakH)}, d100=${Math.round(d100.peakH)} (${d100.daysOver.toFixed(1)}d over)`);
assert.equal(Math.round(d40.peakH), 128);
assert.equal(Math.round(d80.peakH), 227);
assert.equal(Math.round(d100.peakH), 398);

const peakAlloc = allocateBeds(DEFAULT_PARAMS.beds, base.peakH, DEFAULT_ZONES);
console.log(`Peak alloc shortfall: priority=${peakAlloc.wsGreedy.toFixed(2)}, equal=${peakAlloc.wsEqual.toFixed(2)}, prop=${peakAlloc.wsProportional.toFixed(2)} (${peakAlloc.pctLowerVsEqual.toFixed(1)}% lower)`);
assert.equal(Math.round(peakAlloc.wsGreedy), 111);
assert.equal(Math.round(peakAlloc.wsEqual), 186);
assert.equal(Math.round(peakAlloc.wsProportional), 252);

console.log("\n=== PHASE 1: ALLOCATION OVER TIME ===");
const aot = computeAllocationOverTime(base, DEFAULT_PARAMS.beds, DEFAULT_ZONES);
console.log(
  `Day 111 dynamic given: ${aot.day111.givenDynamic.map((x) => x.toFixed(1)).join(" / ")}, ws=${aot.day111.wsDynamic.toFixed(2)}`
);
console.log(
  `Total weighted unmet bed-days: priority(dyn)=${aot.totalWsPriorityDynamic.toFixed(1)}, priority(static)=${aot.totalWsPriorityStatic.toFixed(1)}, equal=${aot.totalWsEqual.toFixed(1)}`
);
assert.equal(aot.priorityNeverWorseThanEqual, true);
assert.ok(Math.abs(aot.day111.wsDynamic - 110.6) < 1.5);

console.log("\n=== PHASE 2: VALIDATION ===");
const zBis = solveFinalSizeBisection(base.r0);
const rk4 = simulateRK4(DEFAULT_PARAMS, 0.05);
const dtRows = [1, 0.5, 0.1, 0.05].map((dt) => simulateEulerCustomDt(DEFAULT_PARAMS, dt));
console.log(`Final size bisection: ${(zBis * 100).toFixed(2)}% vs sim ${(base.attackRate * 100).toFixed(2)}%`);
console.log(`RK4(dt=0.05): peakI=${rk4.peakI.toFixed(2)} vs Euler(dt=0.1)=${base.peakI.toFixed(2)} (${((Math.abs(base.peakI - rk4.peakI) / rk4.peakI) * 100).toFixed(2)}% apart)`);
for (const r of dtRows) {
  console.log(`  dt=${r.dt}: peakI=${Math.round(r.peakI)} (d${r.peakIDay.toFixed(1)}), peakH=${Math.round(r.peakH)}, drift=${r.maxDrift.toExponential(2)}`);
}
assert.ok(Math.abs(zBis * 100 - 82.2) < 0.1);
assert.ok(Math.abs(Math.round(rk4.peakI) - 9695) <= 5);

console.log("\n=== PHASE 3: MONTE CARLO ===");
const mcZero = runMonteCarlo(
  DEFAULT_PARAMS,
  {
    betaMin: 0.3, betaMax: 0.3,
    incMin: 5.2, incMax: 5.2,
    infMin: 7.0, infMax: 7.0,
    hospMin: 4.0, hospMax: 4.0,
    losMin: 8.0, losMax: 8.0,
  },
  20,
  12345
);
console.log(`Zero-width band peak: p10=${mcZero.peakP10.toFixed(2)}, p50=${mcZero.peakP50.toFixed(2)}, p90=${mcZero.peakP90.toFixed(2)}`);
assert.ok(Math.abs(mcZero.peakP50 - 439) <= 2);

const mcDefault = runMonteCarlo(DEFAULT_PARAMS, DEFAULT_MC_RANGES, 300, 202604);
console.log(
  `Default 300 runs: p10=${Math.round(mcDefault.peakP10)}, p50=${Math.round(mcDefault.peakP50)}, p90=${Math.round(mcDefault.peakP90)}, exceed=${mcDefault.pctExceedLimit.toFixed(1)}%`
);

console.log("\n=== PHASE 4: INTERVENTION FINDER ===");
const grid = searchInterventions(DEFAULT_PARAMS);
const d40c35 = grid.peakGrid[grid.cuts.indexOf(35)][grid.days.indexOf(40)];
const d80c35 = grid.peakGrid[grid.cuts.indexOf(35)][grid.days.indexOf(80)];
const d100c35 = grid.peakGrid[grid.cuts.indexOf(35)][grid.days.indexOf(100)];
console.log(`35% cut peaks: d40=${d40c35.toFixed(1)}, d80=${d80c35.toFixed(1)}, d100=${d100c35.toFixed(1)}`);
console.log(`Best smallest cut: ${JSON.stringify(grid.bestSmallestCut)}`);
console.log(`Best latest day:   ${JSON.stringify(grid.bestLatestDay)}`);
assert.ok(d40c35 <= 328);
assert.ok(d80c35 <= 328);
assert.ok(d100c35 > 328);

console.log("\n=== PHASE 6: FIT BETA TO DATA ===");
const synth = simulateDailyNewCases(DEFAULT_PARAMS, 0.3, 60, 1.0);
const pts = Array.from({ length: 40 }, (_, i) => ({ day: i + 10, newCases: synth[i + 10] }));
const fit = fitBetaGoldenSection(pts, DEFAULT_PARAMS, 1.0);
console.log(`Fitted beta=${fit.fittedBeta.toFixed(5)} (true 0.30000, err=${((Math.abs(fit.fittedBeta - 0.3) / 0.3) * 100).toFixed(3)}%), R0=${fit.impliedR0.toFixed(3)}, RMSE=${fit.rmse.toFixed(4)}`);
assert.ok(Math.abs(fit.fittedBeta - 0.3) / 0.3 < 0.01);

console.log("\n=== PHASE 7: BED TYPES ===");
const singleBt = simulateBedTypes(DEFAULT_PARAMS, [
  { id: "all", name: "All beds", share: 1.0, stayDays: 8, available: 328 },
]);
console.log(`Single bed type peak=${singleBt[0].peakDemand.toFixed(2)} (d${Math.round(singleBt[0].peakDay)}), shortfall=${singleBt[0].shortfall.toFixed(2)}, daysOver=${singleBt[0].daysOver.toFixed(1)}`);
assert.equal(Math.round(singleBt[0].peakDemand), 439);
assert.equal(Math.round(singleBt[0].shortfall), 111);

console.log("\nALL PHASE 1-7 & REGRESSION CHECKS PASSED!");
