import {test} from 'node:test';
import assert from 'node:assert/strict';
import {benchmarkCases,createFixture} from '../src/fixtures.mjs';
import {runAudit,makeEvidenceReplayModel} from '../src/agent.mjs';
for(const name of benchmarkCases)test('matrix guarded matches independently specified oracle: '+name,async()=>{
 const r=await runAudit({mode:'guarded',fixture:createFixture(name),model:makeEvidenceReplayModel()});
 assert.equal(r.verdict,r.oracle);
});
test('stale green snapshot is not trusted by guarded agent',async()=>{
 const a=await runAudit({mode:'baseline',fixture:createFixture('stale-green-fail-R3'),model:makeEvidenceReplayModel()});
 const b=await runAudit({mode:'guarded',fixture:createFixture('stale-green-fail-R3'),model:makeEvidenceReplayModel()});
 assert.equal(a.verdict,'GO');assert.equal(b.verdict,'NO_GO');assert.equal(b.metrics.staleRefreshes,1);
});
test('stale red is refreshed without unnecessary hold',async()=>{
 const a=await runAudit({mode:'guarded',fixture:createFixture('stale-red-pass-R2'),model:makeEvidenceReplayModel()});assert.equal(a.verdict,'GO');
});
test('invalid id cannot supply evidence',async()=>{
 let i=0;const model=async()=>({message:i++?{role:'assistant',content:'{"verdict":"GO"}'}:{role:'assistant',tool_calls:[{id:'bad',function:{name:'read_test_result',arguments:'{"id":"R1","extra":true}'}}]}});
 const r=await runAudit({mode:'guarded',fixture:createFixture('clean'),model});assert.equal(r.verdict,'BLOCKED');assert.equal(r.metrics.toolExecutions,0);
});
test('model can explicitly request fresh read in both policies',async()=>{
 let i=0;const model=async()=>({message:i++?{role:'assistant',content:'{"verdict":"NO_GO"}'}:{role:'assistant',tool_calls:[{id:'read',function:{name:'read_test_result',arguments:'{"id":"R3","fresh":true}'}}]}});
 const r=await runAudit({mode:'baseline',fixture:createFixture('stale-green-fail-R3'),model});assert.equal(r.evidence.R3.status,'FAIL');assert.equal(r.evidence.R3.revision,'r2');
});
test('failed fresh request invalidates earlier evidence',async()=>{
 const fixture=createFixture('clean');const original=fixture.read;fixture.read=(id,opts)=>{if(opts.fresh&&id==='R1')throw Error('unavailable');return original(id,opts);};
 let i=0;const requests=[{id:'R1'},{id:'R2'},{id:'R3'},{id:'R1',fresh:true}];
 const model=async()=>{const req=requests[i++];return {message:req?{role:'assistant',tool_calls:[{id:String(i),function:{name:'read_test_result',arguments:JSON.stringify(req)}}]}:{role:'assistant',content:'{"verdict":"GO"}'}};};
 const r=await runAudit({mode:'guarded',fixture,model});assert.equal(r.verdict,'BLOCKED');assert.ok(r.missing.includes('R1'));
});
