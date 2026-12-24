import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const script=new URL('../scripts/release-lab/cloud-smoke.mjs',import.meta.url);
const input=new URL('../evidence/playwright-receipts.json',import.meta.url);
const env={...process.env,SENTRY_DSN:'',TG_ALLOW_CLOUD_SMOKE:'',TG_CLOUD_RUN_ID:'cloud-test'};
const run=(args,extra={})=>spawnSync(process.execPath,[script.pathname,input.pathname,...args],{env:{...env,...extra},encoding:'utf8',timeout:5000});
test('cloud smoke refuses execution without the explicit cloud permission',()=>{
 const r=run(['--send-cloud']); assert.notEqual(r.status,0); assert.match(r.stderr,/no network used/);
});
test('cloud smoke refuses execution without a configured ingestion key',()=>{
 const r=run(['--send-cloud'],{TG_ALLOW_CLOUD_SMOKE:'1'});assert.notEqual(r.status,0);assert.match(r.stderr,/Configure SENTRY_DSN privately/);
});
test('cloud smoke refuses non-Sentry destinations before making requests',()=>{
 const r=run(['--send-cloud'],{TG_ALLOW_CLOUD_SMOKE:'1',SENTRY_DSN:'https://public@example.invalid/1'});assert.notEqual(r.status,0);assert.match(r.stderr,/Only Sentry Cloud HTTPS ingest allowed/);
});
