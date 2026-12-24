import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {gunzipSync} from 'node:zlib';
import {configureTracing,createHttpModel,createFixture,runAudit} from '../src/agent.mjs';

test('real Sentry SDK exports agent, model, tools and provider usage to local test receiver',async()=>{
 const envelopes=[];let calls=0;
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);let body=Buffer.concat(chunks);
  if(req.headers['content-encoding']==='gzip')body=gunzipSync(body);
  if(req.url==='/v1/chat/completions'){
   const input=JSON.parse(body);assert.equal(input.tools[0].function.name,'read_test_result');const id=['R1','R2','R3'][calls++];
   const message=id?{role:'assistant',content:null,tool_calls:[{id:`call-${calls}`,type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id})}}]}:{role:'assistant',content:'{"verdict":"GO"}'};
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({model:'test-only',choices:[{message}],usage:{prompt_tokens:11,completion_tokens:7}}));
  }else if(req.url.includes('/envelope')){envelopes.push(body.toString('utf8'));res.writeHead(200);res.end('{}');}
  else{res.writeHead(404);res.end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;
 try {
  const tracing=await configureTracing({dsn:`http://public@127.0.0.1:${port}/1`});
  const model=createHttpModel({baseUrl:`http://127.0.0.1:${port}/v1`,modelName:'test-only'});
  const result=await runAudit({mode:'guarded',fixture:createFixture('clean'),model,modelName:'test-only',provider:'test-only',tracing});
  assert.equal(result.verdict,'GO');assert.equal(result.metrics.inputTokens,44);assert.equal(result.metrics.outputTokens,28);assert.match(result.traceId,/^[a-f0-9]{32}$/);assert.equal(await tracing.flush(),true);
  const raw=envelopes.join('\n');
  for(const term of ['gen_ai.invoke_agent','gen_ai.chat','gen_ai.execute_tool','gen_ai.usage.input_tokens','gen_ai.usage.output_tokens','gen_ai.tool.name',result.traceId]) assert.ok(raw.includes(term),`missing from captured envelope: ${term}`);
  assert.ok(!raw.includes('Assess whether release DEMO-42'), 'raw prompts should not be exported');
 }finally{server.closeAllConnections();server.close();}
});
