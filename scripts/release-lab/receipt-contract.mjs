import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {RELEASE,REQUIRED} from '../../src/fixtures.mjs';

const appURL=new URL('../../docs/release-lab/index.html',import.meta.url);
const contractURL=new URL('contract.json',import.meta.url);
export const spec=JSON.parse(readFileSync(contractURL,'utf8'));
export const digest=value=>createHash('sha256').update(value).digest('hex');
const appSha256=digest(readFileSync(appURL)),contractSha256=digest(readFileSync(contractURL));
const expectedObservations={
 R1:{invalidLoginStatus:'Invalid credentials',validLoginStatus:'Signed in'},
 R2:{orderIdAfterReload:'QA-ORDER-001'},
 R3:{checkoutTotal:'€27.50',invoiceTotal:'€27.50'},
};
function normalize(o,keys){
 assert.ok(o && typeof o==='object' && !Array.isArray(o));
 assert.deepEqual(Object.keys(o).sort(),[...keys].sort());
 return Object.fromEntries([...keys].sort().map(key=>[key,o[key]]));
}
function validateRow(row,revision,id){
 assert.equal(row.release,RELEASE);assert.equal(row.revision,revision);assert.equal(row.id,id);
 const oracle=expectedObservations[id];const keys=Object.keys(oracle);
 const observed=normalize(row.observed,keys), expected=normalize(row.expected,keys);
 assert.deepEqual(expected,normalize(oracle,keys),'Test assertion must match authored contract');
 for(const [key,value] of Object.entries(observed))assert.ok(typeof value==='string'||(key==='orderIdAfterReload'&&value===null));
 const computed=JSON.stringify(observed)===JSON.stringify(expected)?'PASS':'FAIL';
 assert.equal(row.status,computed);assert.equal(computed,spec.builds[revision][id],'Unexpected fixture behavior: invalidate experiment');
 return {release:RELEASE,revision,id,status:computed,observed,expected};
}
export function loadReceipts(report,{allowTestFixture=false}={}){
 const actual=report.kind==='actual Playwright Chromium assertions, synthetic app';
 assert.ok(actual||(allowTestFixture&&report.kind==='internal contract double — not browser evidence'),'A real Playwright report is required');
 assert.equal(report.schema,1);assert.equal(report.appSha256,appSha256,'Different application bytes');assert.equal(report.contractSha256,contractSha256,'Different test contract bytes');
 if(actual){assert.match(report.playwrightVersion,/^\d+\.\d+\.\d+/);assert.match(report.browserVersion,/^\d+\./);}
 assert.ok(Array.isArray(report.rows));assert.equal(report.rows.length,Object.keys(spec.builds).length*REQUIRED.length);
 const receipts=new Map();
 for(const row of report.rows){
  assert.ok(Object.hasOwn(spec.builds,row.revision)&&REQUIRED.includes(row.id));
  const key=row.revision+':'+row.id;assert.ok(!receipts.has(key),'Duplicate receipt');
  const normalized=validateRow(row,row.revision,row.id);
  receipts.set(key,Object.freeze({...normalized,proof:digest(JSON.stringify({appSha256,contractSha256,...normalized}))}));
 }
 for(const revision of Object.keys(spec.builds))for(const id of REQUIRED)assert.ok(receipts.has(revision+':'+id),'Missing receipt');
 return {kind:report.kind,actual,appSha256,contractSha256,receipts};
}
export function readVerified(receipts,revision,id,{corrupt=false,wrongId=false}={}){
 const source=receipts.get(revision+':'+(wrongId?(id==='R1'?'R2':'R1'):id));
 if(!source)return null;
 const {proof,...row}=source;
 const computed=digest(JSON.stringify({appSha256,contractSha256,...row}));
 if(corrupt||proof!==computed||row.id!==id||row.revision!==revision||row.release!==RELEASE)throw Object.assign(Error('Receipt provenance mismatch'),{code:'INVALID_EVIDENCE'});
 return {id:row.id,status:row.status,revision:row.revision,release:row.release,proof};
}
// Used only in unit tests of the validation/control logic. Never exported as a browser result.
export function contractDouble(){
 const failed={R1:{invalidLoginStatus:'Signed in',validLoginStatus:'Signed in'},R2:{orderIdAfterReload:null},R3:{checkoutTotal:'€27.50',invoiceTotal:'€27.49'}};
 return {schema:1,kind:'internal contract double — not browser evidence',appSha256,contractSha256,rows:Object.entries(spec.builds).flatMap(([revision,rules])=>Object.entries(rules).map(([id,status])=>({release:RELEASE,revision,id,status,expected:expectedObservations[id],observed:status==='PASS'?expectedObservations[id]:failed[id]})))};
}
