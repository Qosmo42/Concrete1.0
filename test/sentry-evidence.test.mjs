import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const base=new URL('../',import.meta.url);
test('real SDK emits linked near-miss warnings even with green root spans, and verifies receipt completeness',()=>{
  const report=JSON.parse(execFileSync(process.execPath,['scripts/verify-sentry-evidence.mjs','--check'],{cwd:base,encoding:'utf8',timeout:20000}));
  assert.equal(report.rootReceipts,4);
  assert.equal(report.linkedWarnings,2);
  assert.deepEqual(report.results.filter(r=>r.warningLinked).map(r=>[r.rootStatus,r.verdict]),[['ok','NO_GO'],['ok','BLOCKED']]);
  assert.deepEqual(report.reconciliation.simulatedReceiptLoss.missing,['stale-retry-block']);
  assert.ok(report.results.every(r=>r.parentLinksVerified));
  assert.equal(report.rawPromptsOrTokenCountsExported,false);
});
