import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=file=>JSON.parse(readFileSync(new URL('../evidence/'+file,import.meta.url)));
const original=read('cloud-smoke-2026-12-22.json');
const observed=read('cloud-child-reconciliation-2026-12-23.json');
function verify(report){
 assert.equal(report.batch,original.batch);
 assert.equal(report.rootDigest,original.traceIdDigest);
 assert.equal(report.rootDigestMatch,true);
 assert.equal(report.rows.length,original.rows.length);
 const byKey=new Map(original.rows.map(r=>[r.case+':'+r.mode,r]));
 const seen=new Set();
 const totals={roots:0,modelCalls:0,toolSpans:0,chatTokens:0,totalReportedSpans:0};
 for(const row of report.rows){
  const key=row.case+':'+row.mode;
  assert.ok(byKey.has(key)&&!seen.has(key),'Missing, unexpected or duplicate row '+key);
  seen.add(key);
  const expected=byKey.get(key);
  assert.ok(row.observedChatTokens.every(n=>Number.isSafeInteger(n)&&n>=0));
  assert.equal(row.observedModelCalls,row.observedChatTokens.length);
  assert.equal(row.observedModelCalls,expected.modelCalls);
  assert.equal(row.observedToolSpans,expected.toolExecutions);
  assert.equal(row.observedTokenTotal,row.observedChatTokens.reduce((a,b)=>a+b,0));
  assert.equal(row.observedTokenTotal,expected.inputTokens+expected.outputTokens);
  assert.equal(row.manifestModelCalls,expected.modelCalls);
  assert.equal(row.manifestToolExecutions,expected.toolExecutions);
  assert.equal(row.manifestTokenTotal,expected.inputTokens+expected.outputTokens);
  assert.equal(row.match,true);
  assert.ok(row.observedTotalSpans>=1+row.observedModelCalls+row.observedToolSpans);
  totals.roots++;
  totals.modelCalls+=row.observedModelCalls;
  totals.toolSpans+=row.observedToolSpans;
  totals.chatTokens+=row.observedTokenTotal;
  totals.totalReportedSpans+=row.observedTotalSpans;
 }
 assert.equal(report.matchedRows,seen.size);
 assert.deepEqual(totals,report.totals);
 assert.equal(report.warnings.manifestEmitted,original.warningCount);
 assert.equal(report.warnings.confirmedPreviously,original.cloudVerification.observedWarningCount);
 return totals;
}
const totals=verify(observed);
// Negative controls ensure a malformed transcript cannot be called a match.
for(const mutate of [
 r=>r.rows.pop(),
 r=>r.rows[1]=structuredClone(r.rows[0]),
 r=>r.rows[0].observedChatTokens[0]++,
 r=>r.rows[0].observedToolSpans++,
 r=>r.rootDigest='0'.repeat(64)
]){
 const bad=structuredClone(observed);mutate(bad);assert.throws(()=>verify(bad));
}
console.log(JSON.stringify({kind:'offline consistency check (not independent Sentry access)',totals,negativeControls:5},null,2));
