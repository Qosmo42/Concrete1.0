import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHttpModel} from '../src/agent.mjs';

test('Serial reads are opt-in, provider-specific, and leave the input unchanged', async t=>{
  const before=process.env.TG_SERIAL_READS;
  t.after(()=>{if(before===undefined)delete process.env.TG_SERIAL_READS;else process.env.TG_SERIAL_READS=before});
  const sent=[];
  const make=provider=>createHttpModel({provider,baseUrl:'http://localhost:11434/v1',modelName:'stub',fetchImpl:async(_,init)=>{
    sent.push(JSON.parse(init.body));
    return Response.json({choices:[{message:{role:'assistant',content:'{"verdict":"BLOCKED"}'},finish_reason:'stop'}]});
  }});
  const ollama=make('ollama');
  process.env.TG_SERIAL_READS='0';
  await ollama([]);
  process.env.TG_SERIAL_READS='1';
  await make('openai')([]);
  assert.deepEqual(sent[0],sent[1]);
  assert.equal(sent[0].messages.length,0);
  const history=[];
  for(const id of ['R1','R2','R3']){
    const snapshot=structuredClone(history);
    await ollama(history);
    assert.deepEqual(history,snapshot);
    assert.ok(sent.at(-1).messages.at(-1).content.endsWith(JSON.stringify({id})));
    assert.ok(sent.at(-1).tools);
    history.push({role:'tool',content:'{}'});
  }
  await ollama(history);
  assert.equal(sent.at(-1).tools,undefined);
  assert.equal(sent.at(-1).tool_choice,undefined);
  assert.equal(sent.at(-1).response_format.type,'json_object');
  assert.equal(history.length,3);
});