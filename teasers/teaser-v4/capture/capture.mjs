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
  const snap = el=>{
    const {x,y,width:w,height:h}=el.getBoundingClientRect()
    return {x:x+w/2,y:y+h/2,w,h}
  }
  const geometry={}
  for(const key of ['.brand','.brand img','.brand > span','h1','.start-key','.start-fork','.start-tree','.start-choice','.start-bytes','.start-index svg','.start-sf circle','.start-sl .halo','.start-sl .start-selected','.start-forest rect','.start-forest circle','.start-go','.fx-tree','.trace-tree','.trace-tree circle','.fx-key','.fx-shapes button','.path-parent','.path-sibling','.hp-root','.hp-leaf','.hp-terminal','.hp-zoom','.hp-fors-toggle','.fs-forest','.fs-pk','.fs-root','.fs-tip','.fs-secret','.fs-group','.bit-toggle']) {
    const matches=Array.from(document.querySelectorAll(key),el=>({
      text:el.getAttribute('aria-label')??el.innerText??el.getAttribute('class')??'',...snap(el)
    }))
    if(matches.length) geometry[key]=matches
  }
  const matrices=Array.from(document.querySelectorAll('.start-tree,.start-fork,.hp-landscape,.fs-svg,.trace-tree > svg'),el=>{
    const {a,b,c,d,e,f}=el.getScreenCTM()
    return {name:el.getAttribute('class'),a,b,c,d,e,f}
  })
  return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,scrollY,documentHeight:document.documentElement.scrollHeight,route:location.hash,body:document.body.innerText,geometry,matrices}
}
async function capture(name) {
  await settle()
  const data = await run('('+measure.toString()+')()')
  await writeFile(join(here,name+'.json'),JSON.stringify(data,null,2)+'\n')
  const png = await call('Page.captureScreenshot',{format:'png',fromSurface:true})
  await writeFile(join(here,name+'.png'),Buffer.from(png.data,'base64'))
  console.log(name,data.route,data.scrollY,data.documentHeight)
}
async function navigate(route,selector,dpr=2) {
  await call('Emulation.setDeviceMetricsOverride',{width:640,height:640,deviceScaleFactor:dpr,mobile:false})
  await call('Page.navigate',{url:url+'/#'+route})
  await waitFor(selector)
  await settle()
}
try {
  const target = await call('Target.createTarget',{url:'about:blank'})
  ;({sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true}))
  await navigate('overview','.start-hero',4)
  const css=await readFile(join(here,'square.css'),'utf8')
  // Recompose the live hero at phone scale in the temporary preview only.
  await run(`(()=>{
    const sheet=document.createElement('style')
    sheet.textContent=${JSON.stringify(css)}
    document.head.append(sheet)
    const p=document.querySelector('.start-copy p')
    p.textContent='A proposed signature scheme for Bitcoin.'
    window.scrollTo(0,0)
    return true
  })()`)
  await capture('home')
  await click('.start-options button:last-child')
  await capture('home-stateless')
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
