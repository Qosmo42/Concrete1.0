// Run with Node 24 after building SHRINCS Explained. The only browser page
// is a freshly spawned, headless copy using this build on loopback.
import { createServer } from 'node:http'
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { extname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const here = import.meta.dirname
const profile = await mkdtemp(join(here, '.capture-'))
const types = {'.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.js':'text/javascript','.woff2':'font/woff2'}
const server = createServer(async (req, res)=>{
  try {
    const path = req.url === '/' ? '/index.html' : req.url
    if (!/^\/(index\.html|mark\.svg|assets\/[\w.\-]+)$/.test(path)) throw Error('outside build')
    const body = await readFile(join(here, '../../dist', path))
    res.writeHead(200, {'Content-Type': types[extname(path)] ?? 'application/octet-stream'})
    res.end(body)
  } catch {
    res.writeHead(404)
    res.end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless', '--user-data-dir='+profile, '--no-first-run','--no-default-browser-check',
  '--disable-background-networking','--disable-sync','--disable-component-update','--disable-extensions',
  '--remote-debugging-pipe','--hide-scrollbars','--force-color-profile=srgb','about:blank'
], {stdio: ['ignore','ignore','inherit','pipe','pipe']})

let buffer = '', n=0, sessionId
const pending = new Map()
browser.stdio[4].setEncoding('utf8')
browser.stdio[4].on('data', bytes=>{
  const records=(buffer+bytes).split('\0')
  buffer=records.pop()
  for(const raw of records) {
    const {id,result,error} = JSON.parse(raw)
    if(!id || !pending.has(id)) continue
    const [resolve,reject] = pending.get(id)
    pending.delete(id)
    if(error) reject(Error(JSON.stringify(error)))
    else resolve(result)
  }
})
function call(method,params={},sid=sessionId) {
  return new Promise((resolve,reject)=>{
    const id=++n
    pending.set(id,[resolve,reject])
    browser.stdio[3].write(JSON.stringify({id,method,params,sessionId:sid})+'\0')
    setTimeout(()=>reject(Error('Timed out on '+method)),20000).unref()
  })
}
async function run(expression) {
  const {result, exceptionDetails} = await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})
  if(exceptionDetails) throw Error(JSON.stringify(exceptionDetails))
  return result.value
}
async function waitFor(selector) {
  const q=JSON.stringify(selector)
  for(let t=0;t<180;t++) {
    if(await run('!!document.querySelector('+q+')')) return
    await sleep(100)
  }
  throw Error('Missing '+selector+': '+await run('document.body.innerText'))
}
async function settle() {
  await run('document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))')
  await sleep(850)
}
async function click(selector) {
  const key=JSON.stringify(selector)
  await waitFor(selector)
  const point=await run('(()=>{const r=document.querySelector('+key+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()')
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point})
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1})
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1})
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1})
  await sleep(120)
}
function measure() {
  const geometry={}
  for(const key of ['.brand img','h1','.fx-key .fx-disc','.path-parent','.fx-join','.toggle-chains','.start-choice i','.start-result','.start-bytes','.chain-map','.tip-flow .strand:nth-child(1) path:first-child','.hash-tips','.public-symbol','.key-destination code','.phase-track button','.tip-strip','.matrix-node.supplied .point','#chain-0-position-0 .point','#chain-31-position-15 .point','.shared-key','.pathway svg','.scenarios button','.size-label','.size-bar']) {
    const matches=Array.from(document.querySelectorAll(key),el=>{
      const {x,y,width:w,height:h}=el.getBoundingClientRect()
      return {text:el.getAttribute('aria-label')??el.innerText??el.parentNode.getAttribute('id')??'',x:x+w/2,y:y+h/2,w,h}
    })
    if(matches.length) geometry[key]=matches
  }
  const elements=Array.from(document.querySelectorAll('.start-figure svg :is(path,circle,rect)'),el=>{
    const {a,b,c,d,e,f}=el.getScreenCTM()
    const css=getComputedStyle(el)
    return {type:el.tagName,cls:el.getAttribute('class'),matrix:[a,b,c,d,e,f],
      d:el.getAttribute('d'),attrs:Array.from(el.attributes,attr=>[attr.name,attr.value]),
      stroke:css.stroke,fill:css.fill,width:css.strokeWidth}
  })
  const starts=Array.from(document.querySelectorAll('.matrix-node.supplied'),el=>+el.getAttribute('aria-colindex')-1)
  return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,scrollY,documentHeight:document.documentElement.scrollHeight,route:location.hash,starts,geometry,elements}
}
async function capture(name,withImage=true) {
  await settle()
  const data = await run('('+measure.toString()+')()')
  await writeFile(join(here,name+'.json'),JSON.stringify(data,null,2)+'\n')
  if(withImage){
    const png = await call('Page.captureScreenshot',{format:'png',fromSurface:true})
    await writeFile(join(here,name+'.png'),Buffer.from(png.data,'base64'))
  }
  console.log(name,data.route,data.starts.join(','))
}
async function navigate(route,selector,dpr=2) {
  await call('Emulation.setDeviceMetricsOverride',{width:1200,height:800,deviceScaleFactor:dpr,mobile:false})
  await call('Page.navigate',{url:url+'/#'+route})
  await waitFor(selector)
  await settle()
}
async function step(count) {
  for(let i=0;i<count;i++){
    for(const type of ['keyDown','keyUp']) await call('Input.dispatchKeyEvent',{type, key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39})
    await sleep(70)
  }
}
try {
  const target = await call('Target.createTarget',{url:'about:blank'})
  ;({sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true}))
  if(!process.argv.includes('--leaf3-only')) {
    await navigate('overview','.start-hero',4)
    await capture('stateful',false)
    await click('.start-options button:last-child')
    await capture('stateless',false)
    await navigate('verification/wots-c','.vr-crumb + .wots .chain-map',4)
    await capture('chain-start')
    await step(10)
    await sleep(650)
    await capture('chain-round7')
    await click('.hash-tips')
    await capture('chain-tips')
    await click('.hash-tips')
    await sleep(1150)
    await capture('chain-leaf')
    await navigate('wots-c/0','.wots .key-generation')
    await capture('standalone')
    await navigate('paths','.two-paths')
    await capture('paths')
    await click('.scenarios button:nth-child(2)')
    await capture('paths-lost')
  }
  await navigate('fxmss/3/unbalanced','.toggle-chains',3)
  await capture('u3')
  await click('.toggle-chains')
  await waitFor('.chain-map')
  await capture('u3-start')
  await step(10)
  await sleep(700)
  await capture('u3-round7')
  await click('.hash-tips')
  await sleep(650)
  await click('.hash-tips')
  await sleep(1400)
  await capture('u3-leaf')
} finally {
  server.close()
  sessionId=undefined
  if(browser.exitCode==null){
    const stopped=once(browser,'exit')
    await call('Browser.close').catch(()=>browser.kill())
    await stopped
  }
  await rm(profile,{recursive:true,force:true,maxRetries:3})
}
