import {writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';

import {createFixture,makeEvidenceReplayModel,createHttpModel,configureTracing,runAudit} from './agent.mjs';
const arg=(flag,def)=>{const i=process.argv.indexOf(flag);return i===-1?def:process.argv[i+1];};
import {suites,evaluate} from './scoring.mjs';
import {randomUUID} from 'node:crypto';
import {makeRevisionReplay} from './revision-replay.mjs';
const main=async()=>{
 const live=process.argv.includes('--live'),replay=process.argv.includes('--replay');
 if(live===replay)throw Error('Choose exactly one --live or --replay');
 const runs=Number(arg('--repetitions','1'));if(!Number.isSafeInteger(runs)||runs<1||runs>5)throw Error('repetitions must be 1..5');
 const suite=arg('--suite','smoke');if(!['smoke','matrix'].includes(suite))throw Error('Unknown suite');
 const cases=suites[suite];
 const policy=arg('--policy','naive');
 if(!['naive','revision','retry'].includes(policy)||(live&&process.argv.includes('--policy')))
   throw Error('Replay policies: naive, revision, retry');
 const output=arg('--out',live?'results/live-matrix.json':'results/replay-matrix.json');
 let modelName='scripted-evidence-double',provider='replay',tracing;
 if(policy!=='naive')modelName='scripted-'+policy;
 if(live){
  if(process.env.SEND_SENTRY!=='1'||!process.env.SENTRY_DSN||!process.env.MODEL_BASE_URL||!process.env.MODEL_NAME)throw Error('Set SEND_SENTRY=1, SENTRY_DSN, MODEL_BASE_URL and MODEL_NAME explicitly');
  const endpoint=new URL(process.env.MODEL_BASE_URL);
  if(!['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)&&process.env.ALLOW_HOSTED_MODEL!=='1')throw Error('Hosted model disabled by default; verify rate and explicitly set ALLOW_HOSTED_MODEL=1');
  modelName=process.env.MODEL_NAME;provider=process.env.MODEL_PROVIDER||'ollama';tracing=await configureTracing({dsn:process.env.SENTRY_DSN,recordSynthetic:process.env.RECORD_SYNTHETIC==='1'});
 }else tracing=await configureTracing({replay:true});
 const report={experimentId:randomUUID(),provider,execution:live?'model-endpoint':'scripted-matrix-not-LLM',generatedAt:new Date().toISOString(),suite,repetitions:runs,model:modelName,telemetryReceiptVerified:false,runs:[]};
 await mkdir(dirname(output),{recursive:true});
 // Alternate execution order to reduce systematic warm-up bias.
 for(let round=0;round<runs;round++)for(let i=0;i<cases.length;i++){
  const name=cases[i];const order=(round+i)%2?['guarded','baseline']:['baseline','guarded'];
  for(const mode of order){
   const model=live?createHttpModel({baseUrl:process.env.MODEL_BASE_URL,modelName,provider,apiKey:process.env.MODEL_API_KEY}):policy==='naive'?makeEvidenceReplayModel():makeRevisionReplay(policy==='retry');
   const result=await runAudit({mode,fixture:createFixture(name),model,modelName,provider,tracing,pairId:report.experimentId+':'+(round+1)+':'+name,round:round+1});
   report.runs.push({round:round+1,...result});
   // Preserve partial measurements on interruption.
   await writeFile(output,JSON.stringify(report,null,2)+'\n');
  }
 }
 report.flushCompleted=live?await tracing.flush():null;Object.assign(report,evaluate(report));report.complete=true;await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.summary,null,2));
 if(!report.valid){
   console.error('INVALID experiment: '+report.invalidPairs+' incomplete model pairs');
   process.exitCode=3;
 }else if(live&&!report.flushCompleted)process.exitCode=2;
};
main().catch(e=>{console.error(e.message);process.exitCode=1;});
