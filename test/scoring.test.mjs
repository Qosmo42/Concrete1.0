import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,suites} from '../src/scoring.mjs';
import {createFixture,runAudit} from '../src/agent.mjs';
import {makeRevisionReplay} from '../src/revision-replay.mjs';

async function matrix(modelFactory,suite='smoke'){
  const runs=[];
  for(const name of suites[suite]){
    for(const mode of ['baseline','guarded']){
      const result=await runAudit({mode,fixture:createFixture(name),model:modelFactory()});
      runs.push({...result,round:1});
    }
  }
  return {runs,suite,repetitions:1};
}

test('even expected abstentions earn no credit during an outage',async()=>{
  const report=await matrix(()=>async()=>{throw Error('offline')});
  for(const row of report.runs)row.correct=true;
  const {valid,invalidPairs,summary}=evaluate(report);
  assert.equal(valid,false);
  assert.equal(invalidPairs,6);
  for(const arm of Object.values(summary)){
    assert.equal(arm.correct,0);
    assert.equal(arm.modelErrors,6);
    assert.equal(arm.completed,0);
  }
});

test('reject incomplete, duplicated or mislabeled pairs',async()=>{
  const report=await matrix(()=>makeRevisionReplay(false));
  const [a,b]=report.runs;
  assert.throws(()=>evaluate({...report,runs:report.runs.slice(1)}));
  report.runs[1]=a;
  assert.throws(()=>evaluate(report));
  report.runs[1]={...b,oracle:'BLOCKED'};
  assert.throws(()=>evaluate(report));
});

for(const retry of [false,true])test('revision-aware comparator, retry='+retry,async()=>{
  const report=await matrix(()=>makeRevisionReplay(retry),'matrix');
  const {summary,valid}=evaluate(report);
  assert(valid);
  assert.equal(summary.baseline.correct,retry?38:31);
  assert.equal(summary.guarded.correct,38);
  assert.equal(summary.baseline.unsafeGo,0);
  assert.equal(summary.guarded.unsupportedGo,0);
});
