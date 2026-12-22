import { readFileSync } from "node:fs";
import { interval, loadModel, measure } from "../web/physics.js";

const DRAWS = 4000;
const CHI2_95 = 3.84;

const params = JSON.parse(readFileSync(new URL("../web/params.json", import.meta.url)));
const model = loadModel(params);
const { lens, cases } = JSON.parse(readFileSync(new URL("../data/cmdp/web_cases.json", import.meta.url)));
const rows = new Map();
for (const photo of cases) {
  const both = measure(model, params, Float64Array.from(photo.points), photo.width, photo.height, photo.focal, lens);
  const used = photo.focal ? both : { ...both.shape, chi2: 0 };
  const [lo, hi] = interval(used.w, used.u, DRAWS);
  const key = `${photo.focal ? "both paths" : "shape only"} ${Math.round(photo.trueMm / 10)}`;
  const row = rows.get(key) ?? { n: 0, hit: 0, err: [], wide: [], flagged: 0 };
  row.n++;
  row.hit += lo <= photo.trueMm && photo.trueMm <= hi ? 1 : 0;
  row.err.push((1000 / used.w - photo.trueMm) / photo.trueMm);
  row.wide.push((hi - lo) / photo.trueMm);
  row.flagged += used.chi2 > CHI2_95 ? 1 : 0;
  rows.set(key, row);
}
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const [key, row] of [...rows].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true })))
  console.log(`${key} cm n=${row.n}  cover=${(100 * row.hit / row.n).toFixed(0)}%  median err=${(100 * median(row.err)).toFixed(1)}%  median width=${(100 * median(row.wide)).toFixed(0)}%  chi2>${CHI2_95}: ${row.flagged}`);