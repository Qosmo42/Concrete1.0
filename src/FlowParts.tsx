import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Icon } from './Icons.tsx'
import { ReferenceTools, useReference } from './ReferenceTools.tsx'
import { isRoleInput } from './hashFamilies.ts'
import { byteSize } from './signing.ts'
import { bindingTerm, diagramAction, type Binding, type OpenDiagram } from './flowDetail.ts'
import type { FlowFormula, FlowTerm } from './signingTerms.ts'

export function previewNode<T extends string>(preview:((id?:T)=>void)|undefined,id:T){
  if(!preview)return
  return {
    onPointerMove:(e:React.PointerEvent)=>{if(e.pointerType==='mouse')preview(id)},
    onPointerLeave:()=>preview(),
    onFocus:(e:React.FocusEvent)=>{if(e.target.matches(':focus-visible'))preview(id)},
    onBlur:()=>preview()
  }
}

// The full heading opens an available diagram. In the single-column layout
// these headings switch stages, with a labeled action below the visible stage.
export function FlowHeading({index,active,title,short,select,open,verify}:{
  index:number, active:boolean, title:string, short:string, select:()=>void, open:OpenDiagram, verify?:boolean
}){
  const diagram=diagramAction(index,active,verify)
  const name=index+1+' '+title
  const number=<span>{index+1}</span>
  return <div className="sn-stage-title" style={{gridColumn:index+1}}>
    <button type="button" className={diagram?'kf-heading sn-stage-tab':'kf-heading'} aria-current={active?'step':undefined}
      aria-controls={'sn-stage-'+index} aria-label={name} onClick={event=>{
        const overview=event.currentTarget.closest('.sn-diagram')
        select()
        // A new stage may add an action below it. Show just enough of the
        // diagram to reach it without scrolling past the stage tabs.
        requestAnimationFrame(()=>overview?.scrollIntoView({block:'nearest'}))
      }}>
      {number}<b>{title}</b><small>{short}</small>
    </button>
    {diagram&&<button type="button" className="kf-heading sn-stage-open" aria-current={active?'step':undefined}
      aria-label={name} aria-description={diagram.label} title={diagram.label} onClick={()=>open(diagram.start)}>
      {number}<b>{title}</b><Icon name="expand" size={15}/>
    </button>}
  </div>
}

// The phone layout shows a single column. Place its action after the nodes
// in both reading order and keyboard order, leaving the four tabs together.
export function MobileDiagramButton({stage,verify,open}:{stage:number,verify?:boolean,open:OpenDiagram}){
  const diagram=diagramAction(stage,true,verify)
  if(!diagram)return null
  return <button className="sn-mobile-open" type="button" onClick={()=>open()}>
    <Icon name="expand" size={16}/>{diagram.label}
  </button>
}

// Each column is one actual byte, with its high bit at the top.
export function HashPrint({value}:{value:string}){
  const width=value.length/2
  const paths=['','']
  for(let x=0;x<width;x++){
    const byte=parseInt(value.slice(x*2,x*2+2),16)
    for(let y=0;y<8;y++)paths[(byte>>(7-y))&1]+='M'+x+' '+y+'h.75v.75h-.75Z'
  }
  return <svg viewBox={'0 0 '+width+' 8'} preserveAspectRatio={width===1?"none":undefined} aria-hidden="true" className="sn-print">
    <path d={paths[0]}/><path d={paths[1]}/>
  </svg>
}

export function Hex({value}:{value:string}){
  return <code>{value?value.match(/.{1,8}/g)?.join(' '):'Empty'}</code>
}
function Bytes({values}:{values:{name:string,bytes:string}[]}){
  return <div className="sn-bytes" role="group" aria-label="Teaching values in hexadecimal">
    {values.map(({name,bytes},i)=><div key={i}>
      <span>{name}</span><small>{byteSize(bytes.length/2)}</small><Hex value={bytes}/>
    </div>)}
  </div>
}

// Tab enters a strip once. Arrow keys move within it and Enter selects
// the focused value, even when the strip wraps to a second line.
export function withinStrip(e:KeyboardEvent<HTMLDivElement>){
  if(e.metaKey||e.altKey||e.ctrlKey||e.shiftKey||!(e.target instanceof HTMLButtonElement))return
  const row=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
  const i=row.indexOf(e.target)
  const n={Home:0,End:row.length-1,ArrowRight:i+1,ArrowLeft:i-1}[e.key]
  if(n===undefined||i<0)return
  e.preventDefault()
  row[Math.max(0,Math.min(row.length-1,n))]?.focus()
}

type Props<T extends string>={
  title:string, formula:FlowFormula<T>, selection:string, playing:boolean, pause:()=>void,
  preview:(id?:T)=>void, navigation:ReactNode, actions:(part:FlowTerm<T>)=>ReactNode,
  binding?:Binding, tools:ReactNode, bytes?:ReactNode|false, children:ReactNode
}

// Keep both sides of the same signature on one interaction model. The lesson
// owns the proof and navigation. This panel only exposes the selected inputs.
export function FlowReadout<T extends string>({title,formula,selection:key,playing,pause,preview,
  navigation,actions,tools,bytes,children,binding}:Props<T>){
  const reference=useReference(pause,bytes!==false,formula.family)
  const comparing=reference.page==='functions'
  const [chosen,setChosen]=useState<{key:string,index:number}>()
  // Selecting a segment of M and selecting the matching equation operand
  // are two ways of inspecting the same bytes.
  const at=binding?formula.equation.findIndex(p=>typeof p!=='string'&&bindingTerm(p.name)===binding.term):
    chosen?.key===key?chosen.index:-1
  function select(choice?:{key:string,index:number}){
    if(!binding)return setChosen(choice)
    const term=choice&&formula.equation[choice.index]
    binding.select(term&&typeof term!=='string'?bindingTerm(term.name):undefined)
  }
  const active=formula.equation[at]
  const part=typeof active==='string'?undefined:active
  const panel=useRef<HTMLDivElement>(null)
  function toggle(i:number){
    if(comparing)reference.show()
    else pause()
    const deselect=i===at&&!comparing
    select(deselect?undefined:{key,index:i})
    if(!deselect)requestAnimationFrame(()=>panel.current?.querySelector('.sn-argument')?.scrollIntoView({block:'nearest'}))
  }
  function operand(p:FlowTerm<T>,i:number){
    return <button type="button" aria-pressed={i===at&&!comparing} onClick={()=>toggle(i)} title={p.label}
      data-key-term={comparing&&formula.family&&isRoleInput(formula.family,p.name)||undefined}
      {...p.node?previewNode(preview,p.node):{}}>{p.name}</button>
  }
  function literal(text:string,i:number){
    // For nested calls such as base_2b(H_grind(...)), link the hash itself.
    const call=i===0&&text.match(/^(base_2b\()?([\w-]+)(?=\()/)
    if(!call)return <span key={i}>{text}</span>
    const [prefix,outer,name]=call
    const compare=name===formula.family?'compare functions':'compare '+formula.family+' with other functions'
    return <span key={i}>{outer}{formula.family
      ?<button type="button" className="sn-function" aria-expanded={comparing} aria-controls={reference.id}
        title={'Compare '+formula.family+' with other functions'} aria-label={name+', '+compare}
        onClick={e=>reference.show(comparing?undefined:'functions',e.currentTarget)}>{name}</button>
      :<strong>{name}</strong>}{text.slice(prefix.length)}</span>
  }
  function expression(){
    // Keep a trailing comma, slice or closing parenthesis with its operand
    // when an equation wraps. Preserve the original indices for selection.
    const pieces:ReactNode[]=[]
    for(let i=0;i<formula.equation.length;i++){
      const piece=formula.equation[i],next=formula.equation[i+1]
      if(typeof piece==='string')pieces.push(literal(piece,i))
      else {
        const suffix=typeof next==='string'&&/^[,)\[]/.test(next)?next:''
        pieces.push(<span key={i} className="sn-term">{operand(piece,i)}{suffix}</span>)
        if(suffix)i++
      }
    }
    return pieces
  }
  return <section className="kf-readout sn-readout" id="sn-calculation" aria-label={title+" calculation"}
    onKeyDown={e=>{
      if(e.key!=='Escape'||e.defaultPrevented)return
      if(part&&!comparing&&(!reference.page||panel.current?.contains(e.target as Node))){
        select(undefined)
        preview()
        e.preventDefault()
      }else reference.escape(e)
    }}>
    <div ref={panel} className="kf-meaning" tabIndex={-1}>
      <div className="kf-equation sn-equation">
        <b>{formula.lhs}</b><span className="kf-equal">=</span>
        {expression()}
      </div>
      {part&&!comparing?<div className="sn-argument" role="status">
        <span><b>{part.label}</b> {part.why}</span>
        {!!part.bytes&&part.bytes.length<=136&&<Hex value={part.bytes}/>}
        {actions(part)}
      </div>:<p aria-live={playing?'off':'polite'} aria-atomic="true">{formula.note}</p>}
    </div>
    {children}
    <ReferenceTools reference={reference} steps={formula.steps}
      bytes={bytes??<Bytes values={formula.values}/>}
      navigation={<div className="sn-nav" role="group" aria-label={title+" steps"}>{navigation}</div>}>
      {tools}
    </ReferenceTools>
  </section>
}
