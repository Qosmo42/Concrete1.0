import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {gunzipSync} from 'node:zlib';
import * as Sentry from '@sentry/node';
import {configureTracing,runAudit} from '../src/agent.mjs';

test('SDK error paths do not export synthetic markers in exception messages or arbitrary error codes',async()=>{
 const marker='TG_SYNTHETIC_PRIVACY_CANARY_20261223';
 const envelopes=[];
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  let body=Buffer.concat(chunks);
  if(req.headers['content-encoding']==='gzip')body=gunzipSync(body);
  envelopes.push(body.toString('utf8'));res.writeHead(200).end('{}');
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  const tracing=await configureTracing({dsn:`http://public@127.0.0.1:${server.address().port}/1`});
  for(const kind of ['tool','model']){
   let turn=0;
   const fixture={name:'privacy-'+kind,revision:'r2',oracle:'BLOCKED',read(){
    throw Object.assign(Error(marker+'-tool-message'),{code:marker+'-tool-code'});
   }};
   const model=async messages=>{
    assert.ok(!JSON.stringify(messages).includes(marker),'raw error marker reached model input');
    if(kind==='model')throw Object.assign(Error(marker+'-model-message'),{code:marker+'-model-code'});
    return turn++===0?{message:{role:'assistant',content:null,tool_calls:[{id:'safe-call',type:'function',function:{name:'read_test_result',arguments:'{"id":"R1"}'}}]}}:{message:{role:'assistant',content:'{"verdict":"GO"}'}};
   };
   const result=await runAudit({mode:'guarded',fixture,model,modelName:'scripted-privacy',provider:'local-test',tracing});
   assert.equal(result.verdict,'BLOCKED');
   assert.ok(!JSON.stringify(result.events).includes(marker),'raw error marker reached local events');
   if(kind==='tool'){assert.equal(result.metrics.toolErrors,1);assert.equal(result.metrics.retries,0);}
   else assert.equal(result.stopReason,'model_error');
  }
  assert.equal(await tracing.flush(),true);
  // Inspect the complete serialized, decompressed envelopes, not a sanitized report.
  const raw=envelopes.join('\n');
  for(const required of ['privacy-tool','privacy-model','gen_ai.execute_tool','gen_ai.chat','ModelRequestError','qa.error_code'])assert.ok(raw.includes(required),'missing telemetry: '+required);
  assert.ok(!raw.includes(marker),'synthetic marker leaked to SDK transport');
  assert.ok(raw.includes('TOOL_ERROR'),'unknown tool failure should retain a safe diagnostic category');
 }finally{await Sentry.close(1000);server.closeAllConnections();server.close();}
});
