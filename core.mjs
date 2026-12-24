const SCALE=1000000000n;
export function amount(s){
 if(typeof s!=='string'||! /^-?\d{1,18}(?:\.\d{1,9})?$/.test(s.trim()))throw Error('Expected decimal string with up to nine fractional digits');
 s=s.trim();const neg=s.startsWith('-');if(neg)s=s.slice(1);const [a,b='']=s.split('.');const n=BigInt(a)*SCALE+BigInt(b.padEnd(9,'0'));return neg?-n:n;
}
export function decimal(n){const neg=n<0n;if(neg)n=-n;const f=String(n%SCALE).padStart(9,'0').replace(/0+$/,'');return (neg?'-':'')+String(n/SCALE)+(f?'.'+f:'')}
export function parseCsv(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>196608)throw Error('CSV must be at most 192 KiB');
 text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],field='',quoted=false,closed=false;
 const push=()=>{row.push(field);field='';closed=false;if(row.length>200)throw Error('Too many columns')};
 const finish=()=>{push();if(row.some(x=>x!==''))rows.push(row);row=[];if(rows.length>10001)throw Error('Too many rows')};
 for(let i=0;i<text.length;i++){const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
  if(c==='"'){if(field||closed)throw Error('Invalid CSV quote');quoted=true}
  else if(c===',')push();
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;finish()}
  else {if(closed)throw Error('Unexpected text after CSV quote');field+=c}
 }
 if(quoted)throw Error('Unclosed CSV quote');if(field||row.length||closed)finish();
 if(!rows.length)throw Error('CSV header required');const headers=rows.shift();
 if(headers.some(h=>!h)||new Set(headers).size!==headers.length)throw Error('Empty or duplicate CSV header');
 return {headers,rows:rows.map((r,i)=>{if(r.length!==headers.length)throw Error('Column count mismatch on row '+(i+2));return Object.fromEntries(headers.map((h,j)=>[h,r[j]]))})};
}
export function inspectFocus(csv){
 const {headers,rows}=parseCsv(csv),required=['BillingCurrency','BilledCost'],missing=required.filter(h=>!headers.includes(h)),issues=[];
 if(missing.length)return {valid:false,missing,issues,rows:rows.length};
 rows.forEach((r,i)=>{if(!/^[A-Z]{3}$/.test(r.BillingCurrency))issues.push({row:i+2,field:'BillingCurrency',issue:'invalid_currency'});try{amount(r.BilledCost)}catch{issues.push({row:i+2,field:'BilledCost',issue:'invalid_decimal'})}});
 return {valid:!issues.length,missing,issues:issues.slice(0,200),issueCount:issues.length,rows:rows.length,headers};
}
function load(csv){const check=inspectFocus(csv);if(!check.valid)throw Error('Invalid billing data: '+JSON.stringify(check));return parseCsv(csv).rows}
function ruleset(rules){
 if(!Array.isArray(rules)||rules.length>100)throw Error('Provide up to 100 allocation rules');
 for(const r of rules){if(!r||!r.match||!Object.keys(r.match).length||Object.entries(r.match).some(([k,v])=>!k||typeof v!=='string')||!Array.isArray(r.split)||!r.split.length||r.split.length>50||r.split.some(s=>!s||typeof s.team!=='string'||!s.team||!Number.isInteger(s.weight)||s.weight<=0||s.weight>1000000)||new Set(r.split.map(s=>s.team)).size!==r.split.length)throw Error('Invalid allocation rule')}
 return rules;
}
export function splitAmount(n,split){
 const sign=n<0n?-1n:1n,abs=n*sign,total=split.reduce((a,s)=>a+BigInt(s.weight),0n);
 const parts=split.map(s=>({team:s.team,value:abs*BigInt(s.weight)/total,remainder:abs*BigInt(s.weight)%total}));
 let left=abs-parts.reduce((a,p)=>a+p.value,0n);
 for(const p of [...parts].sort((a,b)=>a.remainder===b.remainder?a.team.localeCompare(b.team):a.remainder>b.remainder?-1:1)){if(!left)break;p.value++;left--}
 return parts.map(p=>({team:p.team,value:p.value*sign}));
}
export function allocate(csv,rules=[]){
 ruleset(rules);const rows=load(csv),totals=new Map(),invoices=new Map(),sources=new Map();let unallocated=0;
 for(const r of rows){const n=amount(r.BilledCost),currency=r.BillingCurrency;
  const rule=rules.find(x=>Object.entries(x.match).every(([k,v])=>Object.hasOwn(r,k)&&r[k]===v));
  const split=rule?splitAmount(n,rule.split):[{team:'unallocated',value:n}];if(!rule)unallocated++;
  for(const p of split){const key=JSON.stringify([currency,p.team]);totals.set(key,(totals.get(key)||0n)+p.value)}
  const ik=JSON.stringify([currency,r.InvoiceId||'']);invoices.set(ik,(invoices.get(ik)||0n)+n);
  const sk=JSON.stringify([currency,r.BillingAccountId||'',r.ServiceName||'']);sources.set(sk,(sources.get(sk)||0n)+n);
 }
 const output=m=>[...m].map(([key,n])=>({dimensions:JSON.parse(key),cost:decimal(n)}));
 return {rows:rows.length,unallocatedRows:unallocated,teams:output(totals),invoices:output(invoices),sources:output(sources)};
}
export function reconcile(csv,expected){
 if(!Array.isArray(expected)||expected.length>1000)throw Error('Invalid invoice totals');
 const actual=allocate(csv).invoices,seen=new Set(),results=[];
 for(const e of expected){if(!e||typeof e.currency!=='string'||typeof e.invoiceId!=='string')throw Error('Invalid invoice');const key=JSON.stringify([e.currency,e.invoiceId]);if(seen.has(key))throw Error('Duplicate invoice');seen.add(key);
  const row=actual.find(x=>JSON.stringify(x.dimensions)===key),n=row?amount(row.cost):0n,want=amount(e.cost);
  results.push({currency:e.currency,invoiceId:e.invoiceId,actual:decimal(n),expected:decimal(want),difference:decimal(n-want),found:!!row,matched:!!row&&n===want});
 }
 return {results,unexpected:actual.filter(x=>!seen.has(JSON.stringify(x.dimensions))),matched:results.every(x=>x.matched)&&actual.every(x=>seen.has(JSON.stringify(x.dimensions)))};
}
export function compare(csv,before,after){
 const a=allocate(csv,before),b=allocate(csv,after),map=x=>new Map(x.teams.map(t=>[JSON.stringify(t.dimensions),amount(t.cost)])),am=map(a),bm=map(b);
 return {before:a.teams,after:b.teams,changes:[...new Set([...am.keys(),...bm.keys()])].map(k=>({dimensions:JSON.parse(k),delta:decimal((bm.get(k)||0n)-(am.get(k)||0n))})).filter(x=>x.delta!=='0')};
}
export function budgets(allocation,limits){
 if(!Array.isArray(limits)||limits.length>500)throw Error('Invalid budget limits');
 return limits.map(l=>{const row=allocation.teams.find(t=>t.dimensions[0]===l.currency&&t.dimensions[1]===l.team),spent=row?amount(row.cost):0n,limit=amount(l.cost);return {currency:l.currency,team:l.team,spent:decimal(spent),limit:decimal(limit),remaining:decimal(limit-spent),over:spent>limit}});
}
export function exportCsv(allocation){
 const cell=v=>{let s=String(v);if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 return [['Currency','Team','Cost'],...allocation.teams.map(t=>[...t.dimensions,t.cost])].map(r=>r.map(cell).join(',')).join('\n');
}
export function report(input){const a=allocate(input.csv,input.rules||[]);return {version:1,allocation:a,reconciliation:input.invoices?reconcile(input.csv,input.invoices):null,budgets:input.budgets?budgets(a,input.budgets):[],csv:exportCsv(a),limitations:['Checks a subset of FOCUS fields.','Currencies are kept separate. Rules use first-match order.','Splits conserve cost at nine decimal places.']}}
