import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const run=promisify(execFile);

test('HTTP outage invalidates CLI and report even with a successful local SDK flush',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'traceguard-outage-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const json=join(dir,'outage.json'),html=join(dir,'outage.html');
  let failures=0;
  const server=createServer((req,res)=>{
    req.resume();
    if(req.url.includes('envelope'))return res.end('{}');
    failures++;
    res.writeHead(503);
    res.end('{}');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close()});
  const port=server.address().port;
  const env={
    SEND_SENTRY:'1',SENTRY_DSN:'http://public@127.0.0.1:'+port+'/1',
    MODEL_NAME:'LOCAL-STUB-503',MODEL_PROVIDER:'stub',
    MODEL_BASE_URL:'http://127.0.0.1:'+port+'/v1'
  };
  await assert.rejects(run(process.execPath,['src/matrix.mjs','--live','--suite','smoke','--out',json],
    {env,timeout:30000}),{code:3});
  const report=JSON.parse(await readFile(json,'utf8'));
  assert.equal(failures,12);
  assert.equal(report.flushCompleted,true);
  assert.equal(report.complete,true);
  assert.equal(report.valid,false);
  assert.equal(report.invalidPairs,6);
  assert.equal(report.summary.guarded.correct,0);
  assert.equal(report.summary.baseline.correct,0);
  // A stale summary must never override the underlying outcomes.
  report.summary.baseline.correct=6;
  report.valid=true;
  await writeFile(json,JSON.stringify(report));
  await run(process.execPath,['src/report.mjs',json,html]);
  const rendered=await readFile(html,'utf8');
  assert.match(rendered,/INVALID experiment/);
  assert.match(rendered,/Model errors<\/th><td>6<\/td><td>6/);
  assert.equal(rendered.match(/<strong>0\/6<\/strong>/g)?.length,2);
});
