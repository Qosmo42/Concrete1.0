import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const base = new URL('../', import.meta.url);

test('standalone explorer includes a separate, reproducible timeout-stage evidence lab', () => {
  execFileSync(process.execPath, ['scripts/build-explorer.mjs'], {cwd:base});
  const html = readFileSync(new URL('docs/index.html',base),'utf8');
  const payload = JSON.parse(html.match(/const evidence=(.*);\nconst \$/)[1]);
  assert.equal(payload.rows.length,228);
  assert.ok(payload.timeoutLab, 'timeout-stage evidence missing from the explorer');
  const results=Object.fromEntries(payload.timeoutLab.results.map(r=>[r.id,r]));
  assert.equal(payload.timeoutLab.results.length,6);
  assert.equal(payload.timeoutLab.kind,'local scripted fault injection — not Sentry traces');
  const expect=(id,verdict,attempts)=>{
    const r=results[id];
    assert.equal(r.proposed,'GO');
    assert.equal(r.verdict,verdict);
    assert.equal(r.oracle,verdict);
    assert.deepEqual(r.attempts.map(a=>[a.fresh,a.attempt,a.result]),attempts);
  };
  expect('initial-recover','GO',[[false,1,'TIMEOUT'],[false,2,'PASS']]);
  expect('initial-persistent','BLOCKED',[[false,1,'TIMEOUT'],[false,2,'TIMEOUT']]);
  expect('refresh-recover-fail','NO_GO',[[false,1,'STALE PASS'],[true,1,'TIMEOUT'],[true,2,'FAIL']]);
  expect('refresh-persistent','BLOCKED',[[false,1,'STALE PASS'],[true,1,'TIMEOUT'],[true,2,'TIMEOUT']]);
  expect('fresh-invalidation','BLOCKED',[[false,1,'PASS'],[true,1,'TIMEOUT'],[true,2,'TIMEOUT']]);
  expect('nonretryable','BLOCKED',[[false,1,'INVALID_EVIDENCE']]);
  assert.equal(results['fresh-invalidation'].missing.includes('R1'),true);
  assert.equal(results['nonretryable'].retries,0);
  assert.equal(payload.timeoutLab.exact,6);
});
