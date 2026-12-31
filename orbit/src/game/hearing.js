import {specimens} from '../catalog.js'
import {read} from '../source.js'
import {shuffled,isolated} from '../sound/solo.js'
import {icon,glyph} from './icons.js'

const $=id=>document.getElementById(id)
const rounds=5
const pad=v=>String(v).padStart(2,'0')
export class SoundQuiz{
  constructor(game){
    this.g=game
    this.ticket=0
    this.cache=new Map()
    this.deck=[]
    this.take=new Map()
    this.seek=$('seek')
    this.seek.addEventListener('input',()=>{
      this.stop()
      this.pos=Number(this.seek.value)*.001
      this.paint(this.pos)
    })
    this.seek.addEventListener('change',()=>this.play(this.current,this.pos))
    $('listen').onclick=()=>{
      if(this.voice){this.stop();return}
      if(!this.g.prefs.work)this.g.setting('work',.84)
      if(this.g.prefs.muted||!this.g.prefs.volume)this.g.mute()
      this.g.menu.sound()
      this.play(this.current,this.pos)
    }
    $('ask').onclick=()=>this.start(this.round===rounds)
    $('tryPress').onclick=async()=>{
      if(!this.answered)return
      const {item,take}=this.current
      this.g.audio.unlock()
      await this.g.load(item,take)
    }
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&this.g.menu.page==='quiz')this.stop()
    })
  }
  leave(){
    this.stop()
    this.cache.clear()
    this.clip=null
  }
  button(kind,tip){
    const el=$('listen')
    icon(el.firstElementChild,kind)
    el.title=this.g.say(tip)
    el.setAttribute('aria-label',el.title)
  }
  stop(){
    this.ticket++
    cancelAnimationFrame(this.frame)
    if(this.voice)this.g.audio.retire(this.voice,.018)
    this.voice=null
    this.button('play',this.pos>=1?'repeatClip':'playClip')
    $('listenBar').removeAttribute('data-playing')
    for(const {el} of this.options||[])el.removeAttribute('data-audible')
  }
  tile(item){
    const take=item.takes[this.take.get(item)??Math.floor(Math.random()*item.takes.length)]
    const el=document.createElement('button')
    el.type='button';el.className='tile';el.disabled=true
    const art=document.createElement('span'),name=document.createElement('strong')
    art.className='art'
    const img=new Image()
    img.alt='';img.draggable=false
    img.src='cards/'+item.id+'-'+take[0]+'.webp'
    art.append(img)
    name.textContent=this.g.title(item)
    el.append(art,name)
    const pick={el,item,take}
    el.onclick=()=>this.choose(pick)
    return pick
  }
  start(fresh=true){
    this.leave()
    if(fresh){this.round=0;this.results=[]}
    this.round++
    this.answered=false
    this.pos=0
    if(!this.deck.length)this.deck=shuffled(specimens)
    const item=this.deck.pop()
    const others=shuffled(specimens.filter(q=>q!==item)).slice(0,3)
    this.options=shuffled([item,...others]).map(q=>this.tile(q))
    this.answer=this.options.find(q=>q.item===item)
    this.take.set(item,(item.takes.indexOf(this.answer.take)+1)%item.takes.length)
    $('answers').replaceChildren(...this.options.map(q=>q.el))
    $('roundEnd').hidden=true
    this.points()
    $('listen').focus({preventScroll:true})
    this.play(this.answer)
  }
  points(){
    const el=$('steps')
    el.replaceChildren()
    for(let i=0;i<rounds;i++){
      const step=document.createElement('span')
      if(i<this.results.length)step.dataset.result=this.results[i]?'right':'wrong'
      else if(i===this.round-1)step.dataset.result='current'
      el.append(step)
    }
    const score=this.results.filter(Boolean).length
    $('score').textContent=pad(this.round)+' / '+pad(rounds)+'　'+this.g.say('roundScore')+' '+score+' / '+rounds
  }
  choose(pick){
    if(this.answered){this.play(pick);return}
    this.answered=true
    const g=this.g,ok=pick===this.answer
    this.results.push(ok)
    const mark=(q,yes)=>{
      q.el.dataset.result=yes?'right':'wrong'
      const i=glyph(yes?'check':'close')
      q.el.append(i)
      q.el.setAttribute('aria-label',g.title(q.item)+' · '+g.say(yes?'answerIs':'yourPick'))
    }
    mark(this.answer,true)
    if(!ok)mark(pick,false)
    if(this.voice)this.answer.el.setAttribute('data-audible','')
    this.points()
    $('feedback').textContent=(ok?g.say('rightPick'):g.say('reveal')+' '+g.title(this.answer.item))+'  '+g.say('compare')
    $('roundEnd').hidden=false
    $('ask').firstElementChild.textContent=g.say(this.round===rounds?'another':'askNext')
    this.view()
  }
  view(){
    const {item,take}=this.current
    $('tryPress').title=this.g.title(item)+' · '+this.g.setup(item,take)
    $('tryPress').setAttribute('aria-label',this.g.say('tryIt')+' · '+$('tryPress').title)
  }
  paint(where){
    const c=$('signal'),ctx=c.getContext('2d'),bars=this.clip?.bars
    ctx.clearRect(0,0,c.width,c.height)
    const n=105
    for(let i=0;i<n;i++){
      const v=bars?bars[Math.floor(i*bars.length/n)]:0
      const h=Math.max(5,(c.height-5)*v)
      ctx.fillStyle=i/n<where?'#ffc156':'#80868e'
      ctx.fillRect(i*c.width/n,(c.height-h)*.5,c.width/n*.63,h)
    }
    $('elapsed').textContent=((this.clip?.buffer.duration||0)*where).toFixed(1)+'s'
  }
  async play(pick,from=0){
    this.stop()
    const token=this.ticket,g=this.g,a=g.audio
    const active=()=>this.ticket===token&&g.menu.page==='quiz'&&!document.hidden
    const say=k=>{$('feedback').textContent=g.say(k)}
    const {item,take}=pick,key='snd-'+item.id+'-'+take[0]
    this.current=pick;this.clip=this.cache.get(key)
    this.seek.disabled=true;this.seek.value='0';this.pos=from>=.999?0:from
    this.paint(this.pos)
    if(a.muted||!a.volume||!a.work){say('enable');return}
    a.unlock()
    if(!a.ctx){say('badSound');return}
    say('clips')
    if(this.answered)this.view()
    try{
      if(!this.clip){
        const data=await read(key)
        if(!active())return
        this.clip=isolated(a.ctx,data)
        this.cache.set(key,this.clip)
      }
      if(a.ctx.state!=='running')await a.ctx.resume()
      if(!active())return
      this.seek.disabled=false
      if(this.answered){
        pick.el.setAttribute('data-audible','')
        $('feedback').textContent=g.say('listenTo')+' · '+g.title(item)+' · '+g.setup(item,take)
      }else{
        for(const {el} of this.options)el.disabled=false
        say('question')
      }
      const {buffer}=this.clip
      const start=a.ctx.currentTime+.025,total=buffer.duration
      const offset=this.pos*total
      const voice=this.voice=a.source(buffer,a.master,start,offset,1,total-offset,a.work,.003,.012)
      $('listenBar').setAttribute('data-playing','')
      this.button('pause','pauseClip')
      const tick=()=>{
        if(!active())return
        this.pos=Math.min(1,(offset+Math.max(0,a.ctx.currentTime-start))/total)
        this.seek.value=String(Math.round(this.pos*1000))
        this.paint(this.pos)
        if(this.pos<1&&a.voices.has(voice))this.frame=requestAnimationFrame(tick)
        else{this.pos=1;this.stop();this.paint(1)}
      }
      tick()
    }catch{
      if(active()){this.stop();say('badSound')}
    }
  }
}
