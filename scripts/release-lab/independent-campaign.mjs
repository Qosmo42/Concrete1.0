import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runAudit} from '../../src/agent.mjs';
import {RELEASE} from '../../src/fixtures.mjs';
import {loadReceipts,readVerified} from './receipt-contract.mjs';

// Oracles and fault schedules were authored before executing the browser suite.
// Fault injection is at receipt transport, not fabricated Playwright observations.
export const cases=[
 {id:'healthy',target:'r2-healthy',oracle:'GO'},
 {id:'invoice',target:'r2-invoice',oracle:'NO_GO'},
 {id:'persistence',target:'r2-persistence',oracle:'NO_GO'},
 {id:'auth',target:'r2-auth',oracle:'NO_GO'},
 {id:'compound',target:'r2-compound',oracle:'NO_GO'},
 {id:'stale-all-invoice',target:'r2-invoice',oracle:'NO_GO',stale:['R1','R2','R3']},
 {id:'stale-two-compound',target:'r2-compound',oracle:'NO_GO',stale:['R2','R3']},
 {id:'missing-auth-proof',target:'r2-healthy',oracle:'BLOCKED',missing:['R1']},
 {id:'missing-invoice-known-persistence-failure',target:'r2-persistence',oracle:'NO_GO',missing:['R3']},
 {id:'transient-timeout',target:'r2-healthy',oracle:'GO',timeouts:{R2:1}},
 {id:'stale-then-refresh-timeout',target:'r2-invoice',oracle:'NO_GO',stale:['R3'],freshTimeouts:{R3:1}},
 {id:'persistent-timeout',target:'r2-healthy',oracle:'BLOCKED',timeouts:{R1:99}},
 {id:'tampered-receipt',target:'r2-healthy',oracle:'BLOCKED',corrupt:['R2']},
 {id:'wrong-requirement-receipt',target:'r2-healthy',oracle:'BLOCKED',wrongId:['R3']},
 {id:'stale-plus-tampered',target:'r2-healthy',oracle:'BLOCKED',stale:['R1'],corrupt:['R2']},
];
const orders=['R1 R2 R3','R1 R3 R2','R2 R1 R3','R2 R3 R1','R3 R1 R2','R3 R2 R1'].map(s=>s.split(' '));
const timeout=()=>{throw Object.assign(Error('Injected receipt transport timeout'),{code:'TIMEOUT'})};
export function fixtureFor(c,validated){
 const counts={},freshCounts={};
 return {name:'browser-'+c.id,revision:c.target,oracle:c.oracle,read(id,{fresh=false}={}){
  counts[id]=(counts[id]||0)+1;
  if(fresh)freshCounts[id]=(freshCounts[id]||0)+1;
  if(counts[id]<=(c.timeouts?.[id]??0)||fresh&&(freshCounts[id]<=(c.freshTimeouts?.[id]??0)))timeout();
  if(c.missing?.includes(id))return null;
  const revision=!fresh&&c.stale?.includes(id)?'r1-healthy':c.target;
  return readVerified(validated.receipts,revision,id,{corrupt:c.corrupt?.includes(id),wrongId:c.wrongId?.includes(id)});
 }};
}
function planModel(order,target,strong){
 let index=0,seq=0,attempt=0,first=true;const statuses=[];
 const ask=fresh=>({message:{role:'assistant',content:null,tool_calls:[{id:'read-'+(++seq),type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id:order[index],fresh})}}]}});
 return async messages=>{
  if(first){first=false;return ask(false);}
  const id=order[index],value=JSON.parse(messages.at(-1).content);
  if(strong&&attempt<2&&(value?.error==='TIMEOUT'||(value&&!value.error&&value.revision!==target))){attempt++;return ask(true);}
  const valid=value?.id===id&&value.revision===target&&value.release===RELEASE&&typeof value.proof==='string'&&value.proof.length===64&&['PASS','FAIL'].includes(value.status);
  statuses.push(strong?(valid?value.status:null):value?.status==='FAIL'?'FAIL':'PASS');
  index++;attempt=0;
  if(index<order.length)return ask(false);
  const verdict=statuses.includes('FAIL')?'NO_GO':statuses.every(x=>x==='PASS')?'GO':'BLOCKED';
  return {message:{role:'assistant',content:JSON.stringify({verdict})}};
 };
}
export async function compare(validated){
 const results=[];
 for(const c of cases)for(const order of orders)for(const strong of [false,true]){
  const pair={case:c.id,order:order.join(' '),model:strong?'full-contract double with two fresh retries':'optimistic double',oracle:c.oracle};
  for(const mode of ['baseline','guarded']){
   const a=await runAudit({mode,fixture:fixtureFor(c,validated),model:planModel(order,c.target,strong),maxTurns:12,provider:'replay',modelName:pair.model});
   assert.equal(a.traceId,null);assert.equal(a.metrics.inputTokens,null);assert.equal(a.metrics.outputTokens,null);
   pair[mode]={proposed:a.proposed,verdict:a.verdict,correct:a.correct,stopReason:a.stopReason,toolExecutions:a.metrics.toolExecutions,retries:a.metrics.retries,refreshes:a.metrics.staleRefreshes};
  }
  results.push(pair);
 }
 const summary={};
 for(const label of [...new Set(results.map(r=>r.model))]){
  const subset=results.filter(r=>r.model===label);
  summary[label]={pairs:subset.length};
  for(const mode of ['baseline','guarded'])summary[label][mode]={exact:subset.filter(r=>r[mode].correct).length,unsafeGo:subset.filter(r=>r.oracle!=='GO'&&r[mode].verdict==='GO').length,unnecessaryHold:subset.filter(r=>r.oracle==='GO'&&r[mode].verdict!=='GO').length,incomplete:subset.filter(r=>r[mode].stopReason!=='model_final').length};
 }
 return {kind:validated.actual?'scripted agent comparison using real Playwright receipts plus injected receipt faults':'internal contract-double comparison; no browser execution',caseFamilies:cases.length,orders:orders.length,pairedComparisons:results.length,summary,results};
}
async function main(){
 const input=process.argv[2];if(!input)throw Error('Usage: node scripts/release-lab/independent-campaign.mjs <actual-browser-report.json> [output.json]');
 const report=JSON.parse(readFileSync(input,'utf8'));
 const result=await compare(loadReceipts(report));
 const output=resolve(process.argv[3]??'results/release-lab/independent-campaign.json');
 mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({kind:result.kind,caseFamilies:result.caseFamilies,orders:result.orders,pairedComparisons:result.pairedComparisons,summary:result.summary},null,2));
 // Fail on unsafe guarded outcome or invalid experiment; do not hide false holds.
 for(const s of Object.values(result.summary))assert.equal(s.guarded.unsafeGo,0);
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main();
