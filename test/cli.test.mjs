import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const env={...process.env,SENTRY_DSN:''};
test('CLI replay writes a labeled comparison with no fake token or trace data',()=>{
 const dir=mkdtempSync(join(tmpdir(),'traceguard-'));try{
 const out=join(dir,'report.json');const run=spawnSync(process.execPath,['src/run.mjs','--replay','--out',out],{env,encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);const report=JSON.parse(readFileSync(out,'utf8'));assert.equal(report.execution,'replay');assert.equal(report.runs.length,4);assert.equal(report.runs[0].traceId,null);assert.equal(report.runs[0].metrics.inputTokens,null);assert.equal(report.runs[0].correct,false);assert.equal(report.runs[1].correct,true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('live CLI refuses to run without model configuration and Sentry DSN',()=>{
 const run=spawnSync(process.execPath,['src/run.mjs','--live'],{env:{...env,MODEL_BASE_URL:'',MODEL_NAME:''},encoding:'utf8'});assert.notEqual(run.status,0);assert.match(run.stderr,/SENTRY_DSN|MODEL_BASE_URL/);
});
