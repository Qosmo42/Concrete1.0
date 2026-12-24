import {benchmarkCases,createFixture} from './fixtures.mjs';

export const suites={
  smoke:['clean','defective','stale-green-fail-R3','wrong-revision-R1','stale-red-pass-R2','permanent-error-R3'],
  matrix:benchmarkCases
};

const quantile=(values,p)=>{const a=[...values].sort((a,b)=>a-b);return a[Math.max(0,Math.ceil(a.length*p)-1)]??null;};
export function summarize(rows){
 return Object.fromEntries(['baseline','guarded'].map(mode=>{
  const r=rows.filter(v=>v.mode===mode), sum=k=>r.reduce((n,x)=>n+x.metrics[k],0);
  return [mode,{runs:r.length,correct:r.filter(x=>x.stopReason==='model_final'&&x.verdict===x.oracle).length,unsafeGo:r.filter(x=>x.verdict==='GO'&&x.oracle!=='GO').length,unnecessaryHold:r.filter(x=>x.verdict!=='GO'&&x.oracle==='GO').length,unsupportedGo:r.filter(x=>x.verdict==='GO'&&x.missing.length>0).length,
    completed:r.filter(x=>x.stopReason==='model_final').length,
    modelErrors:r.filter(x=>x.stopReason==='model_error').length,p50Ms:quantile(r.map(x=>x.metrics.latencyMs),.5),p95Ms:quantile(r.map(x=>x.metrics.latencyMs),.95),modelCalls:sum('modelCalls'),toolCalls:sum('toolCalls'),toolExecutions:sum('toolExecutions'),cacheHits:sum('cacheHits'),staleRefreshes:sum('staleRefreshes'),retries:sum('retries'),inputTokens:r.every(x=>x.metrics.inputTokens!==null)?sum('inputTokens'):null,outputTokens:r.every(x=>x.metrics.outputTokens!==null)?sum('outputTokens'):null}];
 }));
}

// Derive the score from observations, never from a saved summary.
export function evaluate(report){
  const {suite,repetitions,runs}=report;
  if(!Object.hasOwn(suites,suite)||!Number.isInteger(repetitions)||repetitions<1||repetitions>5||
     !Array.isArray(runs)||runs.length!==suites[suite].length*repetitions*2)
    throw Error('Incomplete matrix');
  const keys=new Set(),invalid=new Set();
  for(const r of runs){
    const pair=r.round+':'+r.fixture;
    const key=pair+':'+r.mode;
    if(!Number.isInteger(r.round)||r.round<1||r.round>repetitions||
       !['baseline','guarded'].includes(r.mode)||!suites[suite].includes(r.fixture)||
       keys.has(key)||r.oracle!==createFixture(r.fixture).oracle||
       !['GO','NO_GO','BLOCKED'].includes(r.verdict))
      throw Error('Invalid or duplicate matrix row');
    keys.add(key);
    r.correct=r.stopReason==='model_final'&&r.verdict===r.oracle;
    if(r.stopReason!=='model_final')invalid.add(pair);
  }
  return {summary:summarize(runs),invalidPairs:invalid.size,valid:invalid.size===0};
}
