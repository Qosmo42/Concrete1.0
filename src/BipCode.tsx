import { CalculationTools, useCalculationChoice } from './Calculation.tsx'
import { createPortal } from 'react-dom'
import { lazy, Suspense, useContext, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useCodeSteps } from './CodeScope.tsx'
import { Icon } from './Icons.tsx'
import type { CodeStep } from './bipSteps.ts'
import './bipCode.css'

// Fetch the local text chunk only when the reader opens a source view.
const Excerpt=lazy(()=>import('./BipExcerpt.tsx'))

type Props={steps:CodeStep[],pause?:()=>void}
export function BipSource({steps:choices,id,reveal=false,onEscape}:{
  steps:CodeStep[],id?:string,reveal?:boolean,onEscape?:(e:KeyboardEvent)=>void
}){
  const steps=useCodeSteps(choices)
  const [tab,pick]=useState<{group:string,index:number}>()
  const group=steps.map(s=>s.id+':'+s.label).join('/')
  const index=tab?.group===group?tab.index:0
  function navigateSource(e:KeyboardEvent){
    // Scrolling source with arrows or Home/End must never move the diagram.
    if(e.key==='Escape')return onEscape?.(e)
    e.stopPropagation()
  }
  return <section id={id} className="bc-panel" aria-label="BIP 363 reference code" onKeyDown={navigateSource}>
      {steps.length>1&&<div className="bc-choices" role="group" aria-label="Steps in the reference code">
        {steps.map((item,i)=><button key={i} type="button" aria-pressed={i===index}
          onClick={()=>pick({group,index:i})}>{item.label}</button>)}
      </div>}
      <Suspense fallback={<span className="bc-loading">Opening source…</span>}>
        <Excerpt step={steps[index]} reveal={reveal}/>
      </Suspense>
    </section>
}

export function BipCode({steps,pause}:Props){
  const tools=useContext(CalculationTools)
  const [open,show]=useCalculationChoice('source',false)
  const requested=useRef(false)
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  function toggle(){
    if(!open)pause?.()
    requested.current=!open
    show(!open)
  }
  function escape(e:KeyboardEvent){
    if(open&&e.key==='Escape'){
      e.preventDefault()
      e.stopPropagation()
      show(false)
      trigger.current?.focus()
    }
  }
  if(tools && (!tools.toolbar || !tools.columns))return null
  const panel=<BipSource id={id} steps={steps} reveal={requested.current} onEscape={escape}/>
  const button=<button ref={trigger} className="bc-trigger" type="button" onClick={toggle} onKeyDown={escape}
      aria-expanded={open} aria-controls={open?id:undefined}>
      <svg viewBox="0 0 20 16" width="17" height="15" aria-hidden="true">
        <path d="m5.1 4-4 4 4 4M14.9 4l4 4-4 4M12.3 1.5l-4.6 13"/>
      </svg>
      BIP code <Icon name="down" size={13}/>
    </button>
  return <>
    {tools?.toolbar?createPortal(button,tools.toolbar):button}
    {open&&(tools?.columns?createPortal(panel,tools.columns):panel)}
  </>
}
