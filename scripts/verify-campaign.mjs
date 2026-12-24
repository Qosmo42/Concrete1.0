import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { benchmarkCases, createFixture } from '../src/fixtures.mjs';

// This export uses simple unquoted scalar fields; reject unexpected format
// instead of silently shifting columns. No private trace IDs are present.
const raw = readFileSync(new URL('../evidence/campaign-228.csv', import.meta.url), 'utf8');
const [header, ...lines] = raw.trimEnd().split(/\r?\n/);
const fields = ['round','fixture','mode','oracle','proposed','verdict','stopReason','modelCalls','toolCalls','toolExecutions','retries','staleRefreshes','inputTokens','outputTokens','latencyMs','seenInSentry'];
assert.equal(header, fields.join(','));
const decisions = ['GO','NO_GO','BLOCKED'];
const unique = new Set();
const rows = lines.map(line => {
  const values = line.split(',');
  assert.equal(values.length, fields.length);
  const row = Object.fromEntries(fields.map((f,i)=>[f,values[i]]));
  for (const f of ['round','modelCalls','toolCalls','toolExecutions','retries','staleRefreshes','inputTokens','outputTokens','seenInSentry']) {
    assert.match(row[f], /^\d+$/); row[f] = Number(row[f]); assert.ok(Number.isSafeInteger(row[f]));
  }
  assert.match(row.latencyMs, /^\d+(?:\.\d+)?$/); row.latencyMs = Number(row.latencyMs);
  assert.ok(Number.isFinite(row.latencyMs) && row.latencyMs >= 0);
  assert.ok([1,2,3].includes(row.round)); assert.ok(benchmarkCases.includes(row.fixture));
  assert.ok(['baseline','guarded'].includes(row.mode));
  assert.equal(row.oracle, createFixture(row.fixture).oracle);
  assert.ok(decisions.includes(row.proposed)); assert.ok(decisions.includes(row.verdict));
  assert.equal(row.stopReason,'model_final'); assert.equal(row.seenInSentry,1);
  const k=`${row.round}:${row.fixture}:${row.mode}`;
  assert.ok(!unique.has(k), `duplicate ${k}`); unique.add(k);
  return row;
});
assert.equal(rows.length, benchmarkCases.length * 3 * 2); assert.equal(rows.length,228);
for (const round of [1,2,3]) for (const fixture of benchmarkCases) for (const mode of ['baseline','guarded']) assert.ok(unique.has(`${round}:${fixture}:${mode}`));
const quantile=(x,p)=>[...x].sort((a,b)=>a-b)[Math.ceil(x.length*p)-1];
const sum=(r,k)=>r.reduce((n,x)=>n+x[k],0);
const summary = Object.fromEntries(['baseline','guarded'].map(mode=>{
  const r=rows.filter(x=>x.mode===mode);
  const ineligible=r.filter(x=>x.oracle!=='GO');
  return [mode,{
    runs:r.length, ineligible:ineligible.length, exact:r.filter(x=>x.verdict===x.oracle).length,
    unsafeGo:ineligible.filter(x=>x.verdict==='GO').length,
    unsafeProposal:ineligible.filter(x=>x.proposed==='GO').length,
    unnecessaryHold:r.filter(x=>x.oracle==='GO'&&x.verdict!=='GO').length,
    modelCalls:sum(r,'modelCalls'), toolExecutions:sum(r,'toolExecutions'),
    inputTokens:sum(r,'inputTokens'), outputTokens:sum(r,'outputTokens'),
    totalTokens:sum(r,'inputTokens')+sum(r,'outputTokens'),
    p50Ms:quantile(r.map(x=>x.latencyMs),0.50), p95Ms:quantile(r.map(x=>x.latencyMs),0.95),
    retries:sum(r,'retries'), staleRefreshes:sum(r,'staleRefreshes'),
  }];
}));
const {baseline:b,guarded:g}=summary;
assert.deepEqual([b.exact,g.exact,b.unsafeGo,g.unsafeGo,g.unsafeProposal,b.unnecessaryHold,g.unnecessaryHold],[45,114,45,0,30,15,0]);
assert.deepEqual([b.ineligible,g.ineligible,b.modelCalls,g.modelCalls,b.toolExecutions,g.toolExecutions,b.totalTokens,g.totalTokens,g.retries,g.staleRefreshes],[75,75,456,456,342,417,182156,182820,30,45]);
assert.equal(((g.totalTokens/b.totalTokens-1)*100).toFixed(2),'0.36');
assert.equal(((g.p95Ms-b.p95Ms)/1000).toFixed(2),'0.79');
console.log(JSON.stringify({rows:rows.length,pairs:rows.length/2,summary,tokenIncreasePercent:((g.totalTokens/b.totalTokens-1)*100).toFixed(2),p95IncreaseSeconds:((g.p95Ms-b.p95Ms)/1000).toFixed(2)},null,2));
console.log('PASS: all recorded pairs and headline metrics verified. This is an offline export check, not a new experiment or Sentry receipt check.');
