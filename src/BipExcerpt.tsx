import { useId, useLayoutEffect, useRef, useState } from 'react'
import { contextRange, python, revision } from './bipPython.ts'
import type { CodeStep } from './bipSteps.ts'
import reference from './reference/shrincs.py.txt?raw'
import { Icon } from './Icons.tsx'

const root='https://github.com/SHRINCS/shrincs-bip/blob/'+revision+'/'
// BIP links, gutters and ranges all use one-based line numbers.
const lines=['',...reference.trimEnd().split('\n')]

type View = {id:CodeStep['id'],above:number,below:number}
type Change = 'above'|'below'|'full'|'excerpt'

// The reference nests both message hashes on the same line. Emphasize
// the selected call without changing the source text a reader can copy.
function messageLine(text:string,call:CodeStep['shaCall']){
  if(!call)return text
  const start=text.indexOf('sha256(')
  const inner=text.lastIndexOf('sha256(')
  const end=text.indexOf(')',inner)+1
  if(start<0||inner<=start||end<=inner)return text
  const first=text.slice(start,inner),nested=text.slice(inner,end),last=text.slice(end)
  return <>{text.slice(0,start)}{call==='inner'?
    <>{first}<mark>{nested}</mark>{last}</>:
    <><mark>{first}</mark>{nested}<mark>{last}</mark></>}</>
}

// Source stays plain text. The gutters, emphasis and sample values are UI.
export default function BipExcerpt({step,reveal}:{step:CodeStep,reveal:boolean}){
  const box=useRef<HTMLDivElement>(null)
  const pane=useRef<HTMLDivElement>(null)
  const mode=useRef<HTMLButtonElement>(null)
  const shown=useRef(!reveal)
  const pending=useRef<Change|null>(null)
  const codeId=useId()
  const [view,setView]=useState<View>()
  const [overflow,setOverflow]=useState(false)
  const entry=python[step.id]
  const {fn,start,end,focus}=entry
  const active=step.focus??focus
  const [lo,hi]=typeof active==='number'?[active,active]:active
  const line=lo===hi?'L'+lo:'L'+lo+'-L'+hi
  const selected=view?.id===step.id ? view : undefined
  const {first,last,moreAbove,moreBelow}=contextRange(entry,selected?.above,selected?.below)
  const full=!moreAbove&&!moreBelow
  const changed=first!==entry.first||last!==entry.last
  const method=fn.includes('.')
  const kind=method?'class':'function'
  const label=lo===hi?'L'+lo:'L'+lo+'–'+hi
  function change(action:Change){
    pending.current=action
    if(action==='excerpt')setView(undefined)
    else if(action==='full')setView({id:step.id,above:entry.first-start,below:end-entry.last})
    else setView({id:step.id,above:entry.first-first+(action==='above'?moreAbove:0),
      below:last-entry.last+(action==='below'?moreBelow:0)})
  }
  function focusLine(){
    const scroll=pane.current
    const target=scroll?.querySelector<HTMLElement>('[aria-current="step"]')
    if(!scroll||!target)return
    scroll.scrollTop=target.offsetTop-(scroll.clientHeight-target.offsetHeight)/2
  }
  useLayoutEffect(()=>{
    const scroll=pane.current
    if(!scroll)return
    const measure=()=>setOverflow(scroll.scrollHeight>scroll.clientHeight+1)
    measure()
    const observer=new ResizeObserver(measure)
    observer.observe(scroll)
    observer.observe(scroll.querySelector('pre')!)
    return ()=>observer.disconnect()
  },[first,last])
  useLayoutEffect(()=>{
    const panel=box.current?.closest<HTMLElement>('.bc-panel')
    const scroll=pane.current
    if(!panel||!scroll)return
    const action=pending.current
    pending.current=null
    if(action){
      // Keep the newly revealed end visible, including after repeated clicks.
      scroll.scrollTop=action==='below'?scroll.scrollHeight:0
      if(document.activeElement===document.body)mode.current?.focus({preventScroll:true})
    }else{
      focusLine()
      if(shown.current&&!panel.contains(document.activeElement))return
      shown.current=true
    }
    const rect=panel.getBoundingClientRect()
    const target=rect.height>window.innerHeight-48 ? box.current : panel
    if(rect.bottom>window.innerHeight-8||rect.top<0)target?.scrollIntoView({block:'nearest'})
  },[step.id,lo,hi,first,last])
  function more(side:'above'|'below',count:number){
    if(!count)return null
    const description=count+(count===1?' line ':' lines ')+side
    return <button type="button" className="bc-more" data-side={side} onClick={()=>change(side)}
      aria-controls={codeId}>
      <Icon name="down" size={14}/><span>Show {description}</span>
    </button>
  }
  return <div ref={box} className="bc-excerpt">
    <div className="bc-source">
      <code>{fn}()</code>
      <button type="button" ref={mode} className="bc-scope" aria-controls={codeId} aria-expanded={full}
        title={full?'Return to the highlighted excerpt':'Read the full '+kind+' · lines '+start+'–'+end}
        onClick={()=>change(full?'excerpt':'full')}>
        <Icon name={full?'minus':'plus'} size={13}/>{full?'Excerpt':'Full '+kind}
      </button>
      <a href={root+'impl/shrincs.py#'+line} rel="noreferrer" target="_blank"
        aria-label={'Open '+fn+' in shrincs.py at '+line+' on GitHub'}>
        <span>shrincs.py</span>{label}<Icon name="external" size={12}/>
      </a>
    </div>
    <div className="bc-window" ref={pane} tabIndex={overflow?0:undefined} role="group"
      aria-label={fn+', lines '+first+' through '+last}>
      {more('above',moreAbove)}
      <pre className="bc-lines" id={codeId}><code>{lines.slice(first,last+1).map((s,index)=>{
        const n=first+index
        return <span className="bc-line" data-focus={n>=lo&&n<=hi} aria-current={n===lo?'step':undefined} data-row={n} key={n}>{n===lo?messageLine(s,step.shaCall):s}{n<last?'\n':''}</span>
      })}</code></pre>
      {more('below',moreBelow)}
    </div>
    {(overflow||(changed&&!full))&&<div className="bc-return">
      {overflow&&<button type="button" onClick={focusLine} aria-controls={codeId}>Go to {label}</button>}
      {changed&&!full&&<button type="button" onClick={()=>change('excerpt')}>Reset excerpt</button>}
    </div>}
    <div className="bc-bottom">
      {step.example&&<div className="bc-example" aria-live="polite"><span>Example</span><code>{step.example}</code></div>}
      <a className="bc-draft" href={root+'SHRINCS.md#'+(method?'adrs-payloads':fn.toLowerCase())}
        rel="noreferrer" target="_blank" title={'SHRINCS draft · revision '+revision.slice(0,8)}>
        BIP 363 · v0.2.0 <Icon name="external" size={12}/>
      </a>
    </div>
  </div>
}
