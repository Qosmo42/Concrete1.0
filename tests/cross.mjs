import { readFileSync } from "node:fs";
import { correct, distanceFrom, estimate, irisPixels, loadModel } from "../web/physics.js";

const TARGET_INVERSE = 0.3;
const TOLERANCE = 1e-9;

const params = JSON.parse(readFileSync(new URL("../web/params.json", import.meta.url)));
const { lens, cases } = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url)));
const model = loadModel(params);
let worst = 0;
for (const expected of cases) {
  const points = Float64Array.from(expected.points);
  const raw = estimate(model, points);
  const corrected = correct(model, points, raw.w, TARGET_INVERSE);
  worst = Math.max(worst, Math.abs(raw.w - expected.w), Math.abs(raw.sigma - expected.sigma), Math.abs(raw.chi2nu - expected.chi2nu));
  for (let k = 0; k < corrected.length; k++) worst = Math.max(worst, Math.abs(corrected[k] - expected.corrected[k]));
  const combined = distanceFrom(params, raw, expected.focal, irisPixels(points), 0, lens);
  worst = Math.max(worst, Math.abs(combined.w - expected.combined[0]), Math.abs(combined.u - expected.combined[1]), Math.abs(combined.chi2 - expected.combined[2]));
}
console.log(`cases ${cases.length}, largest difference ${worst.toExponential(2)}`);
process.exit(worst < TOLERANCE ? 0 : 1);