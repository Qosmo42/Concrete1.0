import {SoundQuiz} from './hearing.js'
import {specimens} from '../catalog.js'
import {glyph,icon,initializeIcons} from './icons.js'
import {browserLanguage,translation} from './text.js'

export const $=id=>document.getElementById(id)
export const click=(id,fn)=>$(id).addEventListener('click',fn)
export const keyOf=(item,take)=>item.id+'-'+take[0]
export const keys=specimens.flatMap(item=>item.takes.map(t=>keyOf(item,t)))
const storage='press-it-all.v1'
const ranges=['volume','work','drive']
function choose(value,options,fallback){return options.includes(value)?value:fallback}
export function readPrefs(){
  let p={}
  try{
    const saved=localStorage.getItem(storage)
    p=JSON.parse(saved)||{}
  }catch{p={}}
  const prefs={
    motion:choose(p.motion,[0,1,2],matchMedia('(prefers-reduced-motion: reduce)').matches?0:2),
    speed:choose(p.speed,[.125,.25,.5,1],1),
    muted:p.muted===true,volume:.9,work:1,drive:.87,
    wins:Array.isArray(p.wins)?[...new Set(p.wins.filter(id=>keys.includes(id)))]:[],
    current:choose(p.current,keys,keys[0])
  }
  for(const name of ranges)if(typeof p[name]==='number'&&p[name]>=0&&p[name]<=1)prefs[name]=p[name]
  return prefs
}
export function savePrefs(prefs){
  try{localStorage.setItem(storage,JSON.stringify(prefs))}catch{}
}
export function label(node,value){
  if(node.textContent!==value)node.textContent=value
}
function tip(node,text){
  node.title=text;node.setAttribute('aria-label',text)
}
function element(tag,name,text){
  const node=document.createElement(tag)
  node.className=name
  if(text!==undefined)node.textContent=text
  return node
}
function quickSetup(game,item,take){
  const key=keyOf(item,take)
  const button=element('button','setup')
  button.type='button'
  button.dataset.key=key
  const name=game.setup(item,take)
  const selected=game.take===take
  const won=game.prefs.wins.includes(key)
  button.setAttribute('aria-pressed',String(selected))
  tip(button,name+(won?' · '+game.say('earned'):''))
  const img=new Image()
  img.src='cards/'+key+'.webp'
  img.alt='';img.draggable=false
  button.append(img,element('span','',name.split(' · ')[0]))
  if(won)button.append(glyph('star'))
  button.addEventListener('click',()=>{
    if(!game.blocked&&!selected)game.load(item,take)
  })
  return button
}
function tile(game,item,take){
  const all=!take
  const k=keyOf(item,take||item.takes[0])
  const chosen=all?game.scene===item:game.take===take
  const button=element('button','tile')
  button.type='button'
  button.dataset.key=k
  button.setAttribute('aria-current',String(chosen))
  const art=element('div','art')
  const image=new Image()
  image.alt='';image.draggable=false;image.decoding='async'
  image.src='cards/'+k+'.webp'
  art.append(image)
  const name=all?game.title(item):game.setup(item,take)
  const number=all?item.no:String(item.takes.indexOf(take)+1).padStart(2,'0')
  const wins=element('span','wins')
  const list=all?item.takes:[take]
  let n=0
  for(const version of list){
    const star=glyph('star')
    if(game.prefs.wins.includes(keyOf(item,version))){star.className='won';n++}
    wins.append(star)
  }
  button.setAttribute('aria-label',name+' · '+game.say('earned')+' '+n+' / '+list.length)
  button.append(art,element('span','no',number),element('strong','',name),wins)
  button.addEventListener('click',()=>{
    if(chosen)game.close()
    else game.load(item,take||item.takes[0])
  })
  return button
}

export class Menu{
  constructor(game){
    this.game=game
    this.sheet=$('sheet')
    initializeIcons()
    this.quiz=new SoundQuiz(game)
    click('ear',()=>this.show('quiz'))
    click('library',()=>game.open('collection'))
    click('name',()=>game.open('variants'))
    click('options',()=>game.open('preferences'))
    click('dismiss',()=>game.close())
    click('resume',()=>game.close())
    click('back',()=>this.show(this.page==='quiz'?'collection':'preferences'))
    click('top',()=>{game.close();game.top()})
    click('photo',()=>{game.close();game.toggleClean()})
    click('fullscreen',()=>game.fullscreen())
    click('help',()=>this.show('guide'))
    click('showHud',()=>game.toggleClean())
    click('sound',()=>game.mute())
    click('recenter',()=>game.home())
    this.sheet.addEventListener('cancel',e=>{
      e.preventDefault()
      if(this.page==='quiz')this.show('collection')
      else if(this.page==='guide')this.show('preferences')
      else game.close()
    })
    let outside=false
    this.sheet.addEventListener('pointerdown',e=>{outside=e.target===this.sheet})
    this.sheet.addEventListener('click',e=>{if(outside&&e.target===this.sheet)game.close()})
    for(const button of this.sheet.querySelectorAll('[data-value]')){
      const key=button.parentNode.dataset.group
      button.addEventListener('click',()=>{
        const v=button.dataset.value
        game.setting(key,Number(v))
        this.localize()
      })
    }
    for(const id of ranges){
      const slider=$(id)
      slider.addEventListener('input',()=>{
        game.setting(id,Number(slider.value)/100)
        this.sound()
      })
    }
    document.addEventListener('fullscreenchange',()=>this.full())
    window.addEventListener('languagechange',()=>this.localize())
    this.localize()
  }
  full(){
    $('fullscreen').hidden=!document.fullscreenEnabled
    label($('fullscreen').lastElementChild,this.game.say(document.fullscreenElement?'windowed':'full'))
  }
  sound(){
    const {game}=this,{prefs}=game
    const mute=prefs.muted||!prefs.volume
    tip($('sound'),game.say(mute?'unmute':'mute'))
    $('sound').setAttribute('aria-pressed',String(mute))
    icon($('sound').firstElementChild,mute?'mute':'sound')
    for(const id of ranges){
      const value=Math.round(prefs[id]*100)
      $(id).value=String(value);$(id).style.setProperty('--pct',value+'%')
    }
  }
  localize(){
    const g=this.game
    const language=browserLanguage()
    Object.assign(g,translation(language))
    document.documentElement.lang=language
    document.title=g.say('brand')+' · '+g.say('caption')
    document.querySelector('meta[property="og:title"]').content=document.title
    for(const meta of document.querySelectorAll('meta[name="description"],meta[property="og:description"]'))meta.content=g.say('description')
    for(const meta of document.querySelectorAll('meta[name="application-name"],meta[name="apple-mobile-web-app-title"],meta[property="og:site_name"]'))meta.content=g.say('brand')
    for(const el of document.querySelectorAll('[data-t]'))label(el,g.say(el.dataset.t))
    for(const el of document.querySelectorAll('[data-tip]'))tip(el,g.say(el.dataset.tip))
    for(const el of this.sheet.querySelectorAll('[data-value]')){
      el.setAttribute('aria-pressed',String(el.dataset.value===String(g.prefs[el.parentNode.dataset.group])))
    }
    if(!g.scene)label($('prompt'),g.say('press'))
    $('image').setAttribute('aria-label',g.say('press')+' · '+g.say('controls'))
    document.querySelector('nav').setAttribute('aria-label',g.say('menu'))
    label($('bootNote'),g.pending&&g.lock?g.title(g.pending[0]):g.say('caption'))
    label($('retry'),g.say('retry'))
    label($('keep'),g.say('keep'))
    this.full()
    this.sound()
    if(this.page==='collection'||this.page==='variants')this.show(this.page)
    else if(this.page)label($('heading'),g.say(this.page))
    if(g.scene){this.refresh();g.status(true)}
  }
  refresh(){
    const g=this.game,{scene,take}=g
    label($('current'),scene.no)
    label($('total'),String(specimens.length))
    label($('title'),g.title(scene))
    label($('subtitle'),g.setup(scene,take))
    tip($('library'),g.say('collection')+' · '+scene.no+' / '+specimens.length)
    tip($('name'),g.title(scene)+' · '+g.setup(scene,take)+' · '+g.say('variants'))
    $('setups').setAttribute('aria-label',g.title(scene)+' · '+g.say('variants'))
    $('setups').replaceChildren(...scene.takes.map(v=>quickSetup(g,scene,v)))
  }
  show(page){
    if(this.page==='quiz')this.quiz.leave()
    this.page=page
    const {game,sheet}=this
    sheet.dataset.page=page
    for(const el of sheet.querySelectorAll('section'))el.hidden=el.id!==page
    label($('heading'),page==='variants'?game.title(game.scene):game.say(page))
    $('back').hidden=page!=='guide'&&page!=='quiz'
    $('ear').hidden=page!=='collection'
    $('collected').hidden=page!=='collection'
    if(page==='collection'){
      $('cards').replaceChildren(...specimens.map(item=>tile(game,item)))
      const count=specimens.filter(item=>item.takes.some(v=>game.prefs.wins.includes(keyOf(item,v)))).length
      $('collected').replaceChildren(glyph('star'),count+' / '+specimens.length)
    }else if(page==='variants'){
      $('choices').replaceChildren(...game.scene.takes.map(t=>tile(game,game.scene,t)))
    }
    if(!sheet.open)sheet.showModal()
    const scroll=sheet.querySelector('.scroll')
    scroll.scrollTop=0
    if(page==='quiz'){this.quiz.start();return}
    const active=sheet.querySelector('section:not([hidden]) [aria-current=true]')
    const focus=active||$(page==='guide'?'back':'dismiss')
    focus.focus({preventScroll:true})
    if(active){
      const rect=active.getBoundingClientRect()
      if(rect.bottom>scroll.getBoundingClientRect().bottom)active.scrollIntoView({block:'center',behavior:'instant'})
    }
  }
}
