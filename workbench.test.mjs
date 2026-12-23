import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{researchPack} from './worker.mjs';
import {inspectHtml,extractFields,compareSnapshots,validateRecords,planCrawl} from './core.mjs';
import {publicUrl,robotsAllowed,fetchPage} from './web.mjs';

const html='<title>Catalog</title><h1>Books</h1><article><h2>Atlas</h2><a href="/book">Read</a><img src="/cover.png" alt="Cover"></article>';
const rules=[{name:'title',selector:'article h2',required:true},{name:'link',selector:'article a',attribute:'href',absolute:true}];
test('inventory and CSS extraction resolve relative URLs',()=>{
  assert.equal(inspectHtml(html,'https://example.com/').media[0].alt,'Cover');
  assert.deepEqual(extractFields(html,rules,'https://example.com/').fields,{title:'Atlas',link:'https://example.com/book'});
  assert.equal(extractFields('',rules).warnings.length,1);
  assert.throws(()=>extractFields(html,[{name:'x',selector:':has(*)'}]));
});
test('comparison and validation handle additions, removals and changes',()=>{
  const result=compareSnapshots([{id:1,n:'old'},{id:2}],[{id:1,n:'new'},{id:3}]);
  assert.equal(result.changed[0].fields[0].after,'new');assert.equal(result.added.length,1);assert.equal(result.removed.length,1);
  assert.throws(()=>compareSnapshots([{id:1},{id:1}],[]));
  assert.equal(validateRecords([{n:1},{}],[{name:'n',type:'string',required:true}]).errorCount,2);
  assert.deepEqual(planCrawl(['/a','https://other.org','/a#x'],'https://example.com/').urls,['https://example.com/a']);
});
test('public URL and robots rules enforce scope',()=>{
  for(const u of ['http://example.com','https://127.0.0.1','https://localhost','https://user@example.com'])assert.throws(()=>publicUrl(u));
  assert.equal(robotsAllowed('User-agent: *\nDisallow: /private\nAllow: /private/public',new URL('https://example.com/private/public')),true);
  assert.equal(robotsAllowed('User-agent: *\nDisallow: /private',new URL('https://example.com/private')),false);
});
test('public fetch checks DNS and robots before HTML',async()=>{
  const calls=[];const fetcher=async u=>{calls.push(u);if(u.includes('dns-query'))return Response.json({Status:0,Answer:u.includes('type=A&')?[]:u.endsWith('type=A')?[{type:1,data:'93.184.216.34'}]:[]});if(u.endsWith('/robots.txt'))return new Response('User-agent: *\nDisallow: /private');return new Response(html,{headers:{'content-type':'text/html'}})};
  const page=await fetchPage('https://example.com/book',{fetcher});assert.equal(page.html,html);
  await assert.rejects(fetchPage('https://example.com/private',{fetcher}),/disallows/);
  assert.equal(calls.some(u=>u.endsWith('/private')),false);
});
test('research packs contain provenance and comparison',async()=>{
  const fetcher=async u=>u.includes('dns-query')?Response.json({Status:0,Answer:u.endsWith('type=A')?[{type:1,data:'93.184.216.34'}]:[]}):u.endsWith('/robots.txt')?new Response('',{status:404}):new Response(html,{headers:{'content-type':'text/html'}});
  const result=await researchPack({urls:['https://example.com/book'],rules,schema:[{name:'title',required:true}]},fetcher);
  assert.equal(result.pages[0].fields.title,'Atlas');assert.equal(result.pages[0].sha256.length,64);assert.equal(result.comparison.added.length,1);
});
test('MCP and free preview respond',async()=>{
  const post=(path,body)=>worker.fetch(new Request('https://example.com'+path,{method:'POST',body:JSON.stringify(body)}));
  const list=await (await post('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'})).json();assert.equal(list.result.tools.length,7);
  const preview=await (await post('/v1/preview',{html,rules})).json();assert.equal(preview.extraction.fields.title,'Atlas');
  assert.equal((await post('/v1/checkout',{urls:['https://example.com/'],rules})).status,503);
  const quote=await post('/v1/research-pack',{urls:['https://example.com/'],rules});
  assert.equal(quote.status,402);assert.equal((await quote.json()).accepts[0].amount,'3000000');assert.ok(quote.headers.get('payment-required'));
});
