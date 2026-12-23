import { useEffect, useState } from 'react'
import { useBipNames } from '../BipNames.tsx'
import { Icon } from '../Icons.tsx'
import { assignment, type Visit } from './practice.ts'
import './practice.css'

// In the narrow layout, each step has its own tab. Expose the relevant
// tab before finding the control. The reader performs the task themselves.
export function Practice({visit}:{visit:Visit}){
  const [closed,close]=useState(false)
  const [done,finish]=useState(false)
  const [moved,notice]=useState(false)
  const {bip}=useBipNames()
  // A message edit stays in this history entry. On reload, point to the
  // control for the amount on screen, even if the visit began with the other one.
  const current=visit.chapter==='signatures'?{...visit,target:location.hash||'#verification'}:visit
  const {selector,action,shortAction,goal,observation,stage}=assignment(current,bip)
  useEffect(()=>{
    if(closed||done)return
    function attempted(event:MouseEvent){
      if(event.target instanceof Element&&event.target.closest('main '+selector))finish(true)
    }
    document.addEventListener('click',attempted,true)
    return ()=>document.removeEventListener('click',attempted,true)
  },[closed,done,selector])
  function find(openTab=true){
    const candidates=Array.from(document.querySelectorAll<HTMLElement>('main '+selector))
    const target=candidates.find(el=>el.getClientRects().length&&!el.matches(':disabled'))
    if(!target){
      const section=candidates[0]?.closest('section[id^="sn-stage-"]')
      const tab=section&&document.querySelector<HTMLButtonElement>('.kf-heading[aria-controls="'+section.id+'"]')
      if(openTab&&tab){
        tab.click()
        requestAnimationFrame(()=>find(false))
      }else notice(true)
      return
    }
    notice(false)
    target.focus({preventScroll:true})
    const rect=target.getBoundingClientRect()
    const top=document.querySelector('.lr-practice')?.getBoundingClientRect().bottom??0
    if(rect.top<top+10||rect.bottom>innerHeight-10||rect.left<10||rect.right>innerWidth-10){
      target.scrollIntoView({block:'center',inline:'center'})
    }
    const ring={outline:'3px solid var(--accent)',outlineOffset:'4px'}
    target.animate([ring,ring],{duration:2600})
  }
  function dismiss(){
    const {learnPractice,...rest}=history.state??{}
    history.replaceState(rest,'')
    close(true)
  }
  if(closed)return null
  return <aside className="lr-practice" aria-label="Guided practice">
    <div className="lr-hint">
      <button className="lr-return" onClick={()=>history.back()}><Icon name="left" size={16}/>Back to lesson</button>
      <p role="status" aria-atomic="true">{done?observation:moved?'The diagram has changed. Return to the lesson to start again.':
        <>{stage?'In step '+stage+', select ':'Select '}<strong>{shortAction?
          <><span className="lr-full-action">{action}</span><span className="lr-short-action">{shortAction}</span></>:action}</strong>. {goal}</>}</p>
      {!done&&<button className="lr-find" onClick={()=>find()}><Icon name="inspect" size={16}/>Show me</button>}
      <button className="lr-dismiss" aria-label="Dismiss practice" title="Dismiss practice" onClick={dismiss}>
        <Icon name="close" size={17}/>
      </button>
    </div>
  </aside>
}
