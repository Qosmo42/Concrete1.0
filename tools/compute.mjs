// Precompute the year of direct-sun hours for every room and outdoor space.
import fs from 'node:fs';
import { buildHouse } from '../js/model.js';
import { buildBVH, studySpaces, analyseDay, setHorizon, GEO } from '../js/sunstudy.js';

setHorizon(JSON.parse(fs.readFileSync(new URL('../data/horizon.json', import.meta.url))));
const { occluders, neighbourGeoms } = buildHouse({}, { geometryOnly: true });
const bvhOwn = buildBVH(occluders);
const bvhAll = buildBVH([...occluders, ...neighbourGeoms]);
const spaces = studySpaces(0.4);
console.log('points', spaces.map(s => s.id + ':' + s.pts.length).join(' '), 'geo', GEO);

const year = 2027; // a normal year; results repeat year to year
const dates = [];
for (let doy = 0; doy < 365; doy += 7) { const d = new Date(Date.UTC(year, 0, 1 + doy)); dates.push([d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]); }
for (const [m, d] of [[6, 21], [12, 21], [3, 20], [9, 23]]) dates.push([year, m, d]);
dates.sort((a, b) => (a[1] - b[1]) || (a[2] - b[2]));

const res = { location: { ...GEO, address: '38 Shepherd Road, Jacks Point' }, stepMin: 6, grid_m: 0.4, year, dates: [], spaces: spaces.map(s => ({ id: s.id, name: s.name, kind: s.kind, points: s.pts.length })), own: [], all: [], sunUpTerrain: [], sunUpFlat: [] };
const t0 = Date.now();
for (const [y, m, d] of dates) {
  const a = analyseDay(bvhOwn, spaces, y, m, d, { stepMin: 6 });
  const b = analyseDay(bvhAll, spaces, y, m, d, { stepMin: 6 });
  res.dates.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  res.own.push(a.spaces.map(s => [+s.any.toFixed(2), +s.mean.toFixed(2), +s.peak.toFixed(2)]));
  res.all.push(b.spaces.map(s => [+s.any.toFixed(2), +s.mean.toFixed(2), +s.peak.toFixed(2)]));
  res.sunUpTerrain.push(+a.sunUpTerrain.toFixed(2)); res.sunUpFlat.push(+a.sunUpFlat.toFixed(2));
  process.stdout.write(`${m}/${d} `);
}
console.log('\nseconds', (Date.now() - t0) / 1000);
fs.writeFileSync(new URL('../data/sunhours.json', import.meta.url), JSON.stringify(res));
