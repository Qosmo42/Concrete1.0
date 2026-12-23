import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { families, familyLink, functions, groups, isRoleInput, type FunctionName } from './hashFamilies.ts'
import { Icon } from './Icons.tsx'
import './functionFamilies.css'

// On the ADRS page each choice moves the real diagram. In a different
// lesson comparison is local. Only the explicit example link changes page.
type MapProps = {name:FunctionName, choose?:(name:FunctionName)=>void}

// Use the same spelling and typeface as the equation for input names.
function terms(copy:string) {
  return copy.split(/\b(ADRS|sk_seed|sk_prf|opt_rand|inner|0xff|M|R)\b/).map((part,i)=>
    i%2 ? <code key={i}>{part}</code> : part)
}

function Summary({name}:{name:FunctionName}) {
  const entry=functions[name]
  const family=families[entry.family]
  return <div>
    <div className="fn-head">
      <strong><code>{name}</code> {entry.purpose}</strong>
      <span>{family.who} · {family.bytes} bytes</span>
    </div>
    <p>{terms(entry.explanation)}</p>
  </div>
}

export function FunctionFamilies({name,choose}:MapProps) {
  const [preview,select]=useState<FunctionName>()
  const current=choose ? name : preview ?? name
  const paired=current!==name
  return <section className="fn-map" aria-label="Three function families">
    <div className="fn-summary" data-paired={paired} aria-live="polite" aria-atomic="true">
      <Summary name={name}/>
      {paired&&<Summary name={current}/>}
    </div>
    <div className="fn-tree">
      <div className="fn-root"><code>SHA-256</code><small>Base hash</small></div>
      <div className="fn-rows">
        {groups.map(group=><div key={group.id} className="fn-row" data-selected={group.id===functions[current].family}>
          <div className="fn-about"><strong>{group.title}</strong><span>{terms(group.clue)}</span></div>
          <div className="fn-list" role="group" aria-label={group.title}>
            {group.members.map(f=><button key={f} type="button"
              aria-pressed={f===current} data-original={paired&&f===name} title={functions[f].purpose}
              onClick={()=>choose ? choose(f) : select(f)}>{f}</button>)}
          </div>
        </div>)}
      </div>
    </div>
    <div className="fn-foot">
      {paired
        ? <button type="button" onClick={()=>select(undefined)}><Icon name="left" size={13}/>Back to {name}</button>
        : <span><code>sf</code> stateful · <code>sl</code> stateless</span>}
      {choose ? <span>Choose a function to update the diagram.</span>
        : <a href={familyLink(current)}>Explore {current} in ADRS &amp; hashes <Icon name="right" size={14}/></a>}
    </div>
  </section>
}

// Keep the FORS digest's three equations together above the comparison.
export function useMessageFamily(name:FunctionName) {
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const [selected,set]=useState<FunctionName>()
  const open=selected===name
  const close=()=>set(undefined)
  function toggle(){
    if(open)return close()
    set(name)
    requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'nearest'}))
  }
  function escape(e:KeyboardEvent){
    if(!open||e.key!=='Escape')return
    e.preventDefault()
    e.stopPropagation()
    trigger.current?.focus({preventScroll:true})
    close()
  }
  return {
    open,close,
    highlight:(term:string)=>open&&isRoleInput(name,term)||undefined,
    trigger:<button ref={trigger} type="button" className="fn-symbol"
      aria-expanded={open} aria-controls={id} onClick={toggle} onKeyDown={escape}
      title={'Compare '+name+' with other functions · '+families[functions[name].family].label}>
      {name}
    </button>,
    panel:<div id={id} hidden={!open} onKeyDown={escape}>
      {open && <FunctionFamilies name={name} key={name}/>}
    </div>,
  }
}
