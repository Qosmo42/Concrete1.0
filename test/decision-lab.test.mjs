import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {Script} from 'node:vm';
const base=new URL('../',import.meta.url);
test('paired trace review and decision lab reproduce exact archived values without editing evidence',()=>{
 const read=p=>readFileSync(new URL(p,base),'utf8');
 const paths=['docs/replay.html','docs/decision-lab.html'];
 const before=paths.map(read);
 execFileSync(process.execPath,['scripts/build-judge-replay.mjs'],{cwd:base,encoding:'utf8'});
 const obs=JSON.parse(read('evidence/cloud-child-reconciliation-2026-12-23.json'));
 const manifest=JSON.parse(read('evidence/cloud-smoke-2026-12-22.json'));
 for(const [i,p] of paths.entries()){
  const html=read(p);assert.equal(html,before[i]);
  const body=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];new Script(body);
  const payload=JSON.parse(body.match(/const data=(\{.*?\});const \$/s)[1]);
  assert.equal(payload.cases.length,3);
  assert.deepEqual(payload.cases.map(c=>c.guarded.oracle),['BLOCKED','NO_GO','GO']);
  for(const c of payload.cases){
   assert.deepEqual(c.observed,obs.rows.find(r=>r.case===c.id&&r.mode==='guarded'));
   assert.deepEqual(c.observedReference,obs.rows.find(r=>r.case===c.id&&r.mode==='baseline'));
   assert.deepEqual(c.reference,manifest.rows.find(r=>r.case===c.id&&r.mode==='baseline'));
   assert.deepEqual(c.guarded,manifest.rows.find(r=>r.case===c.id&&r.mode==='guarded'));
  }
  assert.equal(payload.cases[0].evidence[0].initial,null);
  assert.equal(payload.cases[1].evidence[2].initial.status,'PASS');
  assert.equal(payload.cases[1].evidence[2].current.status,'FAIL');
  assert.ok(payload.cases[2].evidence.every(e=>e.initial.status==='PASS'&&e.initial.revision===payload.cases[2].target));
 }
});

test('Cloud evidence panel exposes all 12 CI/Sentry comparisons with exact counts and explicit identity limits',()=>{
 const html=readFileSync(new URL('docs/replay.html',base),'utf8');
 const panel=html.match(/<section[^>]*id="cloud-reconciliation"[^>]*>([\s\S]*?)<\/section>/)?.[1];
 assert.ok(panel,'Cloud reconciliation panel must be present in the generated guided review');
 const cells=[...panel.matchAll(/<tr data-case="([^"]+)" data-mode="([^"]+)">([\s\S]*?)<\/tr>/g)];
 const archive=JSON.parse(readFileSync(new URL('evidence/cloud-child-reconciliation-2026-12-23.json',base)));
 assert.equal(cells.length,12);
 const keys=new Set();
 const fmt=n=>n.toLocaleString('en-US');
 for(const [,fixture,mode,row] of cells){
  const key=fixture+':'+mode;
  assert.ok(!keys.has(key),'Duplicate comparison '+key);keys.add(key);
  const a=archive.rows.find(r=>r.case===fixture&&r.mode===mode);assert.ok(a,key);
  const numbers=[...row.matchAll(/<td class="recon-value">([^<]+)<\/td>/g)].map(m=>m[1]);
  assert.deepEqual(numbers,[[a.observedModelCalls,a.manifestModelCalls],[a.observedToolSpans,a.manifestToolExecutions],[a.observedTokenTotal,a.manifestTokenTotal]].map(pair=>pair.map(fmt).join(' / ')));
  assert.match(row,/0 \/ 0 \/ 0/);
  assert.match(row,fixture==='missing-auth-proof'?/Indirect match/:/Direct label/);
 }
 for(const value of ['12/12','48','40','22,049','1/2','2 indirect matches']) assert.ok(panel.includes(value),value);
 assert.match(panel,/second warning remains unverified/i);
 assert.match(panel,/not.*every span attribute/i);
 assert.match(readFileSync(new URL('docs/decision-lab.html',base),'utf8'),/href="replay\.html#cloud-reconciliation"/);
});

test('portable release reports are reproducible, source-bound and distinguish missing, stale and current evidence',()=>{
 const read=p=>readFileSync(new URL(p,base),'utf8');
 const cases=['missing-auth-proof','stale-all-invoice','healthy'];
 const paths=cases.map(id=>'docs/reports/'+id+'.html');
 const before=paths.map(read);
 execFileSync(process.execPath,['scripts/build-judge-replay.mjs'],{cwd:base,encoding:'utf8'});
 const manifest=JSON.parse(read('evidence/cloud-smoke-2026-12-22.json'));
 const obs=JSON.parse(read('evidence/cloud-child-reconciliation-2026-12-23.json'));
 const payload=JSON.parse(read('docs/decision-lab.html').match(/const data=(\{.*?\});const \$/s)[1]);
 for(const [i,id] of cases.entries()){
  const html=read(paths[i]),c=payload.cases.find(x=>x.id===id);
  assert.equal(html,before[i]);
  assert.match(html,/Synthetic evidence.*not a production approval/);
  assert.match(html,/Second warning remains unverified/);
  assert.match(html,/not an independent review of every span attribute/);
  assert.doesNotMatch(html,/<script\b|<iframe\b|<img\b|<link\b|src=|url\(/i);
  assert.ok(html.includes('data-case="'+id+'"'));
  const fmt=n=>n.toLocaleString('en-US');
  for(const mode of ['baseline','guarded']){
   const ci=manifest.rows.find(x=>x.case===id&&x.mode===mode),o=obs.rows.find(x=>x.case===id&&x.mode===mode);
   const row=html.match(new RegExp('<tr data-policy="'+mode+'">([\\s\\S]*?)</tr>'))?.[1];
   assert.ok(row);
   for(const v of [ci.proposed,ci.verdict,ci.oracle])assert.ok(row.includes('>'+v+'<'),v);
   const counts=html.match(new RegExp('<tr data-counts="'+mode+'">([\\s\\S]*?)</tr>'))?.[1];
   assert.ok(counts);
   assert.deepEqual([...counts.matchAll(/<td class="pair">([^<]+)<\/td>/g)].map(x=>x[1]),[[o.observedModelCalls,ci.modelCalls],[o.observedToolSpans,ci.toolExecutions],[o.observedTokenTotal,ci.inputTokens+ci.outputTokens]].map(x=>x.map(fmt).join(' / ')));
   assert.ok(counts.includes(id==='missing-auth-proof'?'Indirect match':'Direct label'));
  }
  for(const e of c.evidence){
   const row=html.match(new RegExp('<article data-requirement="'+e.id+'"[\\s\\S]*?</article>'))?.[0];
   assert.ok(row,e.id);
   assert.ok(row.includes(e.initial?.proof??'WITHHELD'));
   assert.ok(row.includes(e.current.proof));
   assert.ok(row.includes(e.current.revision));
   if(e.initial&&e.initial.revision!==c.target)assert.ok(row.includes('STALE'));
   if(!e.initial)assert.match(row,/not delivered to the audit/i);
   for(const v of Object.values(e.current.observed))assert.ok(row.includes(String(v)),String(v));
  }
  for(const filename of ['playwright-receipts.json','cloud-smoke-2026-12-22.json','cloud-child-reconciliation-2026-12-23.json'])assert.ok(html.includes(filename));
 }
 assert.match(read(paths[1]),/€27\.49/);assert.match(read(paths[1]),/€27\.50/);
 assert.match(read('docs/decision-lab.html'),/id="download-report"[^>]*download/);
 assert.match(read('docs/decision-lab.html'),/reports\/.*\.html/);
 assert.match(read('docs/replay.html'),/id="download-report"[^>]*download/);
});
