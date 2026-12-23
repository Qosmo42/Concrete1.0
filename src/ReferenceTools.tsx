import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { BipSource } from './BipCode.tsx'
import { FunctionFamilies } from './FunctionFamilies.tsx'
import { Icon } from './Icons.tsx'
import type { CodeStep } from './bipSteps.ts'
import type { FunctionName } from './hashFamilies.ts'
import './formula.css'
import './referenceTools.css'

const labels={bytes:'Bytes',code:'BIP code',functions:'Compare functions'}
type Page=keyof typeof labels

// Keep the selected view as the reader follows the diagram. A field whose
// bytes are already visible only needs the source view.
export function useReference(pause:()=>void,hasBytes=true,family?:FunctionName){
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const origin=useRef<HTMLButtonElement|null>(null)
  const content=useRef<HTMLDivElement>(null)
  const [selected,setSelected]=useState<Page>()
  const pages:Page[]=['code']
  if(hasBytes)pages.unshift('bytes')
  if(family)pages.push('functions')
  const page=selected&&pages.includes(selected)?selected:undefined
  function show(next?:Page,opener?:HTMLButtonElement){
    pause()
    if(!page||opener)origin.current=opener??null
    setSelected(next)
    if(!next)return
    const keyboard=opener?.matches(':focus-visible')
    requestAnimationFrame(()=>{
      const panel=content.current
      if(!panel||panel.hidden)return
      // Keyboard readers can enter the reference directly from the formula.
      if(keyboard){
        const tab=panel.querySelector<HTMLElement>('[role=tab][aria-selected=true]')
        const target=tab??panel.querySelector<HTMLElement>('.ref-view')
        target?.focus({preventScroll:true})
      }
      // BipExcerpt reveals itself after its lazy source file has loaded.
      if(next==='code')return
      // Reveal the top of a long excerpt without losing the equation above.
      const {top,height}=panel.getBoundingClientRect()
      const offset=top+Math.min(height,innerHeight*.47)+16-innerHeight
      if(offset>0)window.scrollBy({top:offset})
    })
  }
  function escape(e:KeyboardEvent){
    if(e.key!=='Escape'||!page||e.defaultPrevented)return
    e.preventDefault()
    e.stopPropagation()
    setSelected(undefined)
    const target=origin.current?.isConnected?origin.current:trigger.current
    target?.focus({preventScroll:true})
  }
  return {page,pages,show,escape,trigger,content,id,family}
}

type Props={
  reference:ReturnType<typeof useReference>, steps:CodeStep[], bytes?:ReactNode, children?:ReactNode, navigation:ReactNode
}

export function ReferenceTools({reference,steps,bytes,children,navigation}:Props){
  const {page,pages,show,trigger,content,id,family}=reference
  const multiple=pages.length>1
  function navigate(e:KeyboardEvent){
    if(!page||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return
    const i=pages.indexOf(page)
    const next={Home:0,End:pages.length-1,ArrowLeft:(i+pages.length-1)%pages.length,ArrowRight:(i+1)%pages.length}[e.key]
    if(next===undefined)return
    e.preventDefault()
    e.stopPropagation()
    show(pages[next])
    document.getElementById(id+'-'+pages[next])?.focus({preventScroll:true})
  }
  return <>
    <div className="kf-more">
      {children&&<div className="ref-actions">{children}</div>}
      <button ref={trigger} type="button" className="ref-trigger" aria-expanded={!!page} aria-controls={id}
        title={pages.map(p=>labels[p]).join(' · ')} onClick={e=>show(page?undefined:pages[0],e.currentTarget)}>
        <Icon name="book" size={16}/>{multiple?'Reference':'BIP code'}<Icon name="down" size={13}/>
      </button>
      {navigation}
    </div>
    <div id={id} className="ref-content" ref={content} hidden={!page}>
      {page&&<>
        {multiple&&<div role="tablist" aria-label="Calculation reference" className="ref-tabs" onKeyDown={navigate}>
          {pages.map(p=><button key={p} type="button" role="tab" id={id+'-'+p} aria-controls={id+'-panel'}
            tabIndex={page===p?0:-1} aria-selected={page===p} onClick={()=>show(p)}>{labels[p]}</button>)}
        </div>}
        <div id={id+'-panel'} role={multiple?'tabpanel':undefined} aria-labelledby={multiple?id+'-'+page:undefined}
          tabIndex={multiple?0:-1} className="ref-view">
          {page==='bytes'&&bytes}
          {page==='code'&&<BipSource steps={steps} reveal/>}
          {page==='functions'&&family&&<FunctionFamilies name={family} key={family}/>}
        </div>
      </>}
    </div>
  </>
}
