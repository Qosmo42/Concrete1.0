import assets from '../environment.js'
import {makers} from '../cast.js'
import {specimens,catalog} from '../catalog.js'
import {Workshop} from '../studio/workshop.js'
import {Desk} from '../sound/desk.js'
import {Stroke} from '../press.js'
import {read,readArchive,observeLoading,stopLoading} from '../source.js'
import {clamp} from '../../../src/core.js'
import {icon} from './icons.js'
import {controls} from './input.js'
import {Menu,$,keyOf,keys,label,readPrefs,savePrefs} from './menu.js'

const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
const query=new URLSearchParams(location.search)
const body=document.body
let completed=0
function progress(pct){
  if(pct<=completed)return
  completed=pct
  $('track').firstElementChild.style.width=pct+'%'}
function showGame(){
  $('boot').classList.add('ready')
  $('boot').setAttribute('aria-hidden','true')
  $('stage').inert=false
  body.dataset.state='play'
  delete body.dataset.failed
}
function waitFor(item){
  const boot=$('boot')
  boot.classList.toggle('swap',!!item);boot.classList.remove('ready')
  boot.removeAttribute('aria-hidden')
  $('stage').inert=true
  $('trouble').hidden=true
  document.querySelector('.brand').hidden=false
  body.dataset.state='loading'
  label($('bootNote'),item||game.say('caption'))
  completed=0;progress(4)
}
function failure(error,restore=null){
  stopLoading()
  console.error(error)
  const gl=/WebGL|graphics context/i.test(error.message)
  const fileMismatch=location.protocol==='file:'
  body.dataset.failed=error.message
  body.dataset.state='loading'
  $('stage').inert=true
  $('boot').classList.remove('ready')
  $('boot').removeAttribute('aria-hidden')
  document.querySelector('.brand').hidden=true
  $('trouble').hidden=false
  label($('failure'),game.say(gl?'unsupported':'failure'))
  label($('reason'),game.say(fileMismatch?'website':gl?'missing':'error'))
  $('keep').hidden=!restore
  $('keep').onclick=restore
  $('retry').onclick=()=>restore?game.load(...game.pending):location.reload()
  $('retry').focus()
}
async function loadShop(){
  if(assets.shop)return
  const bytes=await readArchive('studio')
  Object.assign(assets,JSON.parse(new TextDecoder().decode(bytes)))
}

class Game{
  constructor(){
    this.prefs=readPrefs()
    this.audio=new Desk()
    this.lock=true
    this.clean=false
    this.menu=new Menu(this)
    this.frame=this.tick.bind(this)
    this.updateMix()
  }
  async init(){
    const canvas=$('image')
    waitFor()
    const [remembered,seed]=this.prefs.current.split('-')
    const item=catalog.get(query.get('item'))||catalog.get(remembered)
    const take=item.takes.find(t=>t[0]===Number(query.get('take')??(query.has('item')?0:seed)))||item.takes[0]
    const key=keyOf(item,take)
    observeLoading(key,true,f=>progress(5+82*f))
    let pct=8
    const ready=n=>v=>{progress(pct+=n);return v}
    const [w,power,data,sound]=await Promise.all([
      loadShop().then(ready(18)).then(()=>Workshop.create(canvas)).then(ready(16)),
      read('hydraulic').then(ready(6)),read(key).then(ready(30)),read('snd-'+key).then(ready(14))
    ])
    this.w=w
    w.clean=true;w.motion=this.prefs.motion;w.quality=2
    w.resize()
    this.audio.setup(power)
    this.s=new Stroke(w,this.audio)
    this.stopControls=controls(this,{holdToPress:true})
    window.addEventListener('resize',()=>{w.resize();this.s.dirty=true})
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){
        this.stopControls()
        if(!this.lock&&this.s.data&&!this.menu.sheet.open){
          this.backgroundMode=this.s.mode
          this.s.rest(true,true);this.audio.room(false)
        }
      }else if(this.backgroundMode){
        if(!this.blocked)this.resumeStroke(this.backgroundMode)
        this.backgroundMode=''
      }
      this.lastFrame=performance.now()
    })
    window.addEventListener('pagehide',()=>{this.stopControls();this.audio.stop(true);this.audio.room(false)})
    canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault()
      this.stopControls();this.lock=true;this.audio.stop(true);this.audio.room(false)
      if(this.menu.sheet.open)this.close(false)
      failure(new Error('WebGL context lost'))
      label($('reason'),this.say('emergency'))
    })
    await this.mount(item,take,data,sound)
    requestAnimationFrame(this.frame)
    if(__DEV__)window.lab={ui:this,workshop:this.w,read}
  }
  get blocked(){return this.lock||this.menu.sheet.open||document.hidden}
  get running(){return this.s.mode!=='rest'||!!this.s.command}
  wake(){
    this.audio.unlock()
    if(this.s?.data)this.audio.prepareRate(this.s.speed)
    if(this.clean)this.keepVisible()
  }
  async load(item,take){
    if(!item)return
    if(this.menu.sheet.open)this.close(false)
    this.stopControls()
    this.lock=true;this.pending=[item,take]
    this.s.rest(true,true);this.audio.room(false)
    this.hideMessages()
    waitFor(this.title(item))
    const key=keyOf(item,take)
    observeLoading(key,false,f=>progress(5+84*f))
    let pct=8,installed=false
    const ready=n=>v=>{progress(pct+=n);return v}
    try{
      const [data,sound]=await Promise.all([read(key).then(ready(57)),read('snd-'+key).then(ready(24))])
      installed=true
      await this.mount(item,take,data,sound)
    }catch(e){
      failure(e,installed?null:()=>{
        this.pending=null;this.lock=false;this.lastFrame=performance.now();showGame()
        this.status(true)
      })
    }
  }
  async mount(item,take,data,sound){
    stopLoading()
    this.backgroundMode=''
    this.scene=item;this.take=take
    this.audio.load(sound)
    this.w.load(data,makers[item.id])
    this.s.speed=this.prefs.speed;this.s.load(data)
    this.s.paint()
    this.audio.prepareRate(this.s.speed)
    this.prefs.current=data.key;savePrefs(this.prefs)
    this.menu.refresh()
    this.status(true)
    $('recenter').hidden=true
    progress(100)
    await nextFrame()
    this.pending=null
    this.lastFrame=performance.now()
    this.lock=false
    showGame()
    this.announce(this.title(item)+' · '+this.setup(item,take))
    if(location.protocol!=='file:'||query.has('item')){
      const url=new URL(location.href)
      url.searchParams.set('item',item.id)
      url.searchParams.set('take',take[0])
      try{history.replaceState(null,'',url)}catch{}
    }
  }
  next(direction=1){
    const item=specimens[(this.scene.index+direction+specimens.length)%specimens.length]
    const take=item.takes.find(t=>!this.prefs.wins.includes(keyOf(item,t)))||item.takes[0]
    this.load(item,take)
  }
  nextSetup(){
    const {scene,take}=this
    this.load(scene,scene.takes[(scene.takes.indexOf(take)+1)%scene.takes.length])
  }
  get readyForNext(){
    // Debris and the sound tail can outlast the return by over a second.
    // The visible ram, not the end of the recording, unlocks the next item.
    const s=this.s
    return s.done||(s.cursor>=s.release&&s.gap>=s.top-.001)
  }
  tap(){
    if(!this.blocked&&this.readyForNext)this.next()
  }
  hold(){
    if(this.blocked||this.running||this.s.cursor>=this.s.bottom)return
    this.hideMessages()
    this.s.start('hold')
    this.status(true)
  }
  home(){
    this.w.home();this.s.dirty=true
    $('recenter').hidden=true
  }
  moved(){
    this.s.dirty=true
    $('recenter').hidden=false
  }
  top(){
    this.w.dolly.clear()
    Object.assign(this.w.pose,{tilt:1.38,zoom:1,x:0,y:0})
    this.moved()
  }
  async fullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{this.toast(this.say('screenError'))}
  }
  toggleClean(){
    this.clean=!this.clean
    body.toggleAttribute('data-clean',this.clean)
    $('hud').inert=this.clean
    $('showHud').hidden=!this.clean
    if(this.clean){this.toast(this.say('hidden'));this.keepVisible()}
    else this.hideMessages()
  }
  keepVisible(){
    $('showHud').classList.remove('fade')
    clearTimeout(this.idleTimer)
    this.idleTimer=setTimeout(()=>$('showHud').classList.add('fade'),2400)
  }
  open(page){
    if(this.blocked)return
    this.stopControls()
    this.hideMessages()
    this.resumeMode=this.s.mode
    this.s.rest(true,true)
    this.audio.room(false)
    this.menu.show(page)
  }
  close(resume=true){
    if(this.menu.page==='quiz')this.menu.quiz.leave()
    this.menu.sheet.close()
    this.menu.page=null
    this.lastFrame=performance.now()
    if(resume)this.resumeStroke(this.resumeMode)
    this.resumeMode=''
    this.s.dirty=true
  }
  resumeStroke(mode){
    // Only the automatic upstroke can resume without a held input.
    if(mode==='cycle')this.s.start(mode)
  }
  updateMix(){
    const {volume,muted,drive,work}=this.prefs
    this.audio.setMix({volume,muted,drive,work})
  }
  setting(key,value){
    this.prefs[key]=value
    if(key==='motion'){this.w.motion=value;this.w.dolly.pin()}
    else if(key==='speed'){this.audio.unlock();this.s.changeRate(value)}
    else{
      this.audio.unlock()
      this.prefs.muted=false
      this.updateMix()
    }
    this.s.dirty=true
    savePrefs(this.prefs)
  }
  mute(){
    this.wake()
    const p=this.prefs
    if(!p.volume){p.volume=.9;p.muted=false}
    else p.muted=!p.muted
    this.updateMix()
    this.menu.sound()
    savePrefs(p)
  }
  announce(text){label($('announce'),text)}
  hideMessages(){
    clearTimeout(this.timer);clearTimeout(this.prize)
    $('toast').classList.remove('visible');$('reward').classList.remove('visible')
  }
  toast(text){
    clearTimeout(this.timer)
    label($('toast'),text)
    $('toast').classList.add('visible')
    this.timer=setTimeout(()=>$('toast').classList.remove('visible'),1870)
  }
  collect(){
    const wins=this.prefs.wins
    if(wins.includes(this.s.data.key))return
    wins.push(this.s.data.key)
    savePrefs(this.prefs)
    this.menu.refresh()
    if(this.clean)return
    const text=wins.length===keys.length?this.say('perfect'):this.say('earned')+' · '+this.setup(this.scene,this.take)
    label($('earned'),text)
    this.announce(text)
    $('reward').classList.add('visible')
    this.prize=setTimeout(()=>$('reward').classList.remove('visible'),1940)
  }
  status(force=false){
    const {s,w}=this
    const loaded=!s.done&&s.cursor>=s.contact&&s.cursor<s.release&&s.lift<.001
    if(loaded){
      const {limit,small,units}=w.dial
      const f=Math.max(0,w.f.force)
      label($('force'),(small?f:f*.001).toFixed(small?limit<100?1:0:f>=100000?0:1)+' '+units)
      $('meter').firstElementChild.style.transform='scaleX('+clamp(f/limit)+')'
    }
    const state=this.readyForNext?'next':s.mode==='hold'?'pressing':s.cursor>=s.bottom?'rising':s.cursor>0?'resumePress':'press'
    const next=state+'-'+loaded
    if(!force&&this.previous===next)return
    this.previous=next
    body.dataset.step=state
    $('impact').hidden=!loaded
    body.toggleAttribute('data-load',loaded)
    const moving=state==='pressing'||state==='rising'
    $('tap').toggleAttribute('data-running',moving)
    $('tap').setAttribute('aria-disabled',String(state==='rising'))
    label($('prompt'),this.say(state))
    $('image').setAttribute('aria-label',this.say(state)+' · '+this.say('controls'))
    icon($('tap').firstElementChild,state==='next'?'next':moving?'press':'tap')
    if(!moving)this.announce(this.title(this.scene)+' · '+this.say(state))
  }
  tick(now){
    const dt=clamp((now-this.lastFrame)*.001,0,.12)
    this.lastFrame=now
    if(!this.blocked){
      try{
        const {s,w}=this
        this.audio.hand.tick()
        const before=s.cursor
        s.advance(dt)
        w.dolly.step(s.live,dt,s.busy)
        if(s.dirty)s.paint()
        else if(!s.busy)w.refine()
        if(before<s.bottom&&s.cursor>=s.bottom){
          this.collect()
          // The stroke has clamped to the material limit. The recorded
          // dwell and return can now finish even after pointer release.
          s.start('cycle')
        }
        this.status()
      }catch(e){
        this.lock=true;this.s.rest(true);failure(e)
      }
    }
    requestAnimationFrame(this.frame)
  }
}
const game=new Game()
game.init().catch(e=>failure(e))
