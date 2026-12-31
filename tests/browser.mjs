import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {specimens} from '../orbit/src/catalog.js'
import {translation} from '../orbit/src/game/text.js'
import {serve} from '../tools/dev.mjs'

const all=process.argv.includes('--all')
const dist=all||process.argv.includes('--dist')

async function ready(page){
  await page.waitForFunction(()=>document.body.dataset.state==='play'||document.body.dataset.failed,null,{timeout:60000})
  const failure=await page.getAttribute('body','data-failed')
  assert(!failure,failure)
}

async function sweep(page){
  let count=0
  for(const item of specimens){
    for(const [seed] of item.takes){
      const key=item.id+'-'+seed
      if(seed!==item.takes[0][0])await page.click('#setups [data-key="'+key+'"]')
      else if(count){
        await page.click('#library')
        await page.click('#cards [data-key="'+key+'"]')
      }
      await ready(page)
      assert.equal(await page.getAttribute('#setups [aria-pressed=true]','data-key'),key)
      const glOk=await page.evaluate(()=>!document.querySelector('#image').getContext('webgl2').isContextLost())
      assert(glOk,key)
      count++
    }
    console.log('Loaded',item.id,count)
  }
  assert.equal(count,41)
}

async function test(browser,url,locale){
  const mobile=locale==='zh-CN'
  const lang=locale==='es-ES'?'es':locale==='ja-JP'?'ja':'en'
  const localized=translation(lang)
  const brand='Press It All'
  const caption=lang==='en'?'Hydraulic Press':localized.say('caption')
  if(lang!=='en')assert.notEqual(caption,'Hydraulic Press')
  const title=brand+' · '+caption
  const page=await browser.newPage({locale,deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,
    viewport:mobile?{width:390,height:844}:{width:1240,height:760},serviceWorkers:'block'})
  const errors=[]
  page.setDefaultTimeout(60000)
  page.setDefaultNavigationTimeout(60000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,240))})
  await page.route(/^https?:/,route=>{
    const request = new URL(route.request().url())
    if(request.origin===url.origin&&!request.pathname.startsWith('/api/'))return route.continue()
    errors.push('Unexpected external resource')
    return route.abort()
  })
  await page.addInitScript(()=>{
    if(navigator.language==='zh-CN')
      localStorage.setItem('press-it-all.v1',JSON.stringify({language:'zh',quality:0}))
    document.addEventListener('DOMContentLoaded',()=>{
      window.bootSnapshot={title:document.title,brand:document.querySelector('#boot .brand')?.innerText,
        note:document.querySelector('#bootNote')?.textContent}
    },{once:true})
  })
  try{
    const net=await page.goto(url.href,{waitUntil:'domcontentloaded'})
    assert(net.ok(),'HTTP '+net.status())
    assert.match(await net.text(),/<title>Press It All · Hydraulic Press<\/title>/)
    const boot=await page.evaluate(()=>window.bootSnapshot)
    assert.equal(boot.title,title)
    assert(boot.brand.replace(/\s/g,'').toLowerCase().includes(brand.replace(/\s/g,'').toLowerCase()),boot.brand)
    assert.equal(boot.note,caption)
    await ready(page)
    assert.equal(await page.title(),title)
    assert.equal(await page.getAttribute('html','lang'),lang)
    assert.equal(await page.getAttribute('meta[property="og:title"]','content'),title)
    assert.equal(await page.getAttribute('meta[name="application-name"]','content'),brand)
    assert.equal(await page.textContent('#title'),lang==='en'?'Soda Can':localized.title(specimens[0]))
    assert.equal(await page.textContent('#total'),'20')
    const icon=await page.getAttribute('link[rel=icon]','href')
    assert(icon&&await page.evaluate(async src=>{
      const image=new Image()
      image.src=src
      await image.decode()
      return image.naturalWidth>0
    },icon),'Missing press icon')
    const screen=await page.evaluate(()=>{
      const canvas=document.querySelector('#image')
      const gl=canvas.getContext('webgl2')
      return {ratio:gl.drawingBufferWidth/canvas.clientWidth,healthy:!gl.isContextLost(),
        ms:Math.round(performance.now()),bytes:performance.getEntriesByType('resource').reduce((n,e)=>n+e.encodedBodySize,0)}
    })
    // At DPR 1 only the maximum preset supersamples the visible canvas.
    assert(screen.healthy&&Math.abs(screen.ratio-1.35)<.01,JSON.stringify(screen))
    await page.click('#options')
    await page.waitForSelector('#preferences')
    assert.equal(await page.locator('[data-group=quality],[data-t=quality],[data-group=language],[data-t=language]').count(),0)
    assert.equal(await page.textContent('#heading'),lang==='en'?'Settings':localized.say('preferences'))
    assert.equal(await page.locator('#playData').count(),0)
    await page.click('#resume')
    if(lang!=='en'){
      assert.deepEqual(errors,[])
      console.log(locale,title,screen)
      return
    }
    const touch=mobile?await page.context().newCDPSession(page):null
    if(touch){
      const b=await page.locator('#tap').boundingBox()
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]})
    }else{
      await page.hover('#tap')
      await page.mouse.down()
    }
    await page.waitForSelector('body[data-step=pressing][data-load]')
    const force=await page.textContent('#force')
    await page.waitForFunction(prev=>document.querySelector('#force').textContent!==prev,force)
    if(touch)await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    else await page.mouse.up()
    await page.waitForSelector('body[data-step=resumePress]')
    if(all&&locale==='en-US')await sweep(page)
    assert.deepEqual(errors,[])
    console.log(locale,title,screen)
  }finally{await page.close()}
}

const server=await serve({dist})
const target=new URL('http://127.0.0.1:'+server.address().port+'/')
let browser
try{
  browser=await chromium.launch({
    channel:'chromium',headless:true,
    args:['--enable-gpu','--ignore-gpu-blocklist',
      ...(process.platform==='darwin'?['--use-angle=metal']:[])]
  })
  for(const locale of ['en-US','zh-CN','fr-FR','es-ES','ja-JP'])await test(browser,target,locale)
}finally{
  server.close()
  server.closeAllConnections()
  await browser?.close()
}
