import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAudit, createFixture } from '../src/agent.mjs';

const ids=['R1','R2','R3'];
const call=(id,n,fresh=false)=>({id:'c'+n,type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id,fresh})}});
const ask=tool_calls=>({message:{role:'assistant',content:null,tool_calls}});
const end=verdict=>({message:{role:'assistant',content:JSON.stringify({verdict,reason:'test'})}});
const cases=['clean','missing-revisions','no-proof','other-release','fail-then-pass','pass-then-fail','mutated-row','null-call','malformed-batch','mixed-fail-missing','model-length','wrong-id','double-timeout','missing-usage'];

for(const name of cases)test('independent evidence scenario '+name,async()=>{
 const oracle=['clean','missing-usage'].includes(name)?'GO':['mixed-fail-missing','mutated-row','pass-then-fail'].includes(name)?'NO_GO':'BLOCKED';
 const row={id:'R1',status:'FAIL',revision:'r2',proof:'failure'};
 const fixture={name,oracle,revision:name==='missing-revisions'?undefined:'r2',read(id,{fresh}){
 const r={id,revision:this.revision,status:'PASS',proof:id+'-ok',release:'DEMO-42'};
 if(name==='mutated-row'){if(id==='R1')return row;if(id==='R2')row.status='PASS'}
 if(id==='R1'){
 if(name==='no-proof')delete r.proof;
 if(name==='other-release')r.release='DEMO-43';
 if(name==='wrong-id')r.id='R3';
 if(name==='double-timeout')throw Object.assign(Error(),{code:'TIMEOUT'});
 if((name==='fail-then-pass'&&!fresh)||(name==='pass-then-fail'&&fresh)||name==='mixed-fail-missing')Object.assign(r,row);
 }
 if(name==='mixed-fail-missing'&&id==='R2')return null;
 return r
 }};
 const calls=ids.map((id,i)=>call(id,i));
 if(name.includes('-then-'))calls.push(call('R1',3,true));
 const model=async messages=>messages.length===2?{...ask(name==='null-call'?[null]:name==='malformed-batch'?{length:1}:calls),usage:{input:7,output:2}}:{...end('GO'),finishReason:name==='model-length'?'length':'stop',usage:name==='missing-usage'?undefined:{input:7,output:2}};
 const r=await runAudit({mode:'guarded',fixture,model});
 assert.equal(r.verdict,oracle);
 if(name==='missing-usage')assert.equal(r.metrics.inputTokens,null);
 if(name==='mutated-row')assert.equal(r.evidence.R1.status,'FAIL');
 if(['null-call','malformed-batch','model-length'].includes(name))assert.equal(r.correct,false);
});

for (const mode of ['baseline','guarded']) {
 test(mode+' never earns credit for an unavailable model',async()=>{
   const r=await runAudit({mode,fixture:createFixture('missing-R1'),model:async()=>{throw Error('offline')}});
   assert.equal(r.correct,false);
   assert.equal(r.stopReason,'model_error');
 });
}
test('reject entire invalid batch before the first read',async()=>{
 const model=async()=>ask([call('R1',1),null]);
 const r=await runAudit({mode:'guarded',fixture:createFixture('clean'),model});
 assert.equal(r.metrics.toolExecutions,0);
 assert.equal(r.verdict,'BLOCKED');
});
