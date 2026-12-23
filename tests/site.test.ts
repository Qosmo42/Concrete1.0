import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startAnalytics } from '../src/analytics.ts'
import { htmlPage, publishSettings, robots, sitemap } from '../src/siteHtml.ts'
import { home, pageAtPath, pageForHash, pages, publicOrigin, routeUrl, shareUrl } from '../src/sitePages.ts'

const template=readFileSync(new URL('../index.html',import.meta.url),'utf8')
const production=publishSettings({})

test('each section has a stable page, description, canonical link and preview without JavaScript',()=>{
  const xml=sitemap(production.origin)
  assert.equal(new Set(pages.map(p=>p.title)).size,pages.length)
  assert.equal(new Set(pages.map(p=>p.description)).size,pages.length)
  assert.equal(xml.match(/<loc>/g)?.length,pages.length)
  assert.ok(robots(production).includes(publicOrigin+'/sitemap.xml'))
  const png=readFileSync(new URL('../public/shrincs-preview.png',import.meta.url))
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1200,630])
  for(const page of pages) {
    const url=publicOrigin+page.path
    const html=htmlPage(template,page,production)
    assert.ok(xml.includes('<loc>'+url+'</loc>'))
    assert.equal(pageAtPath(page.path),page)
    assert.equal(pageForHash(routeUrl(new URL(url)).hash),page)
    assert.equal(shareUrl(new URL(home.path+page.hash,publicOrigin)).href,url)
    assert.ok(html.includes('<title>'+page.title+'</title>'))
    assert.ok(html.includes('rel="canonical" href="'+url+'"'))
    assert.ok(html.includes('property="og:url" content="'+url+'"'))
    assert.ok(html.includes('property="og:image" content="'+publicOrigin+'/shrincs-preview.png"'))
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'))
    assert.ok(html.includes('<h1>'+page.name+'</h1>'))
    assert.doesNotMatch(html,/noindex/)
  }
})

test('shared examples keep their place, including older hash links',()=>{
  for(const [path,expected] of [
    ['/#overview','/'],
    ['/adrs/#signing','/signing/'],
    ['/learn/#learn/hashes','/learn/#learn/hashes'],
    ['/?tree=unbalanced#fxmss/0','/fxmss/?tree=unbalanced#fxmss/0'],
    ['/#verification/5/message','/verification/#verification/5/message'],
    ['/#merkle-simple/3/ABCDEFGH','/merkle/#merkle-simple/3/ABCDEFGH'],
    ['/wots-tw?leaf=3','/wots-tw/?leaf=3']
  ]){
    const original=routeUrl(new URL(path,publicOrigin))
    const shared=shareUrl(original)
    assert.equal(shared.href,publicOrigin+expected)
    assert.equal(routeUrl(shared).hash,original.hash)
  }
})

test('previews stay out of search and a fork can choose its own HTTPS origin',()=>{
  const preview=publishSettings({VERCEL_ENV:'preview'})
  assert.match(htmlPage(template,home,preview),/noindex, nofollow/)
  assert.doesNotMatch(robots(preview),/Sitemap/)
  assert.deepEqual(publishSettings({VITE_SITE_URL:'example.org/',VERCEL_ENV:'production'}),
    {origin:'https://example.org',preview:false})
  assert.throws(()=>publishSettings({VITE_SITE_URL:'https://example.org/wrong/'}))
})

test('Umami skips local and private visits and reports only section changes',async t=>{
  type Payload=Record<string,unknown>
  const sent:Payload[]=[]
  const scripts:HTMLScriptElement[]=[]
  const location=new URL('https://example.org/?custom=private#learn/hashes')
  const defaults={website:'test',hostname:location.hostname,language:'en',screen:'800x600'}
  const umami={track:(format:(p:Payload)=>Payload)=>sent.push(format({
    ...defaults,url:location.href,referrer:location.href,title:'private',extra:'private'
  }))}
  const document={
    createElement:()=>({dataset:{}}),
    head:{append:(script:HTMLScriptElement)=>scripts.push(script)}
  }
  const navigator={doNotTrack:'0',globalPrivacyControl:false}
  for(const [key,value] of Object.entries({location,window:{umami},document,navigator})) {
    const previous=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>previous?Object.defineProperty(globalThis,key,previous):Reflect.deleteProperty(globalThis,key))
  }
  const options={id:'test',origin:location.origin}
  startAnalytics({...options,origin:publicOrigin})(home)
  startAnalytics({...options,id:undefined})(home)
  navigator.doNotTrack='1'
  startAnalytics(options)(home)
  navigator.doNotTrack='0'
  navigator.globalPrivacyControl=true
  startAnalytics(options)(home)
  assert.equal(scripts.length,0)
  navigator.globalPrivacyControl=false
  const visit=startAnalytics(options)
  const learn=pageForHash('#learn/hashes')
  visit(learn)
  visit(pageForHash('#learn/chains'))
  assert.equal(scripts.length,1)
  assert.equal(scripts[0].src,'https://cloud.umami.is/script.js')
  assert.equal(scripts[0].dataset.websiteId,'test')
  assert.equal(scripts[0].dataset.autoTrack,'false')
  scripts[0].onload!(new Event('load'))
  await Promise.resolve()
  visit(home)
  visit(learn)
  await Promise.resolve()
  assert.deepEqual(sent,[learn,home,learn].map(p=>({...defaults,url:p.path,title:p.title,referrer:''})))
})
