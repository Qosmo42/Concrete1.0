import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHttpModel,createFixture,runAudit} from '../src/agent.mjs';

const request = id => JSON.stringify({name:'read_test_result',arguments:{id,fresh:true}});
const final = '{"verdict":"GO"}';
function adapter(choices,provider='ollama'){
  const queue = [...choices];
  return createHttpModel({
    provider,baseUrl:'http://127.0.0.1:11434/v1',modelName:'stub',
    fetchImpl:async()=>{
      const [content,finish_reason='stop',tool_calls] = queue.shift();
      return Response.json({choices:[{message:{role:'assistant',content,tool_calls},finish_reason}]});
    }
  });
}

test('Ollama JSON conversion sets tool_calls and preserves the final stop',async()=>{
  const model=adapter([[request('R1')],[final]]);
  const first=await model([]);
  assert.equal(first.finishReason,'tool_calls');
  assert.equal(first.message.content,null);
  const [call]=first.message.tool_calls;
  assert.ok(call.id);
  assert.equal(call.function.name,'read_test_result');
  assert.deepEqual(JSON.parse(call.function.arguments),{id:'R1',fresh:true});
  const last=await model([]);
  assert.equal(last.finishReason,'stop');
  assert.equal(last.message.content,final);
});

test('guarded audit executes converted Ollama calls through the strict validator',async()=>{
  const model=adapter([[request('R1')],[request('R2')],[request('R3')],[final]]);
  const result=await runAudit({mode:'guarded',fixture:createFixture('clean'),model,provider:'ollama'});
  assert.equal(result.stopReason,'model_final');
  assert.equal(result.metrics.toolExecutions,3);
  assert.equal(result.verdict,'GO');
});

test('truncated JSON and inconsistent native calls still fail closed',async()=>{
  const native=[{id:'n',type:'function',function:{name:'read_test_result',arguments:'{"id":"R1"}'}}];
  for(const choice of [[request('R1'),'length'],[null,'stop',native]]){
    const result=await runAudit({mode:'guarded',fixture:createFixture('clean'),model:adapter([choice])});
    assert.equal(result.stopReason,'invalid_model_response');
    assert.equal(result.metrics.toolExecutions,0);
  }
  assert.deepEqual((await adapter([[null,'tool_calls',native]])([])).message.tool_calls,native);
});

test('other providers and ambiguous JSON never trigger conversion',async()=>{
  for(const [provider,content] of [['openai',request('R1')],['ollama','{"verdict":"GO","name":"read_test_result","arguments":{"id":"R1"}}']]){
    const response=await adapter([[content]],provider)([]);
    assert.equal(response.finishReason,'stop');
    assert.equal(response.message.tool_calls,undefined);
  }
});
