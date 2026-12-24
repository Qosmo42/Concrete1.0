import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import * as Sentry from '@sentry/node';
import {runAudit,createHttpModel,configureTracing} from '../../src/agent.mjs';
import {loadReceipts} from './receipt-contract.mjs';
import {cases,fixtureFor} from './independent-campaign.mjs';

// Explicit opt-in; only a deliberately dispatched, secret-gated CI workflow may run this.
// It uses a genuine local model and
// user-authorized Sentry project, never a scripted model in Sentry Cloud.
if(!process.argv.includes('--send-cloud')||process.env.TG_ALLOW_CLOUD_SMOKE!=='1')throw Error('Explicit --send-cloud and TG_ALLOW_CLOUD_SMOKE=1 required; no network used');
const batch=process.env.TG_CLOUD_RUN_ID || 'cloud-local-'+randomUUID();
assert.match(batch,/^cloud-[a-zA-Z0-9-]{1,100}$/,'Invalid batch label');
const dsn=process.env.SENTRY_DSN;
if(!dsn)throw Error('Configure SENTRY_DSN privately in your own existing free Sentry project');
let endpoint;try{endpoint=new URL(dsn)}catch{throw Error('Invalid Sentry DSN');}
assert.ok(endpoint.protocol==='https:'&&/(^|\.)ingest(?:\.[a-z0-9-]+)?\.sentry\.io$/.test(endpoint.hostname),'Only Sentry Cloud HTTPS ingest allowed');
const input=process.argv.find((arg,i)=>i>1&&!arg.startsWith('--'));
if(!input)throw Error('Pass the actual Playwright receipt JSON file');
const validated=loadReceipts(JSON.parse(readFileSync(input,'utf8')));
const modelName=process.env.MODEL_NAME||'qwen2.5:1.5b';
const baseUrl=process.env.MODEL_BASE_URL||'http://127.0.0.1:11434/v1';
const url=new URL(baseUrl);assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Only local model endpoint allowed; no paid hosted API');
assert.ok(!url.username&&!url.password);
process.env.TG_SERIAL_READS='1';
const model=createHttpModel({baseUrl,modelName,provider:'ollama'});
const tracing=await configureTracing({dsn,recordSynthetic:false});
const warnings=[];
const traced={...tracing,start:(opts,fn)=>tracing.start({...opts,attributes:{...opts.attributes,'qa.cloud_smoke_batch':batch}},async span=>{
 const result=await fn(span);
 if(opts.op==='gen_ai.invoke_agent'&&result.proposed==='GO'&&result.verdict!=='GO'){
  Sentry.withScope(scope=>{
   scope.setTag('qa.signal','guard_veto');
  scope.setTag('qa.cloud_smoke_batch',batch);
   scope.setTag('qa.fixture',result.fixture);
   scope.setTag('qa.verdict',result.verdict);
   const eventId=Sentry.captureMessage('TraceGuard: real local-model GO vetoed by the receipt contract','warning');
   const {traceId,spanId}=span.spanContext();
   warnings.push({eventId,traceId,rootSpanId:spanId,fixture:result.fixture,verdict:result.verdict});
  });
 }
 return result;
})};
const results=[];
try{
 for(const id of ['healthy','invoice','compound','stale-all-invoice','missing-auth-proof','persistent-timeout']){
  const c=cases.find(x=>x.id===id);
  for(const mode of ['baseline','guarded']){
   const a=await runAudit({mode,fixture:fixtureFor(c,validated),model,modelName,provider:'ollama',tracing:traced,maxTurns:12,pairId:batch+':'+id,round:1});
   results.push({case:id,mode,oracle:c.oracle,proposed:a.proposed,verdict:a.verdict,correct:a.correct,stopReason:a.stopReason,traceId:a.traceId,metrics:a.metrics});
  }
 }
 const flushed=await tracing.flush();
 const complete=results.every(a=>a.stopReason==='model_final'&&a.metrics.inputTokens!==null&&a.metrics.outputTokens!==null&&a.traceId);
 const report={kind:'real local model + verified browser receipt inputs; SDK flush is not confirmation of Sentry Cloud ingestion',batch,complete,flushed,warnings,results};
 const output=resolve('results/release-lab/cloud-smoke-private.json');mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(report,null,2)+'\n');
 console.log('Private report:',output,'; finished audits:',results.filter(a=>a.stopReason==='model_final').length,'/',results.length,'; emitted warning events:',warnings.length,'; SDK flush:',flushed);
 console.log('Verify every trace and warning event in Sentry Cloud before publishing a claim. A lack of a model GO proposal does not demonstrate a near miss.');
 const manifest={kind:'cloud send attempt; SDK flush is not confirmation of ingestion',batch,complete,flushed,traceCount:results.length,traceIdDigest:createHash('sha256').update(results.map(r=>r.traceId).sort().join('\n')).digest('hex'),warningCount:warnings.length,rows:results.map(({case:id,mode,oracle,proposed,verdict,correct,stopReason,metrics})=>({case:id,mode,oracle,proposed,verdict,correct,stopReason,modelCalls:metrics.modelCalls,toolExecutions:metrics.toolExecutions,inputTokens:metrics.inputTokens,outputTokens:metrics.outputTokens,latencyMs:metrics.latencyMs}))};
 if(process.env.TG_PRINT_NORMALIZED==='1')console.log('CLOUD_SEND_MANIFEST '+JSON.stringify(manifest));
 assert.ok(complete&&flushed,'Incomplete run or SDK flush failure: not valid evidence');
}finally{await Sentry.close(2000);}
