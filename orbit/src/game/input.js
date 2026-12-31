import {T,clamp} from '../../../src/core.js'

const span=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const holdDelay=224
// The standalone comparison viewer still uses manual positioning.
export function controls(game,{holdToPress=false}={}){
  const {s,w}=game,canvas=w.canvas,tap=document.getElementById('tap')
  const points=new Map(),ray=new T.Raycaster(),mouse=new T.Vector2()
  let action='',timer,space='',keyHold=false
  function hit(x,y){
    const group=w.stage.rig.head
    if(!group.visible||s.done||game.running)return false
    const rect=canvas.getBoundingClientRect()
    mouse.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height)
    ray.setFromCamera(mouse,w.stage.camera)
    return ray.intersectObject(group,true).some(hit=>{
      for(let n=hit.object;n;n=n.parent)if(!n.visible)return false
      return true
    })
  }
  if(__DEV__)game.hitsRam=hit
  function motion(next){
    action=next
    if(['ram','orbit','zoom','pan'].includes(next))canvas.dataset.grab=next
    else delete canvas.dataset.grab
    tap.toggleAttribute('data-pressed',next==='hold'||keyHold)
  }
  function stop(){
    clearTimeout(timer)
    if(action==='ram')s.finishLever()
    if(action==='hold'||keyHold)s.releaseControl()
    for(const [id,p] of points)if(p.target.hasPointerCapture(id))p.target.releasePointerCapture(id)
    space='';keyHold=false
    points.clear();motion('');w.dolly.pin()
  }
  function pan(dx,dy){
    const gain=w.span/canvas.clientWidth
    w.pose.x=clamp(w.pose.x-dx*gain,-155,155)
    w.pose.y=clamp(w.pose.y+dy*gain,-120,166)
  }
  function zoom(factor){
    w.pose.zoom=clamp(w.pose.zoom*factor,.55,4.8)
  }
  function dragDie(pt,y){
    const dy=y-pt.by
    const scale=dy>=0?pt.down:pt.up
    const pos=pt.initial+dy/scale
    s.request(dy>0&&pos>=1-3/scale?1:dy<0&&pos<=3/scale?0:clamp(pos))
  }
  function begin(e){
    if(game.blocked||space||points.size>=2||e.button>2)return
    const target=e.currentTarget,button=target===tap
    if((button&&e.button!==0)||points.size&&(button||[...points.values()][0].target!==target))return
    e.preventDefault()
    game.wake()
    target.setPointerCapture(e.pointerId)
    w.dolly.pin(true)
    const pt={target,x:e.clientX,y:e.clientY,bx:e.clientX,by:e.clientY,threshold:e.pointerType==='mouse'?5:9}
    points.set(e.pointerId,pt)
    if(points.size>1){
      clearTimeout(timer)
      if(action==='ram')s.finishLever()
      if(action==='hold')s.releaseControl()
      motion('pair')
      return
    }
    if(e.button===2||e.shiftKey){motion('pan');return}
    if(e.button===1){motion('zoom');return}
    motion('tap')
    if(holdToPress){
      // Latch the action at pointer-down. Releasing a long press at the
      // end of the return must never count as a second, new gesture.
      if(game.readyForNext){pt.advance=true;return}
      if(game.running)return
      const start=()=>{
        if(action!=='tap'||!points.has(e.pointerId)||game.blocked)return
        motion('hold')
        game.hold()
      }
      // Let a drag or a pinch claim the canvas before moving the tool.
      // The dedicated hold target has no competing camera gesture.
      if(button)start()
      else timer=setTimeout(start,e.pointerType==='mouse'?85:115)
      return
    }
    pt.overDie=!button&&hit(pt.x,pt.y)
    // A press on the canvas and on the hint have identical short/long
    // timing. Dragging, pinching and losing capture must never fire a click.
    if(!game.running&&!s.seated){
      timer=setTimeout(()=>{
        if(action!=='tap'||game.blocked)return
        motion('hold')
        game.hold()
      },holdDelay)
    }
  }
  function move(e){
    const pt=points.get(e.pointerId)
    if(!pt||game.blocked)return
    if(holdToPress&&e.pointerType==='mouse'&&!(e.buttons&1)&&(action==='hold'||action==='tap')){
      stop();return
    }
    const x=e.clientX,y=e.clientY,dx=x-pt.x,dy=y-pt.y
    if(action==='pair'){
      const other=[...points.values()].find(p=>p!==pt)
      const before=span(pt,other)
      pt.x=x;pt.y=y
      if(before>4)zoom(span(pt,other)/before)
      pan(dx*.5,dy*.5);game.moved()
      return
    }
    if(pt.target===tap){
      if(action==='tap'&&Math.hypot(x-pt.bx,y-pt.by)>24){clearTimeout(timer);motion('cancel')}
      return
    }
    if(action==='tap'||action==='hold'){
      const waiting=action==='tap'
      if(Math.hypot(x-pt.bx,y-pt.by)<pt.threshold*(waiting?1:2))return
      clearTimeout(timer)
      if(!waiting)s.releaseControl()
      if(pt.overDie&&Math.abs(y-pt.by)>Math.abs(x-pt.bx)*1.13){
        motion('ram')
        const rect=canvas.getBoundingClientRect()
        const travel=Math.max(.24*rect.height,(s.top-s.min)*rect.width/w.span)
        const gain=(room,fraction)=>Math.min(travel,.95*Math.max(32,room-18)/Math.max(.001,fraction))
        pt.initial=s.demand
        if(!waiting)pt.by=y
        pt.down=gain(rect.bottom-pt.by,1-pt.initial)
        pt.up=gain(pt.by-rect.top,pt.initial)
      }else motion('orbit')
    }
    if(action==='ram')dragDie(pt,y)
    else if(action==='pan')pan(dx,dy)
    else if(action==='zoom')zoom(Math.exp(-dy*.01))
    else if(action==='orbit'){
      w.pose.yaw-=dx*5.7/Math.max(340,Math.min(canvas.clientWidth,1140))
      w.pose.tilt=clamp(w.pose.tilt+dy*2.02/canvas.clientHeight,-.32,1.39)
    }
    pt.x=x;pt.y=y
    if(action!=='ram')game.moved()
  }
  function end(e){
    const pt=points.get(e.pointerId)
    if(!pt)return
    clearTimeout(timer)
    const up=e.type==='pointerup'&&!game.blocked
    points.delete(e.pointerId)
    if(points.size){motion('orbit');return}
    w.dolly.pin()
    if(action==='ram'){
      if(up&&e.clientY!==pt.y)dragDie(pt,e.clientY)
      s.finishLever()
    }else if(action==='hold')s.releaseControl()
    else if(action==='tap'&&up&&(!holdToPress||pt.advance)&&Math.hypot(e.clientX-pt.bx,e.clientY-pt.by)<(pt.target===tap?24:pt.threshold))game.tap()
    motion('')
  }
  for(const surface of [canvas,tap]){
    surface.addEventListener('pointerdown',begin)
    surface.addEventListener('pointermove',move)
    for(const event of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(event,end)
    surface.addEventListener('contextmenu',e=>e.preventDefault())
    surface.addEventListener('click',e=>{
      // Keyboard and assistive activation lack a corresponding pointer-up.
      if(e.detail===0&&!game.blocked&&!points.size&&!space)game.tap()
    })
  }
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    if(game.blocked)return
    w.dolly.pin(points.size>0)
    zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1)*(e.ctrlKey?.0108:.00118),-.63,.63)))
    game.moved()
  },{passive:false})
  document.addEventListener('keydown',e=>{
    if(game.blocked||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return
    if(e.code==='Escape'&&game.clean){game.toggleClean();return}
    if(e.target.matches('input,button')&&!(holdToPress&&e.target===tap)&&['Space','Enter'].includes(e.code))return
    if(holdToPress&&['Space','Enter','KeyP'].includes(e.code)){
      e.preventDefault()
      if(space||points.size||e.repeat)return
      if(game.readyForNext){game.tap();return}
      if(game.running)return
      space=e.code
      keyHold=true;motion('');game.wake();game.hold()
      return
    }
    if(e.code==='Space'){
      e.preventDefault()
      if(space||points.size||e.repeat)return
      game.wake()
      space=e.code
      if(!game.running&&!s.seated)timer=setTimeout(()=>{
        if(!space||game.blocked)return
        keyHold=true;motion('');game.hold()
      },holdDelay)
      return
    }
    if(e.repeat||space||points.size)return
    const actionFor={
      Enter:()=>game.tap(),KeyP:()=>game.tap(),KeyV:()=>holdToPress?game.nextSetup():game.open('variants'),KeyG:()=>game.open('collection'),
      KeyU:holdToPress?null:()=>game.lift(),KeyM:()=>game.mute(),KeyT:()=>game.top(),KeyR:()=>game.home(),
      KeyF:()=>game.fullscreen(),KeyI:()=>game.toggleClean(),KeyH:()=>{w.tool=!w.tool;game.moved()},
      BracketLeft:()=>game.next(-1),BracketRight:()=>game.next(),ArrowLeft:()=>game.next(-1),ArrowRight:()=>game.next()
    }[e.code]
    if(actionFor){e.preventDefault();actionFor()}
  })
  document.addEventListener('keyup',e=>{
    if(!space||e.code!==space)return
    e.preventDefault();space='';clearTimeout(timer)
    if(keyHold)s.releaseControl()
    else if(!game.blocked)game.tap()
    keyHold=false;motion('')
  })
  window.addEventListener('blur',stop)
  return stop
}
