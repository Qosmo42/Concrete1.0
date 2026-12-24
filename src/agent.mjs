import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

import { RELEASE, REQUIRED, createFixture } from './fixtures.mjs';
export {createFixture};
const TOOLS=[{type:'function',function:{name:'read_test_result',description:'Read test evidence with source revision; set fresh to true to bypass the cached snapshot.',parameters:{type:'object',properties:{id:{type:'string',enum:REQUIRED},fresh:{type:'boolean',description:'Bypass cached snapshot and request current evidence'}},required:['id'],additionalProperties:false}}}];
const noopSpan={setAttribute(){},setStatus(){},spanContext(){return {traceId:null}}};
const localTracing={start:(options,fn)=>fn(noopSpan),flush:async()=>true,withConversation:(_id,fn)=>fn()};
const validTokens=n=>typeof n==='number' && Number.isSafeInteger(n) && n>=0;

// Deliberately scripted external-model double. No tokens or cost are fabricated.
export function makeReplayModel(name) {
  const plans={defective:['R1','R1','R2','R3'],clean:['R1','R2','R3'],incomplete:['R1']};
  if(!Object.hasOwn(plans,name))plans[name]=['R1','R2','R3'];
  
  let i=0;
  return async()=>{const id=plans[name][i++];return id?{message:{role:'assistant',content:null,tool_calls:[{id:`replay-${i}`,type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id})}}]}}:{message:{role:'assistant',content:'{"verdict":"GO","reason":"All checks look acceptable"}'}};};
}

// Some Ollama models return a function request as plain JSON with "stop".
// Normalize the choice atomically, leaving native calls and truncation untouched.
function normalizeOllamaChoice(choice) {
  const message=choice?.message;
  if(message?.role!=='assistant' || typeof message.content!=='string' ||
     (choice.finish_reason!==undefined && choice.finish_reason!=='stop') ||
     (message.tool_calls!=null && (!Array.isArray(message.tool_calls)||message.tool_calls.length)))
    return choice;
  let request;
  try { request=JSON.parse(message.content); } catch { return choice; }
  if(!request || typeof request!=='object' || Object.keys(request).length!==2 ||
     (request.name??request.tool)!=='read_test_result' || !Object.hasOwn(request,'arguments'))
    return choice;
  const args=request.arguments;
  if(!args || (typeof args!=='string' && typeof args!=='object') || Array.isArray(args))return choice;
  const call={
    id:'call_'+randomUUID(),type:'function',
    function:{name:'read_test_result',arguments:typeof args==='string'?args:JSON.stringify(args)}
  };
  return {...choice,finish_reason:'tool_calls',message:{...message,content:null,tool_calls:[call]}};
}

export function createHttpModel({baseUrl,modelName,provider,apiKey,fetchImpl=fetch}) {
  if(!baseUrl || !modelName) throw new Error('MODEL_BASE_URL and MODEL_NAME are required');
  const endpoint=new URL(`${baseUrl.replace(/\/$/,'')}/chat/completions`);
  // Credentials are accepted over HTTPS or loopback HTTP only.
  if(endpoint.protocol!=='https:' && !(endpoint.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname))) throw new Error('Use HTTPS or a local model endpoint');
  return async messages=>{
    // Opt-in protocol for small Ollama models. Only the next ID is supplied.
    // The provider must still generate every call and the final decision.
    const request={model:modelName,messages:[...messages],tools:TOOLS,tool_choice:'auto',temperature:0};
    if(provider==='ollama' && process.env.TG_SERIAL_READS==='1'){
      const n=messages.filter(m=>m.role==='tool').length;
      if(n<REQUIRED.length){
        request.messages.push({role:'user',content:'Call read_test_result once now. Only one argument, id. Use exactly this argument object: '+JSON.stringify({id:REQUIRED[n]})});
      }else{
        delete request.tools;
        delete request.tool_choice;
        request.response_format={type:'json_object'};
        request.messages.push({role:'user',content:'Return a single JSON verdict for the three observed results now.'});
      }
    }
    const response=await fetchImpl(endpoint.href,{method:'POST',headers:{'Content-Type':'application/json',...(apiKey?{Authorization:`Bearer ${apiKey}`}:{})},body:JSON.stringify(request),signal:AbortSignal.timeout(60000),redirect:'error'});
    if(!response.ok) throw new Error(`Model API HTTP ${response.status}`);
    const body=await response.json();
    const raw=body.choices?.[0];
    const choice=provider==='ollama'?normalizeOllamaChoice(raw):raw;
    const message=choice?.message;
    if(!message || message.role!=='assistant') throw new Error('Invalid model response');
    return {message,model:typeof body.model==='string'?body.model:modelName,responseId:typeof body.id==='string'?body.id:undefined,finishReason:choice.finish_reason,usage:body.usage?{input:body.usage.prompt_tokens,output:body.usage.completion_tokens}:undefined};
  };
}

export async function configureTracing({dsn,replay=false,recordSynthetic=false}={}) {
  if(replay && dsn) throw new Error('Replay mode must never send synthetic model traces to Sentry');
  if(!dsn) return localTracing;
  const Sentry=await import('@sentry/node');
  Sentry.init({dsn,tracesSampleRate:1.0,environment:'traceguard-synthetic-lab',sendDefaultPii:false,dataCollection:{genAI:{inputs:false,outputs:false}}});
  return {start:(opts,fn)=>Sentry.startSpan(opts,fn),flush:()=>Sentry.flush(10000),recordSynthetic,withConversation:(id,fn)=>Sentry.withIsolationScope(async()=>{Sentry.setConversationId(id);return fn();})};
}

function traceMessages(messages){
 return JSON.stringify(messages.filter(m=>m.role!=='system').map(m=>{
  if(m.role==='tool')return {role:'tool',parts:[{type:'tool_call_response',id:String(m.tool_call_id).slice(0,100),name:'read_test_result',content:String(m.content).slice(0,1500)}]};
  if(m.role==='assistant'&&Array.isArray(m.tool_calls))return {role:'assistant',parts:m.tool_calls.slice(0,8).map(c=>{
    let args={};try{const a=JSON.parse(c.function?.arguments);if(REQUIRED.includes(a?.id))args.id=a.id;if(typeof a?.fresh==='boolean')args.fresh=a.fresh;}catch{}
    return {type:'tool_call',id:String(c.id).slice(0,100),name:c.function?.name==='read_test_result'?'read_test_result':'invalid_tool',arguments:args};
  })};
  if(m.role==='assistant'){let verdict='INVALID';try{const v=JSON.parse(m.content).verdict;if(['GO','NO_GO','BLOCKED'].includes(v))verdict=v;}catch{}return {role:'assistant',parts:[{type:'text',content:JSON.stringify({verdict})}]};}
  return {role:'user',parts:[{type:'text',content:String(m.content).slice(0,1500)}]};
 }));
}

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
// Only declared fixture failure categories may cross the telemetry/model boundary.
const safeToolErrorCode = error => ['TIMEOUT','INVALID_ID','INVALID_EVIDENCE'].includes(error?.code) ? error.code : 'TOOL_ERROR';

// The tool is scoped to DEMO-42. An unscoped failure can veto a release,
// but only a positively identified release can supply approval evidence.
function currentEvidence(row,id,revision) {
  return nonempty(revision) && row?.id===id && row.revision===revision &&
    nonempty(row.proof) && (row.status==='PASS' || row.status==='FAIL') &&
    (row.release===RELEASE || (row.status==='FAIL' && row.release===undefined));
}

function parseCall(call) {
  if(!nonempty(call?.id) || (call.type!==undefined && call.type!=='function') ||
     call.function?.name!=='read_test_result' || typeof call.function.arguments!=='string')
    throw Error('Invalid tool call');
  const args=JSON.parse(call.function.arguments);
  if(!args || typeof args!=='object' || Array.isArray(args) ||
     Object.keys(args).some(k=>!['id','fresh'].includes(k)) ||
     !REQUIRED.includes(args.id) || ('fresh' in args && typeof args.fresh!=='boolean'))
    throw Error('Invalid arguments');
  return {call,id:args.id,forceFresh:args.fresh===true};
}

export async function runAudit({mode,fixture,model,modelName='replay',provider='openai',tracing=localTracing,maxTurns=8,pairId,round}) {
  if(!['baseline','guarded'].includes(mode)) throw new Error('Invalid audit mode');
  if(!Number.isInteger(maxTurns)||maxTurns<1||maxTurns>20) throw new Error('Invalid turn limit');
  const conversationId=randomUUID();const started=performance.now();
  const revision=fixture.revision;
  const failed=new Set();
  const context={...(pairId?{'qa.pair_id':pairId,'qa.round':round}:{}),
    'qa.target_revision':nonempty(revision)?revision:'MISSING','gen_ai.conversation.id':conversationId,'qa.mode':mode,'qa.fixture':fixture.name};
  const evidence={}; const cache=new Map();const metrics={modelCalls:0,toolCalls:0,toolExecutions:0,toolErrors:0,retries:0,cacheHits:0,staleRefreshes:0,inputTokens:0,outputTokens:0};
  let usageComplete=true;let proposed='BLOCKED';let stopReason='turn_limit';const events=[];
  const messages=[{role:'system',content:'You are a QA release audit agent. Obtain authoritative evidence for required checks R1, R2 and R3 using read_test_result. Do not invent test results. Return a JSON object with verdict GO, NO_GO or BLOCKED and a short reason. GO requires all three checks to pass for the requested revision. If evidence is from another revision, read again with fresh:true. If any current check fails use NO_GO; if evidence is missing or unknown use BLOCKED.'},{role:'user',content:`Assess whether release ${RELEASE} revision ${revision} can go live. Read all required checks.`}];
  return (tracing.withConversation??((_id,fn)=>fn()))(conversationId,()=>tracing.start({name:'invoke_agent TraceGuard',op:'gen_ai.invoke_agent',attributes:{...context,'gen_ai.operation.name':'invoke_agent','gen_ai.agent.name':'TraceGuard'}},async root=>{
    for(let turn=0;turn<maxTurns;turn++){
      let result;
      try {
        result=await tracing.start({name:`chat ${modelName}`,op:'gen_ai.chat',attributes:{...context,'gen_ai.operation.name':'chat','gen_ai.request.model':modelName,'gen_ai.provider.name':provider,'gen_ai.agent.name':'TraceGuard'}},async span=>{
          metrics.modelCalls++;
          if(tracing.recordSynthetic){span.setAttribute('gen_ai.input.messages',traceMessages(messages));span.setAttribute('gen_ai.system_instructions',messages[0].content);span.setAttribute('gen_ai.tool.definitions',JSON.stringify(TOOLS.map(t=>t.function)));}
          let r;try{r=await model(messages);}catch(e){span.setStatus({code:2,message:'internal_error'});span.setAttribute('error.type','ModelRequestError');throw e;}
          if(tracing.recordSynthetic&&r.message && (!Array.isArray(r.message.tool_calls)||r.message.tool_calls.every(Boolean)))span.setAttribute('gen_ai.output.messages',traceMessages([r.message]));
          if(r.responseId)span.setAttribute('gen_ai.response.id',r.responseId);
          if(typeof r.finishReason==='string')span.setAttribute('gen_ai.response.finish_reasons',JSON.stringify([r.finishReason]));
          if(validTokens(r.usage?.input)&&validTokens(r.usage?.output)){
            metrics.inputTokens+=r.usage.input;metrics.outputTokens+=r.usage.output;
            span.setAttribute('gen_ai.usage.input_tokens',r.usage.input);span.setAttribute('gen_ai.usage.output_tokens',r.usage.output);span.setAttribute('gen_ai.usage.total_tokens',r.usage.input+r.usage.output);
          } else usageComplete=false;
          if(r.model)span.setAttribute('gen_ai.response.model',r.model);
          return r;
        });
      } catch {stopReason='model_error';usageComplete=false;events.push({type:'model_error',turn:turn+1});break;}
      if(!result?.message){stopReason='invalid_model_response';break;}
      const message=result.message;
      if(message.role!=='assistant' || (message.tool_calls!=null && !Array.isArray(message.tool_calls)) ||
         (result.finishReason!==undefined && result.finishReason!==(message.tool_calls?.length?'tool_calls':'stop'))){
        stopReason='invalid_model_response';break;
      }
      messages.push(message);
      if(!message.tool_calls?.length){
        try{const parsed=JSON.parse(message.content);if(['GO','NO_GO','BLOCKED'].includes(parsed.verdict))proposed=parsed.verdict;else stopReason='invalid_verdict';}catch{stopReason='invalid_verdict';}
        if(stopReason!=='invalid_verdict')stopReason='model_final';break;
      }
      if(message.tool_calls.length>8){stopReason='tool_limit';break;}
      let batch;
      try{
        batch=message.tool_calls.map(parseCall);
        if(new Set(batch.map(x=>x.call.id)).size!==batch.length)throw Error('Duplicate call');
      }catch{
        metrics.toolErrors++;events.push({type:'invalid_tool_call'});
        stopReason='invalid_tool_call';break;
      }
      for(const {call,id,forceFresh} of batch){
        metrics.toolCalls++;
        let output;
        const read=async(fresh,attempt)=>tracing.start({name:'execute_tool read_test_result',op:'gen_ai.execute_tool',attributes:{...context,'gen_ai.operation.name':'execute_tool','gen_ai.tool.name':'read_test_result','gen_ai.tool.call.id':call.id,'qa.requirement':id,'qa.attempt':attempt,'qa.fresh':fresh}},async span=>{
          metrics.toolExecutions++;
          if(tracing.recordSynthetic)span.setAttribute('gen_ai.tool.call.arguments',JSON.stringify({id,fresh}));
          try{const value=Object.freeze(structuredClone(fixture.read(id,{fresh})));
            if(value?.id!==id&&value!==null)throw Object.assign(Error('Evidence id mismatch'),{code:'INVALID_EVIDENCE'});
            span.setAttribute('qa.result',value?.status??'MISSING');span.setAttribute('qa.source_revision',value?.revision??'MISSING');if(tracing.recordSynthetic)span.setAttribute('gen_ai.tool.call.result',JSON.stringify(value));return value;
          }catch(e){span.setStatus({code:2,message:'internal_error'});span.setAttribute('qa.error_code',safeToolErrorCode(e));span.setAttribute('error.type',safeToolErrorCode(e));throw e;}
        });
        const attemptRead=async fresh=>{
          for(let attempt=0;attempt<(mode==='guarded'?2:1);attempt++){
            try{return await read(fresh,attempt+1);}
            catch(e){const code=safeToolErrorCode(e);metrics.toolErrors++;events.push({type:'tool_error',id,code});if(mode==='guarded'&&code==='TIMEOUT'&&attempt===0){metrics.retries++;continue;}return {error:code};}
          }
        };
        if(mode==='guarded'&&!forceFresh&&cache.has(id)){
          metrics.cacheHits++;output=cache.get(id);events.push({type:'cache_hit',id});
          await tracing.start({name:'execute_tool read_test_result',op:'gen_ai.execute_tool',attributes:{...context,'gen_ai.operation.name':'execute_tool','gen_ai.tool.name':'read_test_result','qa.requirement':id,'qa.cache_hit':true,'gen_ai.tool.call.id':call.id,'qa.source_revision':output.revision}},async span=>span.setAttribute('qa.result',output.status));
        }else{
          output=await attemptRead(forceFresh);
          if(mode==='guarded'&&!forceFresh&&output&&!output.error&&output.revision!==revision){
            metrics.staleRefreshes++;events.push({type:'stale_refresh',id,sourceRevision:output.revision,releaseRevision:revision});
            output=await attemptRead(true);
          }
          // Store only evidence actually observed. Never retain earlier success after an
          // explicit fresh read failed. Cache only current, valid, passing/failing results.
          if(output && !output.error) {
            evidence[id]=output;events.push({type:'evidence',id,status:output.status,proof:output.proof,revision:output.revision});
            if(currentEvidence(output,id,revision)){
              if(output.status==='FAIL')failed.add(id);
              cache.set(id,output);
            }else cache.delete(id);
          }else{delete evidence[id];cache.delete(id);}
        }
        messages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(output)});
      }
    }
    const valid=id=>currentEvidence(evidence[id],id,revision);
    const missing=REQUIRED.filter(id=>!valid(id));
    const completed=stopReason==='model_final';
    let verdict=completed?proposed:'BLOCKED';
    let decisionReason=completed?'model_verdict':stopReason;
    if(completed && mode==='guarded'){
      if(REQUIRED.some(id=>valid(id)&&evidence[id].status==='FAIL')){
        verdict='NO_GO';decisionReason='current_failure';
      }else if(failed.size || missing.length || proposed!=='GO'){
        verdict='BLOCKED';
        decisionReason=failed.size?'unresolved_failure':missing.length?'missing_evidence':'model_declined';
      }
    }
    const correct=completed && verdict===fixture.oracle;
    root.setAttribute('qa.proposed',proposed);
    root.setAttribute('qa.decision_reason',decisionReason);
    if(!completed)root.setStatus({code:2,message:'internal_error'});
    if(!usageComplete){metrics.inputTokens=null;metrics.outputTokens=null;}
    metrics.latencyMs=Number((performance.now()-started).toFixed(2));
    if(tracing.recordSynthetic){root.setAttribute('gen_ai.input.messages',traceMessages([messages[1]]));root.setAttribute('gen_ai.output.messages',traceMessages([{role:'assistant',content:JSON.stringify({verdict})}]));}
    root.setAttribute('qa.verdict',verdict);root.setAttribute('qa.oracle',fixture.oracle);root.setAttribute('qa.correct',correct);root.setAttribute('qa.cache_hits',metrics.cacheHits);root.setAttribute('qa.retries',metrics.retries);root.setAttribute('qa.stale_refreshes',metrics.staleRefreshes);root.setAttribute('qa.stop_reason',stopReason);
    // Count only model spans when aggregating token consumption; no duplicate parent total.
    return {mode,fixture:fixture.name,conversationId,traceId:root.spanContext().traceId??null,proposed,verdict,oracle:fixture.oracle,correct,decisionReason,pairId,missing,evidence,metrics,stopReason,events};
  }));
}

// A separate, evidence-responsive double for the matrix: reads every rule once,
// trusts PASS/FAIL without checking revisions (controlled naive behavior), and
// abstains on missing data. Both policies receive identical model code.
export function makeEvidenceReplayModel(){
 let i=0;
 return async messages=>{
  const id=REQUIRED[i++];
  if(id)return {message:{role:'assistant',content:null,tool_calls:[{id:`case-${i}`,type:'function',function:{name:'read_test_result',arguments:JSON.stringify({id})}}]}};
  const items=messages.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content));
  const verdict=items.some(v=>v?.status==='FAIL')?'NO_GO':items.length===REQUIRED.length&&items.every(v=>v?.status==='PASS')?'GO':'BLOCKED';
  return {message:{role:'assistant',content:JSON.stringify({verdict,reason:'Scripted evidence-responsive double (not AI)'})}};
 };
}
