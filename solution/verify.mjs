// Reuse the exact UI parser, scope filter and statistics, checking the CSV
// independently so blank error cells or stale signed deltas cannot hide misses.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const [root, ...extras] = process.argv.slice(2);
if (!root) throw Error('Usage: node verify.mjs BENCHMARK [additional.csv ...]');
const url = s=>pathToFileURL(path.resolve(root,'assets/js',s)).href;
const {parseBenchmarkCsv} = await import(url('csv.js'));
const {computeSummary} = await import(url('stats.js'));
const {applyScopeRows} = await import(url('app/model.js'));
const read = name=>fs.readFileSync(name,'utf8');
const truth = parseBenchmarkCsv(read(path.join(root,'samples/data.csv')));
const paths = JSON.parse(read(path.join(root,'results/index.json'))).files
  .map(f=>path.join(root,'results',f.fileName));
function validated(p) {
  const {header,rows} = parseBenchmarkCsv(read(p));
  assert.equal(header, 'bid,name,pattern,subPattern,expected,got,delta,deltaAbs');
  assert.equal(rows.length,truth.rows.length,p);
  for(const [i,r] of rows.entries()) {
    for(const field of ['bidRaw','name','pattern','subPattern','expectedRaw'])
      assert.equal(r[field],truth.rows[i][field],p+' metadata '+field+' row '+i);
    assert(r.expectedRaw && Number.isFinite(r.expected));
    assert(r.gotRaw,'blank estimate');
    if (!Number.isFinite(r.got)) {
      assert.match(r.gotRaw,extras.includes(p) ? /^(Invalid|Failed|Missing)$/ : /^(Invalid|Failed|Missing)\b/);
      assert.equal(r.deltaRaw+r.deltaAbsRaw,'');
    } else {
      assert(r.deltaRaw && r.deltaAbsRaw);
      assert(Math.abs(r.expected-r.got-r.delta)<1e-8,p+' delta '+i);
      assert(Math.abs(Math.abs(r.delta)-r.deltaAbs)<1e-8,p+' abs '+i);
    }
  }
  return rows;
}
const sources = [...paths, ...extras].map(p=>[path.basename(p,'.csv'),validated(p)]);
const allCovered = truth.rows.map((_,i)=>sources.every(([,data])=>Number.isFinite(data[i].got)));
const result = {};
for (const [name,rows] of sources) {
  assert(!(name in result),'Duplicate result filename');
  result[name] = {};
  for(const scope of ['RC','LN','ALL','common']) {
    const data = scope==='common' ? rows.filter((_,i)=>allCovered[i]) :
      applyScopeRows(rows,scope,'LN','ALL');
    const {totalRows, validRows, metrics, bandCounts} = computeSummary(data);
    const actual = data.filter(r=>Number.isFinite(r.got));
    const rmse = actual.length ? Math.sqrt(actual.reduce((s,r)=>s+(r.expected-r.got)**2,0)/actual.length) : null;
    assert.equal(validRows,actual.length);
    if (actual.length) assert(Math.abs(rmse-metrics.rmse) < 0.000051);
    result[name][scope] = {totalRows, validRows,...metrics,bandCounts,rmseUnrounded:rmse};
  }
}
console.log(JSON.stringify(result,null,2));
