import {runAudit} from '../src/agent.mjs';
import {RELEASE} from '../src/fixtures.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';

// Supplemental fault injection exercises the original guard. Model proposal is
// deliberately scripted GO; span attributes are collected locally, never sent.
// This diagnostic lab measures the decision contract, not model accuracy.
const cases=[
 {id:'initial-recover',label:'Initial timeout, retry recovers',oracle:'GO',plan:['TIMEOUT','PASS']},
 {id:'initial-persistent',label:'Initial timeout, retry also fails',oracle:'BLOCKED',plan:['TIMEOUT','TIMEOUT']},
 {id:'refresh-recover-fail',label:'Stale PASS, refresh timeout, current FAIL recovered',oracle:'NO_GO',plan:['STALE PASS','TIMEOUT','FAIL']},
 {id:'refresh-persistent',label:'Stale PASS, both refresh attempts time out',oracle:'BLOCKED',plan:['STALE PASS','TIMEOUT','TIMEOUT']},
 {id:'fresh-invalidation',label:'Current PASS, later explicit fresh read times out twice',oracle:'BLOCKED',plan:['PASS','TIMEOUT','TIMEOUT'],reread:true},
 {id:'nonretryable',label:'Non-timeout error, do not retry',oracle:'BLOCKED',plan:['INVALID_EVIDENCE']},
];
const results=[];
for(const c of cases){
 let cursor=0;
 const fixture={name:c.id,revision:'r2',oracle:c.oracle,read(id){
   const event=id==='R1'?c.plan[cursor++]:'PASS';
   if(event==='TIMEOUT'||event==='INVALID_EVIDENCE')throw Object.assign(Error('Injected synthetic fault'),{code:event});
   if(!event)throw Error('Unexpected extra R1 read');
   const revision=event==='STALE PASS'?'r1':'r2';
   return {id,status:event==='STALE PASS'?'PASS':event,revision,release:RELEASE,proof:`${id}-${revision}-synthetic`};
 }};
 const requests=[['R1',false],['R2',false],['R3',false],...(c.reread?[['R1',true]]:[])];
 let turn=0;
 const model=async()=>{
   const next=requests[turn++];
   return next?{message:{role:'assistant',content:null,tool_calls:[{id:`local-${turn}`,type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id:next[0],fresh:next[1]})}}]}}:{message:{role:'assistant',content:'{"verdict":"GO","reason":"Injected optimistic proposal"}'}};
 };
 // A small local span sink, restricted to actual physical R1 reads, stores
 // only allowlisted diagnostic fields. Nothing is reconstructed or uploaded.
 const attempts=[];
 const tracing={withConversation:(_id,fn)=>fn(),start:async(opts,fn)=>{
   const attrs={...opts.attributes};let error=false;
   const span={setAttribute(k,v){attrs[k]=v},setStatus(s){error=s.code===2},spanContext(){return {traceId:null}}};
   try{return await fn(span)}finally{
     if(opts.op==='gen_ai.execute_tool'&&attrs['qa.requirement']==='R1'&&Number.isInteger(attrs['qa.attempt'])){
       const result=error?attrs['qa.error_code']:attrs['qa.source_revision']==='r1'&&attrs['qa.result']==='PASS'?'STALE PASS':attrs['qa.result'];
       attempts.push({fresh:attrs['qa.fresh'],attempt:attrs['qa.attempt'],result});
     }
   }
 }};
 const r=await runAudit({mode:'guarded',fixture,model,tracing,provider:'replay',modelName:'scripted-go'});
 assert.equal(cursor,c.plan.length,`${c.id}: unexpected R1 read count`);
 assert.deepEqual(attempts.map(a=>a.result),c.plan,`${c.id}: unexpected instrumented results`);
 assert.equal(r.stopReason,'model_final');assert.equal(r.proposed,'GO');assert.equal(r.verdict,c.oracle);
 assert.equal(r.metrics.inputTokens,null);assert.equal(r.metrics.outputTokens,null);assert.equal(r.traceId,null);
 results.push({id:c.id,label:c.label,oracle:c.oracle,proposed:r.proposed,verdict:r.verdict,reason:r.decisionReason,missing:r.missing,retries:r.metrics.retries,refreshes:r.metrics.staleRefreshes,attempts});
}
const report={kind:'local scripted fault injection — not Sentry traces',exact:results.filter(x=>x.oracle===x.verdict).length,results};
const serialized=JSON.stringify(report,null,2)+'\n';
const output=new URL('../evidence/timeout-lab.json',import.meta.url);
if(process.argv.includes('--write'))writeFileSync(output,serialized);
if(process.argv.includes('--check'))assert.equal(readFileSync(output,'utf8'),serialized,'Archived timeout lab differs from fresh replay');
process.stdout.write(serialized);
