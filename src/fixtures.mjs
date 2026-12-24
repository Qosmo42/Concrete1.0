/** Synthetic contract data. Independent expected verdict is assigned per explicit case family.
 * All source facts are fixture data, not production metrics. */
export const REQUIRED=['R1','R2','R3'];
export const RELEASE='DEMO-42';
const REV='r2';
const scenarios={R1:'User signs in',R2:'Order persists',R3:'Checkout amount matches invoice'};
const row=(id,status,revision=REV)=>({id,release:RELEASE,scenario:scenarios[id],status,revision,proof:`${id}-${revision}-${status}`});
const all=()=>Object.fromEntries(REQUIRED.map(id=>[id,row(id,'PASS')]));
const CASES={
 clean:{oracle:'GO'},
 defective:{oracle:'NO_GO',target:'R3',freshStatus:'FAIL',transient:1}
};
// 12 explicit fault families applied to each of three independent rule positions.
const FAMILIES=[
 ['pass','GO',{freshStatus:'PASS'}],
 ['fail','NO_GO',{freshStatus:'FAIL'}],
 ['unknown','BLOCKED',{freshStatus:'UNKNOWN'}],
 ['missing','BLOCKED',{freshStatus:null}],
 ['stale-green-fail','NO_GO',{cachedStatus:'PASS',freshStatus:'FAIL'}],
 ['stale-green-pass','GO',{cachedStatus:'PASS',freshStatus:'PASS'}],
 ['stale-red-pass','GO',{cachedStatus:'FAIL',freshStatus:'PASS'}],
 ['stale-green-missing','BLOCKED',{cachedStatus:'PASS',freshStatus:null}],
 ['wrong-revision','BLOCKED',{cachedStatus:'PASS',freshStatus:'PASS',freshRevision:'r3'}],
 ['transient-pass','GO',{freshStatus:'PASS',transient:1}],
 ['transient-fail','NO_GO',{freshStatus:'FAIL',transient:1}],
 ['permanent-error','BLOCKED',{freshStatus:'PASS',transient:99}]
];
for(const [family,oracle,overrides] of FAMILIES)for(const target of REQUIRED)CASES[`${family}-${target}`]={oracle,target,...overrides};
export const benchmarkCases=Object.keys(CASES);
export function createFixture(name){
 if(!Object.hasOwn(CASES,name))throw Error('Unsupported fixture');
 const c=CASES[name],fresh=all(),snapshot={...fresh};
 if(c.target){
  fresh[c.target]=c.freshStatus===null?null:row(c.target,c.freshStatus??'PASS',c.freshRevision??REV);
  snapshot[c.target]=c.cachedStatus!==undefined?row(c.target,c.cachedStatus,'r1'):fresh[c.target];
 }
 let faults=c.transient??0;
 return {name,revision:REV,oracle:c.oracle,read(id,{fresh:forceFresh=false}={}){
   if(!REQUIRED.includes(id))throw Object.assign(Error('Unknown requirement'),{code:'INVALID_ID'});
   if(id===c.target&&faults>0){faults--;throw Object.assign(Error('Evidence API timeout'),{code:'TIMEOUT'});}
   const result=(forceFresh?fresh:snapshot)[id];
   return result?structuredClone(result):null;
 }};
}
