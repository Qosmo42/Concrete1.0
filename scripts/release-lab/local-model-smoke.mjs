import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {gunzipSync} from 'node:zlib';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import * as Sentry from '@sentry/node';
import {runAudit,createHttpModel,configureTracing} from '../../src/agent.mjs';
import {loadReceipts} from './receipt-contract.mjs';
import {cases,fixtureFor} from './independent-campaign.mjs';

// Real local model, real previously observed browser receipts, genuine SDK
// envelopes on loopback. Never uses SENTRY_DSN or a hosted model.
const input=process.argv[2];if(!input)throw Error('Provide verified browser receipts');
const validated=loadReceipts(JSON.parse(readFileSync(input,'utf8')));
const modelName='qwen2.5:1.5b',base='http://127.0.0.1:11434';
const get=async path=>{const r=await fetch(base+path,{signal:AbortSignal.timeout(10000),redirect:'error'});assert.ok(r.ok);return r.json()};
const version=(await get('/api/version')).version;
const listed=(await get('/api/tags')).models.find(m=>m.name===modelName||m.model===modelName);
assert.ok(listed?.digest,'Model must be installed locally');
process.env.TG_SERIAL_READS='1';
const model=createHttpModel({baseUrl:base+'/v1',modelName,provider:'ollama'});
const receipts=[];
const server=createServer(async(req,res)=>{
 try{
  assert.match(req.url,/\/envelope\//);
  const chunks=[];for await(const chunk of req)chunks.push(chunk);let body=Buffer.concat(chunks);
  if(req.headers['content-encoding']==='gzip')body=gunzipSync(body);
  let cursor=0;
  const line=()=>{let end=body.indexOf(10,cursor);if(end<0)end=body.length;const value=body.subarray(cursor,end);cursor=end+1;return value;};
  JSON.parse(line());
  while(cursor<body.length){
   const header=JSON.parse(line());let payload;
   if(Number.isInteger(header.length)){payload=body.subarray(cursor,cursor+header.length);cursor+=header.length;if(body[cursor]===10)cursor++;}
   else payload=line();
   if(['span','event'].includes(header.type))receipts.push({type:header.type,value:JSON.parse(payload)});
  }
  res.writeHead(200).end('{}');
 }catch{res.writeHead(400).end('invalid envelope');receipts.push({type:'error'});}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const actual=[];
try{
 const tracing=await configureTracing({dsn:'http://public@127.0.0.1:'+server.address().port+'/1',recordSynthetic:false});
 const traced={...tracing,start:(opts,fn)=>tracing.start(opts,async span=>{
   const result=await fn(span);
   if(opts.op==='gen_ai.invoke_agent'&&result.proposed==='GO'&&result.verdict!=='GO'){
    Sentry.withScope(scope=>{
     scope.setTag('qa.signal','guard_veto');scope.setTag('qa.fixture',result.fixture);scope.setTag('qa.verdict',result.verdict);
     Sentry.captureMessage('TraceGuard receipt-contract near miss: '+result.fixture+' '+result.verdict,'warning');
    });
   }
   return result;
 })};
 for(const id of ['healthy','invoice','stale-all-invoice','missing-auth-proof']){
  const c=cases.find(x=>x.id===id);
  for(const mode of ['baseline','guarded']){
   const a=await runAudit({mode,fixture:fixtureFor(c,validated),model,modelName,provider:'ollama',tracing:traced,maxTurns:12});
   actual.push({...a,case:id});
  }
 }
 assert.equal(await tracing.flush(),true);
 const readSpans=()=>receipts.filter(x=>x.type==='span').flatMap(x=>x.value.items).map(s=>({...s,data:Object.fromEntries(Object.entries(s.attributes).map(([k,v])=>[k,v.value])),op:s.attributes['sentry.op']?.value}));
 const readWarnings=()=>receipts.filter(x=>x.type==='event').map(x=>x.value).filter(x=>x.message?.startsWith('TraceGuard receipt-contract near miss:'));
 const expectWarnings=actual.filter(x=>x.proposed==='GO'&&x.verdict!=='GO').length;
 const deadline=Date.now()+5000;
 while(Date.now()<deadline&&(readSpans().filter(s=>s.op==='gen_ai.invoke_agent').length<actual.length||readWarnings().length<expectWarnings))await new Promise(r=>setTimeout(r,25));
 assert.equal(receipts.filter(x=>x.type==='error').length,0);
 const spans=readSpans(),warnings=readWarnings(),roots=spans.filter(s=>s.op==='gen_ai.invoke_agent');
 assert.equal(roots.length,actual.length);assert.equal(warnings.length,expectWarnings);
 const raw=JSON.stringify(receipts);
 for(const term of ['Assess whether release','You are a QA release audit agent','gen_ai.input.messages','gen_ai.output.messages','gen_ai.system_instructions'])assert.ok(!raw.includes(term),'Unexpected prompt capture');
 const rows=actual.map(a=>{
   const root=roots.find(s=>s.trace_id===a.traceId);assert.ok(root);
   assert.equal(root.data['qa.proposed'],a.proposed);assert.equal(root.data['qa.verdict'],a.verdict);
   const children=spans.filter(s=>s.trace_id===a.traceId&&['gen_ai.chat','gen_ai.execute_tool'].includes(s.op));
   for(const s of children)assert.equal(s.parent_span_id,root.span_id);
   const chats=children.filter(s=>s.op==='gen_ai.chat');assert.equal(chats.length,a.metrics.modelCalls);
   if(a.metrics.inputTokens!==null){
    assert.equal(chats.reduce((n,s)=>n+s.data['gen_ai.usage.input_tokens'],0),a.metrics.inputTokens);
    assert.equal(chats.reduce((n,s)=>n+s.data['gen_ai.usage.output_tokens'],0),a.metrics.outputTokens);
   }
   const linked=warnings.filter(w=>w.contexts?.trace?.trace_id===a.traceId);
   assert.equal(linked.length,a.proposed==='GO'&&a.verdict!=='GO'?1:0);
   for(const w of linked){assert.equal(w.contexts.trace.span_id,root.span_id);assert.equal(w.level,'warning');}
   return {case:a.case,mode:a.mode,oracle:a.oracle,proposed:a.proposed,verdict:a.verdict,correct:a.correct,stopReason:a.stopReason,decisionReason:a.decisionReason,rootStatus:root.status,warningLinked:linked.length===1,childrenVerified:true,modelCalls:a.metrics.modelCalls,toolExecutions:a.metrics.toolExecutions,inputTokens:a.metrics.inputTokens,outputTokens:a.metrics.outputTokens,latencyMs:a.metrics.latencyMs};
 });
 const complete=rows.every(r=>r.stopReason==='model_final'&&r.inputTokens!==null&&r.outputTokens!==null);
 const report={kind:'real local Ollama model and actual browser receipt inputs; SDK loopback receipts only, not Sentry Cloud',modelName,ollamaVersion:version,modelDigest:listed.digest,complete,rootReceipts:roots.length,warningReceipts:warnings.length,pairs:actual.length/2,rows};
 const output=resolve(process.argv[3]??'results/release-lab/local-model-smoke.json');mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(report,null,2)+'\n');
 console.log('REAL_MODEL_SMOKE '+JSON.stringify(report));
 assert.ok(complete,'Incomplete audits cannot be counted as a valid paired outcome');
}finally{await Sentry.close(2000);server.closeAllConnections();server.close();}
