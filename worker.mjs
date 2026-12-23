import {Hono} from 'hono';
import {HTTPFacilitatorClient} from '@x402/core/server';
import {paymentMiddleware,x402ResourceServer} from '@x402/hono';
import {ExactEvmScheme} from '@x402/evm/exact/server';
import {inspectHtml,extractFields,validateRecords,compareSnapshots,planCrawl} from './core.mjs';
import {fetchPage,publicUrl} from './web.mjs';

const wallet='0x8CDcbCAC0453b1e94aFf0DDB552d409fea6b7F9F';
const server=new x402ResourceServer(new HTTPFacilitatorClient({url:'https://facilitator.payai.network'})).register('eip155:8453',new ExactEvmScheme());
const paid=new Hono();
paid.onError(()=>json({error:'Payment service temporarily unavailable'},503));
paid.use('/v1/research-pack',paymentMiddleware({'POST /v1/research-pack':{accepts:{scheme:'exact',network:'eip155:8453',price:'$3.00',payTo:wallet},description:'Web Data Workbench extraction and change report',mimeType:'application/json'}},server));
paid.post('/v1/research-pack',async c=>{try{return c.json(await researchPack(c.env.input))}catch(e){return c.json({error:e.message},400)}});
const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store'}});
async function inputBody(request){
  const r=request.clone().body?.getReader();if(!r)throw Error('Missing request body');let size=0;const chunks=[];
  while(true){const {done,value}=await r.read();if(done)break;size+=value.length;if(size>262144){await r.cancel();throw Error('Body exceeds 256 KiB')}chunks.push(value)}
  const out=new Uint8Array(size);let n=0;for(const x of chunks){out.set(x,n);n+=x.length}return JSON.parse(new TextDecoder().decode(out));
}
async function hash(s){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')}
function checkInput(input){
  if(!Array.isArray(input?.urls)||!input.urls.length||input.urls.length>6||!Array.isArray(input.rules)||input.rules.length>30)throw Error('Provide 1–6 URLs and up to 30 rules');
  const urls=[...new Set(input.urls.map(u=>publicUrl(u).href))];
  extractFields('',input.rules);validateRecords([],input.schema||[]);compareSnapshots(input.baseline||[],[],input.key||'url');
  if(input.key&&input.key!=='url'&&!input.rules.some(r=>r.name===input.key))throw Error('Comparison key must be a field name or url');
  return {...input,urls};
}
export async function researchPack(input,fetcher=fetch){
  const {urls,rules,schema=[],baseline=[],key='url'}=checkInput(input);const pages=[];
  for(const url of urls){try{const {html}=await fetchPage(url,{fetcher});const extracted=extractFields(html,rules,url);pages.push({url,sha256:await hash(html),...extracted,inventory:inspectHtml(html,url)})}catch(e){pages.push({url,error:e.message})}}
  const records=pages.filter(p=>!p.error).map(p=>({...p.fields,url:p.url}));
  return {version:1,capturedAt:new Date().toISOString(),pages,validation:validateRecords(records,schema),comparison:compareSnapshots(baseline,records,key),scope:'Static HTML only. Redirects are not followed. No JavaScript is executed.'};
}
const obj=(properties,required=[])=>({type:'object',properties,required});
const str={type:'string'},arr={type:'array',items:{type:'object'}},rules={type:'array',items:obj({name:str,selector:str,attribute:str,many:{type:'boolean'},required:{type:'boolean'},absolute:{type:'boolean'}},['name','selector'])};
const definitions=[
  ['inspect_html','Inventory headings, links, metadata and media in supplied HTML.',obj({html:str,baseUrl:str},['html'])],
  ['extract_fields','Extract named fields using CSS selectors.',obj({html:str,rules,baseUrl:str},['html','rules'])],
  ['compare_snapshots','Compare records by a unique key and identify changes.',obj({before:arr,after:arr,key:str},['before','after'])],
  ['validate_records','Check required fields and types in extracted records.',obj({records:arr,schema:arr},['records','schema'])],
  ['plan_crawl','Choose up to six unique links on the starting origin.',obj({links:{type:'array',items:str},start:str},['links','start'])],
  ['preview_url','Fetch one public HTTPS page, respecting robots.txt, and extract fields.',obj({url:str,rules},['url','rules'])],
  ['purchase_options','Describe paid web research exports and payment methods.',obj({})]
].map(([name,description,inputSchema])=>({name,description,inputSchema}));
function options(origin){return {priceUsd:3,network:'eip155:8453',asset:'USDC',payTo:wallet,endpoint:origin+'/v1/research-pack',stripeCheckout:origin+'/v1/checkout',manual:{bitcoin:'bc1q7x4n86m5u8lkekzlqjwqnx2fdjdzm0elgwuud5',interac:'jeremy@jeremycarter.ca',paypal:'jeremy@jeremycarter.ca'},manualTerms:'Arrange delivery manually. Transfers do not unlock reports automatically.'}}
function paymentQuote(url){
  const quote={x402Version:2,error:'Payment required',resource:{url:url.origin+url.pathname,description:'Web Data Workbench extraction and change report',mimeType:'application/json'},accepts:[{scheme:'exact',network:'eip155:8453',amount:'3000000',asset:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',payTo:wallet,maxTimeoutSeconds:300,extra:{name:'USD Coin',version:'2'}}]};
  return Response.json(quote,{status:402,headers:{'payment-required':btoa(JSON.stringify(quote)),'cache-control':'no-store'}});
}
async function callTool(name,a,origin){
  switch(name){
    case 'inspect_html':return inspectHtml(a.html,a.baseUrl);
    case 'extract_fields':return extractFields(a.html,a.rules,a.baseUrl);
    case 'compare_snapshots':return compareSnapshots(a.before,a.after,a.key);
    case 'validate_records':return validateRecords(a.records,a.schema);
    case 'plan_crawl':return planCrawl(a.links,a.start);
    case 'preview_url':{const p=await fetchPage(a.url,{maxBytes:65536});return {url:p.url,...extractFields(p.html,a.rules,p.url),inventory:inspectHtml(p.html,p.url)}}
    case 'purchase_options':return options(origin);
    default:throw Error('Unknown tool');
  }
}
async function mcp(msg,origin){
  if(!msg||msg.jsonrpc!=='2.0'||typeof msg.method!=='string')return json({jsonrpc:'2.0',id:msg?.id??null,error:{code:-32600,message:'Invalid request'}});
  if(msg.id===undefined)return new Response(null,{status:202});
  const reply=result=>json({jsonrpc:'2.0',id:msg.id,result});
  if(msg.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'web-data-workbench',version:'1.0.0'}});
  if(msg.method==='ping')return reply({});
  if(msg.method==='tools/list')return reply({tools:definitions});
  if(msg.method==='tools/call')try{const result=await callTool(msg.params?.name,msg.params?.arguments||{},origin);return reply({content:[{type:'text',text:JSON.stringify(result)}]})}catch(e){return reply({isError:true,content:[{type:'text',text:e.message}]})}
  return json({jsonrpc:'2.0',id:msg.id,error:{code:-32601,message:'Method not found'}});
}
async function stripe(path,key,init={}){return fetch('https://api.stripe.com/v1/'+path,{...init,headers:{authorization:'Bearer '+key,...init.headers}})}
async function stripeFlow(path,input,request,env,origin){
  if(!env.WORKBENCH_STRIPE_SECRET_KEY)return json({error:'Stripe checkout is not configured'},503);
  const normalized=checkInput(input),fingerprint=await hash(JSON.stringify(normalized));
  if(path==='/v1/checkout'){
    const body=new URLSearchParams({mode:'payment',success_url:origin+'/payments?session_id={CHECKOUT_SESSION_ID}',cancel_url:origin+'/payments','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':'300','line_items[0][price_data][product_data][name]':'Web Data Workbench research pack','line_items[0][quantity]':'1','metadata[product]':'web-data-workbench','metadata[request_hash]':fingerprint});
    const r=await stripe('checkout/sessions',env.WORKBENCH_STRIPE_SECRET_KEY,{method:'POST',body});const s=await r.json();return r.ok&&s.url?json({checkoutUrl:s.url,sessionId:s.id}):json({error:'Checkout failed'},502);
  }
  const id=request.headers.get('stripe-checkout-session');if(!/^cs_[A-Za-z0-9_]+$/.test(id||''))return json({error:'Stripe session required'},400);
  const r=await stripe('checkout/sessions/'+encodeURIComponent(id),env.WORKBENCH_STRIPE_SECRET_KEY),s=await r.json();
  if(!r.ok||s.payment_status!=='paid'||s.amount_total!==300||s.currency!=='usd'||s.metadata?.product!=='web-data-workbench'||s.metadata?.request_hash!==fingerprint)return json({error:'Payment does not match request'},402);
  return json(await researchPack(normalized));
}
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Web Data Workbench</title><style>body{font:16px system-ui;background:#101722;color:#e8eef8;margin:0}main{max-width:900px;margin:auto;padding:32px}h1{font-size:clamp(32px,6vw,58px);letter-spacing:-.05em}p{color:#b3c3d8;line-height:1.55}section{background:#1c2839;border:1px solid #36485e;border-radius:16px;padding:20px;margin:20px 0}textarea,pre{width:100%;box-sizing:border-box;background:#0d1420;color:#e8eef8;border:1px solid #40516b;border-radius:8px;padding:12px;overflow:auto}button{background:#a8f0cc;color:#10231c;border:0;border-radius:8px;padding:12px 18px;font:inherit;font-weight:700;cursor:pointer}a{color:#a8f0cc}small{color:#a8f0cc}</style><main><small>WEB DATA WORKBENCH</small><h1>Extract, compare and validate web data</h1><p>Inspect HTML, test CSS selectors and compare structured snapshots. The free preview accepts one HTML document. Public URL research packs support up to six pages.</p><section><h2>Try an extraction</h2><label>HTML<textarea id="html" rows="6"><article><h2>Sample item</h2><a href="/items/1">Details</a></article></textarea></label><label>Field rules<textarea id="rules" rows="5">[{"name":"title","selector":"h2","required":true},{"name":"link","selector":"a","attribute":"href","absolute":true}]</textarea></label><p><button id="run">Run free preview</button></p><pre id="result">Ready.</pre></section><section><h2>Connect an MCP client</h2><p>Use the <code>/mcp</code> endpoint for seven tools. The <code>purchase_options</code> tool describes the paid research pack.</p><p><a href="/payments">Payment options and API details</a></p></section></main><script>document.querySelector('#run').onclick=async()=>{const out=document.querySelector('#result');try{const r=await fetch('/v1/preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({html:document.querySelector('#html').value,rules:JSON.parse(document.querySelector('#rules').value)})});out.textContent=JSON.stringify(await r.json(),null,2)}catch(e){out.textContent=e.message}};</script></html>`;
export default {async fetch(request,env={}){
  const url=new URL(request.url),path=url.pathname;
  if(path==='/'&&request.method==='GET')return new Response(page,{headers:{'content-type':'text/html; charset=utf-8','x-content-type-options':'nosniff'}});
  if(path==='/payments'&&request.method==='GET')return json(options(url.origin));
  if(request.method!=='POST'||!['/mcp','/v1/preview','/v1/research-pack','/v1/checkout','/v1/stripe-research-pack'].includes(path))return json({error:'Not found'},404);
  let input;try{input=await inputBody(request)}catch(e){return json({error:e.message},400)}
  try{
    if(path==='/mcp')return await mcp(input,url.origin);
    if(path==='/v1/preview'){if(typeof input.html!=='string'||new TextEncoder().encode(input.html).length>65536)throw Error('Free preview accepts up to 64 KiB HTML');return json({extraction:extractFields(input.html,input.rules,input.baseUrl),inventory:inspectHtml(input.html,input.baseUrl)})}
    if(path==='/v1/checkout'||path==='/v1/stripe-research-pack')return await stripeFlow(path,input,request,env,url.origin);
    checkInput(input);if(!request.headers.has('payment-signature'))return paymentQuote(url);
    const response=await paid.fetch(request,{input});
    if(response.status===402&&response.headers.has('payment-required')){const h=new Headers(response.headers);h.set('content-type','application/json');return new Response(atob(h.get('payment-required')),{status:402,headers:h})}return response;
  }catch(e){return json({error:e.message},400)}
}};
