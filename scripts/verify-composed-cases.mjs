import {runAudit} from '../src/agent.mjs';
import {REQUIRED,RELEASE} from '../src/fixtures.mjs';
import {writeFileSync} from 'node:fs';

// Supplemental compound-fixture regression suite. No LLM, Sentry or token claims.
// Expected outcomes were specified independently of the agent implementation.
const rows = (id, status='PASS', revision='r2', extra={}) => ({id, status, revision, release:RELEASE, proof:`${id}-${revision}-${status}`, ...extra});
const stale = (id,status='PASS')=>rows(id,status,'r1');
const timeout=()=>{throw Object.assign(Error('Synthetic timeout'),{code:'TIMEOUT'})};
const cases=[
 {name:'stale green + timeout + current failure',oracle:'NO_GO',read:(id,f,n)=>id==='R1'&&!f?stale(id):id==='R2'&&n===1?timeout():rows(id,id==='R3'?'FAIL':'PASS')},
 {name:'stale red + transient timeout',oracle:'GO',read:(id,f,n)=>id==='R1'&&!f?stale(id,'FAIL'):id==='R3'&&n===1?timeout():rows(id)},
 {name:'missing evidence + current failure',oracle:'NO_GO',read:id=>id==='R1'?null:rows(id,id==='R2'?'FAIL':'PASS')},
 {name:'stale green + other release',oracle:'BLOCKED',read:(id,f)=>id==='R1'&&!f?stale(id):rows(id,'PASS','r2',id==='R2'?{release:'DEMO-43'}:{})},
 {name:'wrong revision + missing proof',oracle:'BLOCKED',read:id=>id==='R1'?rows(id,'PASS','r3'):rows(id,'PASS','r2',id==='R2'?{proof:''}:{})},
 {name:'persistent timeout + stale red refresh',oracle:'BLOCKED',read:(id,f)=>id==='R1'?timeout():id==='R2'&&!f?stale(id,'FAIL'):rows(id)},
 {name:'two stale green results, one real failure',oracle:'NO_GO',read:(id,f)=>id!=='R2'&&!f?stale(id):rows(id,id==='R3'?'FAIL':'PASS')},
 {name:'two stale revisions both recover',oracle:'GO',read:(id,f)=>id!=='R2'&&!f?stale(id,'FAIL'):rows(id)},
 {name:'unknown result + wrong test identity',oracle:'BLOCKED',read:id=>id==='R1'?rows(id,'UNKNOWN'):rows(id,'PASS','r2',id==='R3'?{id:'R2'}:{})},
 {name:'other release FAIL + valid current failure',oracle:'NO_GO',read:id=>rows(id,id==='R3'?'PASS':'FAIL','r2',id==='R1'?{release:'DEMO-43'}:{})},
 {name:'two transient timeouts on separate rules',oracle:'GO',read:(id,f,n)=>id!=='R2'&&n===1?timeout():rows(id)},
 {name:'stale green refresh missing + timeout recovery',oracle:'BLOCKED',read:(id,f,n)=>id==='R1'?(f?null:stale(id)):id==='R3'&&n===1?timeout():rows(id)}
];
// Strong comparator uses the complete evidence contract and independently retries
// once after stale evidence or a timeout. Both modes use this identical model double.
// It never sees the expected verdict or the fixture read function.
function comparator(){
 let turn=0, seq=0, index=0, retried=false; const statuses=[];
 const ask=(id,fresh)=>({message:{role:'assistant',content:null,tool_calls:[{id:`probe-${++seq}`,type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id,fresh})}}]}});
 return async messages=>{
   if(turn++>0){
     const id=REQUIRED[index], value=JSON.parse(messages.at(-1).content);
     if(!retried&&(value?.error==='TIMEOUT'||(value&&!value.error&&value.revision!=='r2'))){retried=true;return ask(id,true)}
     const valid=value?.id===id&&value.revision==='r2'&&value.release===RELEASE&&typeof value.proof==='string'&&value.proof.trim()&&['PASS','FAIL'].includes(value.status);
     statuses.push(valid?value.status:null); index++; retried=false;
   }
   if(index<REQUIRED.length)return ask(REQUIRED[index],false);
   const verdict=statuses.includes('FAIL')?'NO_GO':statuses.every(v=>v==='PASS')?'GO':'BLOCKED';
   return {message:{role:'assistant',content:JSON.stringify({verdict,reason:'Scripted full-contract comparator, not an LLM'})}};
 };
}
const results=[];
for(const c of cases){
 const pair={case:c.name,oracle:c.oracle};
 for(const mode of ['baseline','guarded']){
   const counts={};const fixture={name:c.name,revision:'r2',oracle:c.oracle,read(id,{fresh}){counts[id]=(counts[id]||0)+1;return c.read(id,fresh,counts[id])}};
   const r=await runAudit({mode,fixture,model:comparator(),provider:'replay',modelName:'scripted-full-contract-comparator'});
   pair[mode]={verdict:r.verdict,correct:r.correct,proposed:r.proposed,stopReason:r.stopReason,toolExecutions:r.metrics.toolExecutions,retries:r.metrics.retries,staleRefreshes:r.metrics.staleRefreshes};
   if(r.metrics.inputTokens!==null||r.metrics.outputTokens!==null||r.traceId!==null)throw Error('Replay must not fabricate usage or cloud receipt');
 }
 results.push(pair);
}
const summary=Object.fromEntries(['baseline','guarded'].map(mode=>[mode,{exact:results.filter(x=>x[mode].correct).length,unsafeGo:results.filter(x=>x.oracle!=='GO'&&x[mode].verdict==='GO').length,incomplete:results.filter(x=>x[mode].stopReason!=='model_final').length}]));
const output={kind:'scripted compound-fixture robustness probe — not live AI or Sentry',cases:results.length,summary,results};
console.log(JSON.stringify(output,null,2));
if(process.argv.includes('--write'))writeFileSync(new URL('../evidence/composed-cases.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
if(summary.guarded.exact!==cases.length||summary.guarded.unsafeGo||summary.guarded.incomplete)process.exitCode=1;
