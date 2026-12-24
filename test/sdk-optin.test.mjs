import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {gunzipSync} from 'node:zlib';
import {configureTracing,createHttpModel,createFixture,runAudit} from '../src/agent.mjs';
test('reference SDK receives explicitly enabled synthetic conversation and stale evidence recovery',async()=>{
 const envelopes=[];let calls=0;
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);let body=Buffer.concat(chunks);
  if(req.headers['content-encoding']==='gzip')body=gunzipSync(body);
  if(req.url==='/v1/chat/completions'){
   const id=['R1','R2','R3'][calls++];
   const message=id?{role:'assistant',content:null,tool_calls:[{id:`synthetic-${calls}`,type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id})}}]}:{role:'assistant',content:'{"verdict":"GO","reason":"not included in tracing"}'};
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({id:'stub-response',model:'test-only',choices:[{message,finish_reason:id?'tool_calls':'stop'}],usage:{prompt_tokens:11,completion_tokens:7}}));
  }else if(req.url.includes('/envelope')){envelopes.push(body.toString('utf8'));res.writeHead(200);res.end('{}');}
  else {res.writeHead(404);res.end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;
 try{
  const tracing=await configureTracing({dsn:`http://public@127.0.0.1:${port}/1`,recordSynthetic:true});
  const result=await runAudit({mode:'guarded',fixture:createFixture('stale-green-fail-R3'),model:createHttpModel({baseUrl:`http://127.0.0.1:${port}/v1`,modelName:'test-only'}),modelName:'test-only',provider:'test-only',pairId:'pair-123',round:1,tracing});
  assert.equal(result.verdict,'NO_GO');assert.equal(result.metrics.staleRefreshes,1);assert.equal(await tracing.flush(),true);
  const raw=envelopes.join('\n');
  for(const term of ['qa.proposed','qa.decision_reason','current_failure','qa.target_revision','qa.round','qa.pair_id','pair-123','gen_ai.conversation.id',result.conversationId,'gen_ai.input.messages','gen_ai.output.messages','gen_ai.tool.call.arguments','gen_ai.tool.call.result','qa.source_revision','qa.stale_refreshes','gen_ai.response.finish_reasons'])assert.ok(raw.includes(term),term);
  assert.ok(!raw.includes('not included in tracing'),'raw unrestricted model reason is not recorded');
 }finally{server.closeAllConnections();server.close();}
});
