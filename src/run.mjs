import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createFixture, makeReplayModel, createHttpModel, configureTracing, runAudit } from './agent.mjs';

async function main(){
 const flags=process.argv.slice(2);const replay=flags.includes('--replay');const live=flags.includes('--live');
 if(replay===live)throw new Error('Choose exactly one: --replay or --live');
 const outIndex=flags.indexOf('--out');const output=outIndex>=0?flags[outIndex+1]:'results/comparison.json';
 if(!output)throw new Error('--out requires a path');
 let tracing, modelName, provider;
 if(live){
  if(!process.env.SENTRY_DSN)throw new Error('SENTRY_DSN is required for challenge live runs');
  if(process.env.SEND_SENTRY!=='1')throw new Error('Set SEND_SENTRY=1 explicitly');
  if(!process.env.MODEL_BASE_URL||!process.env.MODEL_NAME)throw new Error('MODEL_BASE_URL and MODEL_NAME are required');
  const host=new URL(process.env.MODEL_BASE_URL).hostname;
  if(!['127.0.0.1','localhost','[::1]'].includes(host)&&process.env.ALLOW_HOSTED_MODEL!=='1')throw Error('Explicit hosted model permission required');
  modelName=process.env.MODEL_NAME;provider=process.env.MODEL_PROVIDER||'ollama';
  tracing=await configureTracing({dsn:process.env.SENTRY_DSN,recordSynthetic:process.env.RECORD_SYNTHETIC==='1'});
 }else{modelName='scripted-replay';provider='replay';tracing=await configureTracing({replay:true,dsn:''});}
 const report={execution:replay?'replay':'model-endpoint',generatedAt:new Date().toISOString(),model:modelName,runs:[]};
 for(const name of ['defective','clean'])for(const mode of ['baseline','guarded']){
  const model=replay?makeReplayModel(name):createHttpModel({baseUrl:process.env.MODEL_BASE_URL,modelName,provider,apiKey:process.env.MODEL_API_KEY});
  const result=await runAudit({mode,fixture:createFixture(name),model,modelName,provider,tracing});
  report.runs.push(result);
 }
 report.valid=report.runs.every(r=>r.stopReason==='model_final');
 if(!report.valid)process.exitCode=3;
 report.flushCompleted=live?await tracing.flush():null;
 await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(`${report.execution.toUpperCase()} | ${report.model} | ${output}`);
 console.table(report.runs.map(r=>({fixture:r.fixture,mode:r.mode,model:r.proposed,verdict:r.verdict,oracle:r.oracle,correct:r.correct,missing:r.missing.join(','),calls:r.metrics.modelCalls,tools:r.metrics.toolExecutions,retries:r.metrics.retries,cache:r.metrics.cacheHits,tokens:r.metrics.inputTokens===null?null:r.metrics.inputTokens+r.metrics.outputTokens,ms:r.metrics.latencyMs})));
 if(replay)console.log('Replay only: scripted model; no provider token usage, model cost, or Sentry telemetry.');
 else {console.log('Sentry flush completed:',report.flushCompleted,'; verify the listed trace IDs in the Sentry UI before claiming ingestion.');if(report.valid&&!report.flushCompleted)process.exitCode=2;}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
