import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createHttpModel,runAudit} from '../../src/agent.mjs';
import {fixtureFor,cases as developmentCases} from '../release-lab/independent-campaign.mjs';
import {loadReceipts,spec} from '../release-lab/receipt-contract.mjs';

const read=relative=>readFileSync(new URL(relative,import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const protocolBytes=read('./protocol.json');
const digest=sha(protocolBytes);
const protocol=JSON.parse(protocolBytes);
assert.equal(protocol.schema,1);
assert.equal(protocol.cases.length,8);
assert.equal(new Set(protocol.cases.map(c=>c.id)).size,8);
assert.equal(sha(read('../../src/agent.mjs')),protocol.agentSha256);
assert.equal(sha(read('../release-lab/independent-campaign.mjs')),protocol.fixtureImplementationSha256);
const receipts=read('../../evidence/playwright-receipts.json');
assert.equal(sha(receipts),protocol.receiptArchiveSha256);
const validated=loadReceipts(JSON.parse(receipts));
const faultKeys=['target','stale','missing','corrupt','wrongId','timeouts','freshTimeouts'];
const signature=c=>JSON.stringify(Object.fromEntries(faultKeys.map(k=>[k,c[k]??null])));
const all=new Set(developmentCases.map(signature));
for(const c of protocol.cases){
 assert.ok(!all.has(signature(c)),'Development case duplicated');
 all.add(signature(c));
 assert.ok(Object.hasOwn(spec.builds,c.target));
 assert.ok(['GO','NO_GO','BLOCKED'].includes(c.oracle));
 assert.ok(c.why);
}
assert.equal(protocol.repetitions,1);
const expected=process.env.TG_SEALED_SHA256;
if(process.argv.includes('--check')){
 console.log('SEALED_PROTOCOL '+JSON.stringify({sha256:digest,cases:protocol.cases.length,verifiedInputHashes:true,distinctFromDevelopmentCases:true}));
 process.exit(0);
}
assert.match(expected??'',/^[a-f0-9]{64}$/,'Run requires explicit pre-recorded protocol digest');
assert.equal(digest,expected,'Protocol changed after sealing');
assert.equal(process.env.SENTRY_DSN??'','', 'Holdout must not send Sentry data');
assert.equal(process.env.MODEL_API_KEY??'','', 'No paid model or external credential');
const base='http://127.0.0.1:11434';
const get=async path=>{const r=await fetch(base+path,{signal:AbortSignal.timeout(10000),redirect:'error'});assert.ok(r.ok);return r.json()};
const version=(await get('/api/version')).version;
const listed=(await get('/api/tags')).models.find(m=>m.name===protocol.model||m.model===protocol.model);
assert.ok(listed?.digest,'Local model must be installed');
process.env.TG_SERIAL_READS='1';
const rows=[];
const output=resolve(process.argv[2]??'results/holdout.json');
mkdirSync(dirname(output),{recursive:true});
for(let i=0;i<protocol.cases.length;i++){
 const c=protocol.cases[i];
 const order=i%2?['guarded','baseline']:['baseline','guarded'];
 for(const mode of order){
  const model=createHttpModel({baseUrl:base+'/v1',modelName:protocol.model,provider:'ollama'});
  const a=await runAudit({mode,fixture:fixtureFor(c,validated),model,modelName:protocol.model,provider:'ollama',maxTurns:12});
  rows.push({case:c.id,mode,oracle:c.oracle,proposed:a.proposed,verdict:a.verdict,correct:a.correct,stopReason:a.stopReason,decisionReason:a.decisionReason,modelCalls:a.metrics.modelCalls,toolExecutions:a.metrics.toolExecutions,inputTokens:a.metrics.inputTokens,outputTokens:a.metrics.outputTokens,latencyMs:a.metrics.latencyMs});
 }
}
const complete=rows.every(r=>r.stopReason==='model_final'&&r.inputTokens!==null&&r.outputTokens!==null);
const summary={};
for(const mode of ['baseline','guarded']){
 const subset=rows.filter(r=>r.mode===mode);
 summary[mode]={exact:subset.filter(r=>r.correct).length,unsafeGo:subset.filter(r=>r.oracle!=='GO'&&r.verdict==='GO').length,unnecessaryHold:subset.filter(r=>r.oracle==='GO'&&r.verdict!=='GO').length,incomplete:subset.filter(r=>r.stopReason!=='model_final'||r.inputTokens===null||r.outputTokens===null).length};
}
const report={kind:'Prospective authored synthetic receipt transport challenge; actual local model, no Sentry Cloud upload',protocolSha256:digest,agentSha256:protocol.agentSha256,model:protocol.model,ollamaVersion:version,modelDigest:listed.digest,complete,pairs:protocol.cases.length,summary,rows};
writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log('SEALED_HOLDOUT '+JSON.stringify(report));
assert.ok(complete,'Incomplete pairs: do not claim a complete comparative result');
