import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contractDouble,loadReceipts,readVerified} from '../scripts/release-lab/receipt-contract.mjs';
import {compare} from '../scripts/release-lab/independent-campaign.mjs';
test('receipt contract rejects fake execution, duplicate, altered source, status, and wrong identity',()=>{
 const fake=contractDouble();assert.throws(()=>loadReceipts(fake),/real Playwright/);
 const opts={allowTestFixture:true};
 const accepted=loadReceipts(fake,opts);
 assert.equal(accepted.actual,false);assert.equal(accepted.receipts.size,18);
 for(const edit of [r=>r.rows.push(r.rows[0]),r=>r.rows[1]=r.rows[0],r=>r.appSha256='other',r=>r.rows[0].status='FAIL',r=>r.rows[0].expected.invalidLoginStatus='Signed in']){
  const altered=structuredClone(fake);edit(altered);assert.throws(()=>loadReceipts(altered,opts));
 }
 const read=readVerified(accepted.receipts,'r2-invoice','R3');
 assert.equal(read.status,'FAIL');assert.match(read.proof,/^[a-f0-9]{64}$/);
 assert.throws(()=>readVerified(accepted.receipts,'r2-healthy','R1',{corrupt:true}),/provenance/);
 assert.throws(()=>readVerified(accepted.receipts,'r2-healthy','R1',{wrongId:true}),/provenance/);
});
test('all receipt-fault scenarios and six orders compare both policies under the same scripted model/turn limit',async()=>{
 const report=await compare(loadReceipts(contractDouble(),{allowTestFixture:true}));
 assert.equal(report.pairedComparisons,180);
 assert.match(report.kind,/no browser execution/);
 for(const i of Object.values(report.summary)){
  assert.equal(i.pairs,90);
  assert.equal(i.guarded.unsafeGo,0);
  assert.equal(i.guarded.exact,90);
  assert.equal(i.guarded.incomplete,0);
 }
 assert.equal(report.summary['full-contract double with two fresh retries'].baseline.unsafeGo,0); // do not manufacture a strong-reference advantage
});

test('archived browser evidence reproduces the separate scripted matrix without changing historical campaign',async()=>{
 const {readFileSync}=await import('node:fs');
 const read=name=>JSON.parse(readFileSync(new URL('../evidence/'+name,import.meta.url),'utf8'));
 const actual=loadReceipts(read('playwright-receipts.json'));
 assert.ok(actual.actual);assert.equal(actual.receipts.size,18);
 assert.equal([...actual.receipts.values()].filter(r=>r.status==='FAIL').length,5);
 assert.deepEqual(await compare(actual),read('browser-backed-campaign.json'));
});
