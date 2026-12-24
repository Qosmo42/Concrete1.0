import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {gunzipSync} from 'node:zlib';
import {readFileSync,writeFileSync} from 'node:fs';
import * as Sentry from '@sentry/node';
import {configureTracing,runAudit} from '../src/agent.mjs';
import {RELEASE} from '../src/fixtures.mjs';

// Real SDK transport, synthetic fixtures and scripted model. No DSN from the
// environment is used: the only destination is a disposable loopback receiver.
const cases=[
 {id:'stale-retry-veto',plan:['STALE PASS','TIMEOUT','FAIL'],verdict:'NO_GO',reason:'current_failure'},
 {id:'stale-retry-block',plan:['STALE PASS','TIMEOUT','TIMEOUT'],verdict:'BLOCKED',reason:'missing_evidence'},
 {id:'clean-control',plan:['PASS'],verdict:'GO',reason:'model_verdict'},
 {id:'model-error-control',plan:[],verdict:'BLOCKED',reason:'model_error',modelError:true},
];
const receipts=[];
const server=createServer(async(req,res)=>{
  try{
    assert.match(req.url,/\/envelope\//);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    let body=Buffer.concat(chunks);
    if(req.headers['content-encoding']==='gzip')body=gunzipSync(body);
    // Each received envelope contains one header then item headers and payloads.
    // Read items by their declared byte length when provided.
    let cursor=0;
    const line=()=>{let end=body.indexOf(10,cursor);if(end<0)end=body.length;const value=body.subarray(cursor,end);cursor=end+1;return value;};
    JSON.parse(line());
    while(cursor<body.length){
      const header=JSON.parse(line());
      let payload;
      if(Number.isInteger(header.length)){
        payload=body.subarray(cursor,cursor+header.length);cursor+=header.length;
        if(body[cursor]===10)cursor++;
      }else payload=line();
      if(['span','transaction','event'].includes(header.type))receipts.push({type:header.type,value:JSON.parse(payload)});
    }
    res.writeHead(200).end('{}');
  }catch(e){res.writeHead(400).end('invalid envelope');receipts.push({type:'receiver-error',value:e.message});}
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const r=[];
try{
  const tracing=await configureTracing({dsn:`http://public@127.0.0.1:${server.address().port}/1`});
  // Scope the warning inside the live agent root so the SDK links them.
  // This is a lab-only diagnostic integration, not a deployed alert rule.
  const observed={...tracing,start:(opts,fn)=>tracing.start(opts,async span=>{
    const result=await fn(span);
    if(opts.op==='gen_ai.invoke_agent'&&result.proposed==='GO'&&result.verdict!=='GO'){
      Sentry.withScope(scope=>{
        scope.setTag('qa.signal','guard_veto');
        scope.setTag('qa.fixture',result.fixture);
        scope.setTag('qa.verdict',result.verdict);
        Sentry.captureMessage(`TraceGuard: unsafe optimistic proposal vetoed (${result.verdict})`,'warning');
      });
    }
    return result;
  })};
  for(const c of cases){
    let cursor=0,turn=0;
    const fixture={name:c.id,revision:'r2',oracle:c.verdict,read(id){
      const step=id==='R1'?c.plan[cursor++]:'PASS';
      assert.ok(step);
      if(step==='TIMEOUT')throw Object.assign(Error('Synthetic timeout'),{code:'TIMEOUT'});
      const revision=step==='STALE PASS'?'r1':'r2';
      return {id,status:step==='STALE PASS'?'PASS':step,release:RELEASE,revision,proof:`${id}-${revision}-synthetic`};
    }};
    const model=async()=>{
      if(c.modelError)throw Error('Synthetic model error');
      const id=['R1','R2','R3'][turn++];
      return id?{message:{role:'assistant',content:null,tool_calls:[{id:`case-${turn}`,type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id})}}]}}:{message:{role:'assistant',content:'{"verdict":"GO"}'}};
    };
    const result=await runAudit({mode:'guarded',fixture,model,modelName:'scripted-go',provider:'local-test',tracing:observed});
    assert.equal(cursor,c.plan.length);
    assert.equal(result.verdict,c.verdict);
    assert.equal(result.decisionReason,c.reason);
    assert.equal(result.metrics.inputTokens,null);
    assert.equal(result.metrics.outputTokens,null);
    r.push(result);
  }
  assert.equal(await tracing.flush(),true);
  assert.equal(receipts.filter(x=>x.type==='receiver-error').length,0);

  // SDK v11 streams span batches instead of legacy transaction envelopes.
  const readSpans=()=>receipts.filter(x=>x.type==='span').flatMap(x=>x.value.items).map(s=>({
    ...s,data:Object.fromEntries(Object.entries(s.attributes).map(([k,v])=>[k,v.value])),op:s.attributes['sentry.op']?.value
  }));
  const readWarnings=()=>receipts.filter(x=>x.type==='event').map(x=>x.value).filter(x=>x.message?.startsWith('TraceGuard: unsafe optimistic proposal vetoed ('));
  const expectedSpanCount=r.reduce((n,a)=>n+1+a.metrics.modelCalls+a.metrics.toolExecutions,0);
  const deadline=Date.now()+5000;
  while(Date.now()<deadline && (readSpans().filter(s=>s.op?.startsWith('gen_ai.')).length<expectedSpanCount||readWarnings().length<2)){
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.equal(receipts.filter(x=>x.type==='receiver-error').length,0);
  const spans=readSpans();
  const transactions=spans.filter(x=>x.op==='gen_ai.invoke_agent');
  const warnings=readWarnings();
  assert.equal(transactions.length,cases.length);
  assert.equal(warnings.length,2);
  const raw=JSON.stringify(receipts);
  for(const term of ['Assess whether release','You are a QA release audit agent','gen_ai.input.messages','gen_ai.output.messages','gen_ai.system_instructions','gen_ai.usage.input_tokens','gen_ai.usage.output_tokens'])assert.ok(!raw.includes(term),`Unexpected sensitive or fabricated content: ${term}`);
  const results=r.map((audit,i)=>{
    const c=cases[i],root=transactions.find(x=>x.trace_id===audit.traceId);
    assert.ok(root,`Missing receipt for ${c.id}`);
    const attrs=root.data;
    assert.equal(attrs['qa.fixture'],c.id);
    assert.equal(attrs['qa.verdict'],c.verdict);
    assert.equal(attrs['qa.proposed'],audit.proposed);
    assert.equal(attrs['qa.decision_reason'],c.reason);
    const ai=spans.filter(s=>s.trace_id===audit.traceId&&['gen_ai.chat','gen_ai.execute_tool'].includes(s.op));
    assert.ok(ai.length>0);
    for(const s of ai){assert.equal(s.trace_id,root.trace_id);assert.equal(s.parent_span_id,root.span_id);}
    assert.equal(ai.filter(s=>s.op==='gen_ai.chat').length,audit.metrics.modelCalls);
    assert.equal(ai.filter(s=>s.op==='gen_ai.execute_tool').length,audit.metrics.toolExecutions);
    assert.equal(new Set(ai.map(s=>s.span_id)).size,ai.length);
    assert.equal(root.status,c.modelError?'error':'ok');
    const attempts=ai.filter(s=>s.op==='gen_ai.execute_tool'&&s.data['qa.requirement']==='R1').sort((a,b)=>a.start_timestamp-b.start_timestamp).map(s=>({
      source:s.data['qa.source_revision']??null,target:s.data['qa.target_revision'],
      fresh:s.data['qa.fresh'],attempt:s.data['qa.attempt'],
      result:s.data['qa.error_code']??s.data['qa.result'],status:s.status??'unset'
    }));
    assert.deepEqual(attempts.map(a=>a.source==='r1'&&a.result==='PASS'?'STALE PASS':a.result),c.plan);
    const linked=warnings.filter(x=>x.contexts?.trace?.trace_id===audit.traceId);
    const nearMiss=audit.proposed==='GO'&&audit.verdict!=='GO';
    assert.equal(linked.length,nearMiss?1:0);
    for(const w of linked){assert.equal(w.level,'warning');assert.equal(w.tags['qa.signal'],'guard_veto');assert.equal(w.tags['qa.fixture'],c.id);assert.equal(w.tags['qa.verdict'],c.verdict);assert.equal(w.contexts.trace.span_id,root.span_id);}
    if(c.modelError){assert.equal(root.status,'error');assert.equal(ai.find(s=>s.op==='gen_ai.chat').status,'error');}
    return {id:c.id,proposed:attrs['qa.proposed'],verdict:attrs['qa.verdict'],reason:attrs['qa.decision_reason'],rootStatus:root.status??'unset',modelSpans:ai.filter(s=>s.op==='gen_ai.chat').length,toolSpans:ai.filter(s=>s.op==='gen_ai.execute_tool').length,parentLinksVerified:true,warningLinked:nearMiss,attempts};
  });
  // Independent receipt reconciliation. Deliberately omit exactly one actual
  // received root from a copy of the receipt set; this simulates receipt loss,
  // not a real crash, and demonstrates why absence cannot mean success.
  const expected=cases.map(c=>c.id);
  const received=results.map(x=>x.id);
  const reconcile=ids=>expected.filter(id=>!ids.includes(id));
  assert.deepEqual(reconcile(received),[]);
  const simulatedMissing=reconcile(received.filter(id=>id!=='stale-retry-block'));
  assert.deepEqual(simulatedMissing,['stale-retry-block']);
  const report={sdkVersion:transactions[0].data['sentry.sdk.version'],kind:'real Sentry SDK envelopes received on loopback; scripted model, synthetic data; no Sentry Cloud upload',rootReceipts:transactions.length,warningReceipts:warnings.length,linkedWarnings:results.filter(x=>x.warningLinked).length,results,reconciliation:{expected:expected.length,received:received.length,missing:[],simulatedReceiptLoss:{missing:simulatedMissing,outcome:'unverified — not success'}},rawPromptsOrTokenCountsExported:false};
  const json=JSON.stringify(report,null,2)+'\n';
  const output=new URL('../evidence/sentry-sdk-lab.json',import.meta.url);
  if(process.argv.includes('--write'))writeFileSync(output,json);
  if(process.argv.includes('--check'))assert.equal(readFileSync(output,'utf8'),json,'Archived SDK lab differs from fresh replay');
  process.stdout.write(json);
}finally{
  await Sentry.close(1000);
  server.closeAllConnections();server.close();
}
