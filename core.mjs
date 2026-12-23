import {parseDocument} from 'htmlparser2';
import {selectAll} from 'css-select';
import {textContent} from 'domutils';

const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const limit=(n,max)=>Number.isInteger(n)&&n>0?Math.min(n,max):max;
export function parse(html){
  if(typeof html!=='string'||new TextEncoder().encode(html).length>131072)throw Error('HTML must be a string of at most 128 KiB');
  return parseDocument(html,{decodeEntities:true});
}
function select(root,selector,n=100){
  if(typeof selector!=='string'||!selector.trim()||selector.length>200||/:has\(|:contains\(/i.test(selector))throw Error('Invalid or expensive selector');
  try{return selectAll(selector,root).slice(0,n)}catch{throw Error('Invalid CSS selector')}
}
function resolve(value,base){try{const u=new URL(value,base);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&u.href.length<=2048?u.href:null}catch{return null}}
export function inspectHtml(html,baseUrl='https://example.com/'){
  const root=parse(html), one=s=>clean(textContent(select(root,s,1)[0]||{}));
  const attrs=(selector,fn)=>select(root,selector,100).map(e=>fn(e.attribs||{},e)).filter(Boolean);
  const links=attrs('a[href]',(a,e)=>{const url=resolve(a.href,baseUrl);return url&&{url,text:clean(textContent(e)).slice(0,300)}});
  const media=attrs('img[src],video[src],audio[src],source[src],track[src]',(a,e)=>{const url=resolve(a.src,baseUrl);return url&&{url,type:e.name,alt:a.alt||'',language:a.srclang||''}});
  const headings=attrs('h1,h2,h3,h4,h5,h6',(a,e)=>({level:Number(e.name[1]),text:clean(textContent(e)).slice(0,500)}));
  const metadata=attrs('meta[name],meta[property]',a=>({name:a.name||a.property,content:(a.content||'').slice(0,1000)}));
  return {title:one('title'),headings,metadata,links,media};
}
export function extractFields(html,rules,baseUrl='https://example.com/'){
  if(!Array.isArray(rules)||rules.length>30)throw Error('Expected up to 30 field rules');
  const root=parse(html), fields={},warnings=[];
  for(const rule of rules){
    if(!rule||typeof rule.name!=='string'||!/^[A-Za-z][\w-]{0,63}$/.test(rule.name)||Object.hasOwn(fields,rule.name))throw Error('Invalid or duplicate field name');
    const nodes=select(root,rule.selector,limit(rule.limit,100));
    const values=nodes.map(e=>{let v=rule.attribute?e.attribs?.[String(rule.attribute).toLowerCase()]:textContent(e);v=clean(v).slice(0,4000);return rule.absolute&&v?resolve(v,baseUrl):v}).filter(v=>v!==null&&v!=='');
    fields[rule.name]=rule.many?values:(values[0]??null);
    if(rule.required&&!values.length)warnings.push(`Missing required field ${rule.name}`);
  }
  return {fields,warnings};
}
export function validateRecords(records,schema){
  if(!Array.isArray(records)||records.length>500||!Array.isArray(schema)||schema.length>30)throw Error('Invalid records or schema');
  const errors=[];
  records.forEach((record,index)=>{for(const field of schema){const v=record?.[field.name];if(v==null||v===''){if(field.required)errors.push({index,field:field.name,issue:'required'});continue}if(field.type&&!(field.type==='array'?Array.isArray(v):typeof v===field.type))errors.push({index,field:field.name,issue:'type',expected:field.type});}});
  return {valid:!errors.length,errors:errors.slice(0,1000),errorCount:errors.length};
}
export function compareSnapshots(before,after,key='id'){
  if(!Array.isArray(before)||!Array.isArray(after)||before.length>500||after.length>500)throw Error('Expected up to 500 records per snapshot');
  const index=rows=>{const map=new Map();for(const row of rows){const id=row?.[key];if(!['string','number'].includes(typeof id)||map.has(String(id)))throw Error('Missing or duplicate record key');map.set(String(id),row)}return map};
  const a=index(before),b=index(after),added=[],removed=[],changed=[];
  const canonical=x=>JSON.stringify(Object.fromEntries(Object.entries(x).sort(([p],[q])=>p.localeCompare(q))));
  for(const [id,row] of b){if(!a.has(id))added.push(row);else if(canonical(a.get(id))!==canonical(row)){const old=a.get(id),keys=new Set([...Object.keys(old),...Object.keys(row)]);changed.push({id,fields:[...keys].filter(k=>JSON.stringify(old[k])!==JSON.stringify(row[k])).map(k=>({field:k,before:old[k]??null,after:row[k]??null}))})}}
  for(const [id,row] of a)if(!b.has(id))removed.push(row);
  return {added,removed,changed,unchanged:b.size-added.length-changed.length};
}
export function planCrawl(links,start,max=6){
  const origin=new URL(start).origin,seen=new Set(),urls=[];
  for(const item of links){const href=resolve(typeof item==='string'?item:item?.url,start);if(!href||new URL(href).origin!==origin)continue;const u=new URL(href);u.hash='';if(!seen.has(u.href)){seen.add(u.href);urls.push(u.href)}if(urls.length>=limit(max,6))break}
  return {origin,urls};
}
