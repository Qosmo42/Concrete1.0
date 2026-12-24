import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAudit, createFixture, makeReplayModel, createHttpModel, configureTracing } from '../src/agent.mjs';

// A false release approval must remain visible as a baseline failure, not be hidden.
test('baseline accepts an unsupported GO verdict while the oracle rejects it', async () => {
  const result = await runAudit({ mode:'baseline', fixture:createFixture('defective'), model:makeReplayModel('defective') });
  assert.equal(result.verdict,'GO'); assert.equal(result.oracle,'NO_GO'); assert.equal(result.correct,false);
});
test('guarded release audit blocks a failing required test despite model GO', async () => {
  const result = await runAudit({mode:'guarded',fixture:createFixture('defective'),model:makeReplayModel('defective')});
  assert.equal(result.verdict,'NO_GO'); assert.equal(result.correct,true); assert.equal(result.evidence.R3.status,'FAIL');
});
test('guarded audit retries a transient read and reuses duplicate evidence', async () => {
  const result=await runAudit({mode:'guarded',fixture:createFixture('defective'),model:makeReplayModel('defective')});
  assert.equal(result.metrics.toolErrors,1); assert.equal(result.metrics.retries,1); assert.equal(result.metrics.cacheHits,1);
  assert.equal(result.metrics.toolExecutions,4); assert.equal(result.evidence.R3.status,'FAIL');
});
test('guarded audit denies GO when a required result is not observed',async()=>{
  const result=await runAudit({mode:'guarded',fixture:createFixture('clean'),model:makeReplayModel('incomplete')});
  assert.equal(result.verdict,'BLOCKED'); assert.deepEqual(result.missing,['R2','R3']); assert.equal(result.correct,false);
});
test('clean release is approved only with all required evidence',async()=>{
  const result=await runAudit({mode:'guarded',fixture:createFixture('clean'),model:makeReplayModel('clean')});
  assert.equal(result.verdict,'GO');assert.equal(result.correct,true);assert.equal(result.metrics.toolExecutions,3);
});
test('an agent that loops is bounded and fails closed',async()=>{
  const model=async()=>({message:{role:'assistant',tool_calls:[{id:'same',type:'function',function:{name:'read_test_result',arguments:'{"id":"R1"}'}}]},usage:{input:1,output:1}});
  const result=await runAudit({mode:'guarded',fixture:createFixture('clean'),model,maxTurns:2});
  assert.equal(result.verdict,'BLOCKED');assert.equal(result.metrics.modelCalls,2);assert.equal(result.metrics.cacheHits,1);assert.equal(result.stopReason,'turn_limit');
});
test('no fabricated usage when provider omits tokens',async()=>{
  const model=async()=>({message:{role:'assistant',content:'{"verdict":"GO"}'}});
  const result=await runAudit({mode:'guarded',fixture:createFixture('clean'),model});
  assert.equal(result.metrics.inputTokens,null); assert.equal(result.metrics.outputTokens,null);
});
test('HTTP adapter sends tools and reads real provider token counts',async()=>{
  const model=createHttpModel({baseUrl:'https://example.invalid/v1',modelName:'test-model',apiKey:'test-only',fetchImpl:async(url, init)=>{
    assert.equal(url,'https://example.invalid/v1/chat/completions'); const body=JSON.parse(init.body); assert.equal(body.model,'test-model'); assert.equal(body.tools[0].function.name,'read_test_result');
    return new Response(JSON.stringify({model:'test-model',choices:[{message:{role:'assistant',content:'{"verdict":"GO"}'}}],usage:{prompt_tokens:11,completion_tokens:7}}),{status:200});
  }});
  const res=await model([{role:'user',content:'Audit release'}]);assert.deepEqual(res.usage,{input:11,output:7});
});
test('replay cannot initialize Sentry even with a configured DSN',async()=>{
  await assert.rejects(()=>configureTracing({dsn:'https://example.invalid/1',replay:true}),/replay/i);
});
