import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { Binding, MessageStep } from './flowDetail.ts'
import { useBlockTracing } from './BlockFocus.tsx'
import { useScene } from './DiagramPlayer.tsx'
import { Icon } from './Icons.tsx'
import { LEAVES, decodeHex } from './merkle.ts'
import { splitDigest, type Destination } from './digest.ts'
import { visit, type Location } from './hashLesson.ts'
import { difference, type Mapping } from './messageTrace.ts'
import type { MessageExperiment } from './useMessageExperiment.ts'
import './messageGraph.css'

type Jump=(at:Location,operand?:number|'context'|'counter'|null)=>void
type Props={at:Location,go:Jump,lab:MessageExperiment,context:boolean}
const each=(n:number)=>Array.from({length:n},(_,i)=>i)

function Dice(){
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none">
    <g transform="rotate(-12 10 10)"><rect x="2" y="2" width="16" height="16" rx="4" stroke="currentColor" strokeWidth="1.5"/>
      {[5.8,10,14.2].map(x=><circle key={x} cx={x} cy={x} r="1.34" fill="currentColor"/>)}</g>
  </svg>
}
export function MessageControls({at,lab,go,context}:Props){
  const {sf,resettable,draft}=lab
  const [firstLeaf]=useState(at.slot)
  function reset(){
    if(sf&&at.slot!==firstLeaf)go({...at,slot:firstLeaf})
    lab.reset()
  }
  function randomness(fresh:boolean){
    if(context)go({...at,node:'randomizer'},null)
    lab.randomness(fresh)
  }
  const leaf=(slot:number)=>go({...at,slot},context?null:undefined)
  return <div className="mf-controls">
    <div className="mf-path">
      <div data-clear-trace className="ah-segments" role="group" aria-label="Signing path">
        {(['message-sf','message-sl'] as const).map(scene=><button key={scene} aria-pressed={at.scene===scene}
          onClick={()=>{
            if(at.scene!==scene)go({...visit(scene,at),node:at.node==='grind'?'digest':at.node},context?'context':null)
          }}>{scene==='message-sf'?'Stateful':'Stateless'}</button>)}
      </div>
      {sf?<div className="ah-changer mf-leaf">
        <button aria-label="Previous FXMSS leaf" disabled={at.slot===0} onClick={()=>leaf(at.slot-1)}><Icon name="left" size={15}/></button>
        <label className="ah-select">FXMSS leaf {at.slot} <Icon name="down" size={14}/>
          <select aria-label="Choose FXMSS leaf" value={at.slot} onChange={e=>leaf(Number(e.target.value))}>
            {each(LEAVES).map(i=><option key={i} value={i}>Leaf {i}</option>)}
          </select>
        </label>
        <button aria-label="Next FXMSS leaf" disabled={at.slot===LEAVES-1} onClick={()=>leaf(at.slot+1)}><Icon name="right" size={15}/></button>
      </div>:<div className="mf-random">
        {draft.random&&<button onClick={()=>randomness(false)}>Use pk_seed</button>}
        <button title="Draw 16 fresh bytes for opt_rand" onClick={()=>randomness(true)}>
          <Dice/>{draft.random?'Draw again':'Fresh randomness'}
        </button>
      </div>}
    </div>
    {(resettable||sf&&at.slot!==firstLeaf)&&<button data-clear-trace className="mf-reset" onClick={reset} aria-label="Reset" title="Restore the sample inputs for this path"><Icon name="replay" size={15}/>Reset</button>}
  </div>
}

function MessageInput({lab,style}:{lab:MessageExperiment,style:CSSProperties}){
  const {canFlip,beforeFlip,draft}=lab
  return <div className="mf-place mf-text" style={style}>
    <div className="mf-input-label">
      <label htmlFor="mf-input">Message</label>
      <button disabled={!canFlip} onClick={lab.flipText} title="Change one bit of the UTF-8 message">
        {beforeFlip!==undefined?'Undo bit flip':'Flip one bit'}
      </button>
    </div>
    <label className="mf-edit">
      <input id="mf-input" aria-label="Message text" dir="auto" value={draft.text} maxLength={64}
        autoComplete="off" placeholder="Empty" spellCheck={false} onChange={e=>lab.message(e.target.value)}/>
      <svg width="15" height="15" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M3 13.5L14 2.5Q15 1.5 16 2.5L17.5 4Q18.5 5 17.5 6L6.5 17 2 18Z M12 4.5L15.5 8"/>
      </svg>
    </label>
  </div>
}

// Read each byte from top to bottom, most significant bit first. Keep the
// same ordering in the diagram, the byte strip and the bit editor.
export function BytePattern({value,bit,focus,against}:{value:string,bit?:number,focus?:number,against?:string}){
  const bytes=decodeHex(value)
  // The optional difference view shows the XOR mask. Neither the raw
  // bytes below the diagram nor the input to the next hash changes.
  if(against)decodeHex(against).forEach((previous,i)=>{bytes[i]^=previous})
  const paths=['','']
  for(const [i,byte] of bytes.entries()){
    for(let j=0;j<8;j++) {
      if(i*8+j===bit)continue
      paths[byte>>(7-j)&1]+='M'+i+' '+j+'h.77v.77h-.77Z'
    }
  }
  return <svg className="mf-bits" viewBox={'0 0 '+(bytes.length-.23)+' 7.77'} aria-hidden="true">
    <path d={paths[0]}/><path d={paths[1]}/>
    {focus!==undefined&&<rect className="mf-byte" x={focus-.1} y="-.24" width=".98" height="8.24" rx=".1"/>}
    {bit!==undefined&&<rect className="mf-flipped" x={Math.floor(bit/8)-.3} y={bit%8-.3} width="1.35" height="1.35" rx=".15"/>}
  </svg>
}

export function PositionBars({positions,pair,chain}:{positions:number[],pair?:number,chain?:number}){
  return <svg className="mf-bars" data-pair={pair!==undefined||chain!==undefined} aria-hidden="true" viewBox="0 0 128 36" preserveAspectRatio="none">
    {positions.map((p,i)=><g key={i} data-match={chain===undefined?Math.floor(i/2)===pair:i===chain}>
      <title>Chain {i} · position {p}</title>
      <rect x={i*4} y="1" width="3" height="34" rx=".9"/>
      <rect x={i*4} y={33-2.1*p} width="3" height={2+2.1*p} rx=".9"/>
    </g>)}
  </svg>
}

function Positions({mapping,inspect,active,pair,verify=false}:{
  mapping:Counters,inspect:()=>void,active:boolean,pair?:number,verify?:boolean
}){
  const {positions,sum}=mapping
  return <button className="mf-stage" aria-pressed={active} title={verify?'Check the received counter':'Explore WOTS+C grinding'} aria-label={'H_grind · 32 WOTS+C positions · sum '+sum+(sum===240?'':' · target 240')} onClick={inspect}>
      <span className="mf-picture">
        <b>WOTS+C <Icon name="inspect" size={12}/></b>
        <PositionBars positions={positions} pair={pair}/>
      </span>
      <span>{sum===240?<>32 positions <i>·</i> Σ 240</>:<span data-wrong="true">Σ {sum} ≠ 240</span>}</span>
    </button>
}

function Counter({mapping,change,edited,style}:{
  mapping:Mapping,change:(n?:number)=>void,edited:boolean,style:CSSProperties
}){
  const {counter:n,match}=mapping
  const tryAt=(next:number)=>change(next===match?undefined:next)
  return <div className="mf-place mf-counter" style={style}>
    <span>{edited?'Fixed counter':'Counter'}</span>
    <div>{edited?<code><small>Fixed </small>{n}</code>:<>
      <button disabled={!n} title="Try the previous counter" aria-label="Previous WOTS+C counter" onClick={()=>tryAt(n-1)}><Icon name="left" size={14}/></button>
      <button aria-label={'Counter '+n+(n!==match?' ↺':'')} title={n===match?'Inspect this counter':'Return to the first match'} onClick={()=>tryAt(match)}><small>Counter </small>{n}{n!==match?' ↺':''}</button>
      <button disabled={n===65535} title="Try the next counter" aria-label="Next WOTS+C counter" onClick={()=>tryAt(n+1)}><Icon name="right" size={14}/></button>
    </>}</div>
  </div>
}

function Indices({digest,split,short}:{digest:string,short:boolean,split:(to:Destination)=>void}){
  const data=splitDigest(decodeHex(digest))
  return <div className="mf-indices">
    <button onClick={()=>split({kind:'fors',index:0})} aria-label="Split digest into ten FORS leaves">
      <svg aria-hidden="true" viewBox="0 0 118 22">
        {data.leaves.map(({value},i)=><g key={i} transform={'translate('+12*i+' 0)'}>
          <path d="M5 3L.4 18H9.6Z"/><circle cx="5" cy="3" r="1.65"/>
          <rect x={value/8192*9.2-1} y="16.5" width="3" height="3" rx=".45"/>
        </g>)}
      </svg>
      <span>{short?'FORS':'10 FORS leaves'} <Icon name="right" size={13}/></span>
    </button>
    <button onClick={()=>split({kind:'layer',index:0})} aria-label="See the hypertree address">
      <svg aria-hidden="true" viewBox="0 0 118 22">
        {data.layers.map(({value},i)=><g key={i} transform={'translate('+24*i+' 0)'}>
          <path d="M11 3L.6 18H21.4Z"/><circle cx="11" cy="3" r="1.65"/>
          <rect x={value/512*20.8-1} y="16.5" width="3.3" height="3.3" rx=".45"/>
        </g>)}
      </svg>
      <span>Hypertree <Icon name="right" size={13}/></span>
    </button>
  </div>
}

// The message and R each fork. Rounded elbows keep the two uses of R
// visible without ever running a line under another hash's label.
type Point=[number,number]
function route(points:Point[]) {
  let path='M'+points[0].join(' ')
  for(let i=1;i<points.length-1;i++){
    const [x,y]=points[i],prev=points[i-1],next=points[i+1]
    const r=Math.min(24,Math.hypot(prev[0]-x,prev[1]-y)/2,Math.hypot(next[0]-x,next[1]-y)/2)
    const near=([u,v]:Point)=>(x+r*Math.sign(u-x))+' '+(y+r*Math.sign(v-y))
    path+=' L'+near(prev)+' Q'+x+' '+y+' '+near(next)
  }
  return path+' L'+points.at(-1)!.join(' ')
}

// The signature packet belongs to the R inspector. Keep the signing value
// in the main path, even when the reader changes a received bit.
export function SignatureR({lab}:{lab:MessageExperiment}){
  const {trace:{edit,inputs,values},byte,changeR,sf}=lab
  const edited=edit.bit!==undefined
  return <button className="mf-signature" data-edited={edited}
    aria-label={edited?'Restore original R':'Flip bit '+8*byte+' of R in the signature'}
    onClick={()=>changeR(edited?undefined:8*byte)}>
    <span className="mf-packet" aria-hidden="true">
      <small>{sf?inputs.address.slice(0,2):'ff'}</small>
      <BytePattern value={values.R} bit={edit.bit} focus={byte}/>
      <small>…</small>
    </span>
    {edited?<><Icon name="replay" size={14}/>Restore R</>:'Flip bit '+8*byte}
  </button>
}

type Port='M'|'R'|'inner'|'digest'
type DiagramProps=Props&{
  split:(to:Destination)=>void
  grind:()=>void
  selectedTerm?:string
  comparing:boolean
  cue?:string
}

// Both SHA-256 calls live in one column. The same output feeds the
// next step horizontally on a laptop and vertically on a phone.
function layout(w:number,h:number){
  const vertical=w<672
  const mid=Math.round(w*.705)
  const chart=Math.round(Math.min(142,w*(vertical?.31:.146)))
  const box=chart+20, height=Math.round(chart/4)+36
  const gap=box/2+5, above=height/2+5
  const start=Math.round(h*.319)
  const upper=start+50
  const lower=h-83
  const center=Math.round((upper+lower)/2)
  const pt=(fraction:number,y:number,mobileY:number):Point=>vertical?
    [mid,Math.round(h*mobileY)]:[Math.round(w*fraction),y]
  const raw=pt(.116,center,.215),prf=pt(.361,center,.389)
  const inner=pt(.63,upper,.562),digest=pt(.63,lower,.734)
  const last=pt(.884,center,.904)
  const input:Point=[raw[0],vertical?61:start+28]
  const counter:Point=vertical?[0,last[1]+40]:[last[0],input[1]]
  const xm=vertical?Math.min(w-15,mid+gap+22):Math.round((raw[0]+prf[0])/2)
  const xr=vertical?Math.max(w*.43,mid-gap-21):Math.round((prf[0]+inner[0])/2)
  const mTag:Point=vertical?[xm,prf[1]]:[prf[0],start-5]
  const rTag:Point=vertical?[xr,(inner[1]+digest[1])/2]:[prf[0],lower+30]
  const fork=Math.min(64,.146*w)
  const header=([left,top]:Point):CSSProperties=>vertical?
    {left:0,top,width:'41%'}:{left,top:0,width:'23%'}
  const area=([left,top]:Point,width=box):CSSProperties=>({left,top,width})
  return {vertical,chart,box,height,gap,above,input,counter,raw,prf,inner,digest,last,xm,xr,mTag,rTag,fork,header,area}
}

// The message lab can change inputs. The two walkthroughs follow a fixed
// example, including the verifier's received bytes and any one-bit edit.
type MessageValues=Record<'bound'|'R'|'inner'|'digest',string>
type Counters=Pick<Mapping,'positions'|'sum'|'counter'>
type SharedProps={
  inputs:MessageValues, mapping?:Counters, context:boolean, node:Location['node'],
  grind:()=>void, split:(to:Destination)=>void
}
type Source={lab:MessageExperiment,editor:DiagramProps,walk?:never}|
  {walk:{verify:boolean,text:string,binding:Binding,select:(step:MessageStep)=>void,locateR:()=>void},lab?:never,editor?:never}

export function MessageGraph(props:DiagramProps){
  const {lab,at,context,grind,split}=props
  return <MessageCanvas {...{lab,editor:props,node:at.node,context,grind,split}}
    inputs={lab.trace.inputs} mapping={lab.trace.mapping}/>
}

export function MessageWalk({step,inputs,mapping,proceed,...walk}:{
  step:MessageStep,inputs:MessageValues,mapping?:Counters,proceed:(to?:Destination)=>void
} & NonNullable<Source['walk']>){
  const node=step==='bound'||step==='R'?'randomizer':step
  return <MessageCanvas {...{walk,inputs,mapping,node}} context={step==='bound'}
    grind={()=>proceed()} split={proceed}/>
}

function MessageCanvas({inputs,mapping,context,node,grind,split,editor,lab,walk}:SharedProps&Source){
  const {ref,width:w,height:h}=useScene()
  const {selectedTerm,cue,comparing}=editor??{}
  const {values=inputs,reference=inputs,edit}=lab?.trace??{}
  const sf=lab?.sf??!!mapping
  const verify=walk?.verify
  const calculation=walk?'sn-calculation':'ah-ingredient'
  const [over,point]=useState<Port|number>()
  const tracing=useBlockTracing()
  const hover=tracing?undefined:over
  const different=values.digest!==reference.digest
  const [isolate,setIsolate]=useState(false)
  useEffect(()=>{if(!different)setIsolate(false)},[different])
  const compare=isolate&&different?reference:undefined
  const {vertical,chart,box,height,gap,above,input,counter,raw,prf,inner,digest,last,xm,xr,mTag,rTag,fork,header,area}=layout(w,h)
  const edited=edit?.bit!==undefined
  const activeStage=context?1:node==='randomizer'?2:node==='grind'?4:3
  // The inner hash reads M and R. The outer hash reads R again. Both
  // hashes stay together as one digest step, with the selected one outlined.
  const readsM=context || !verify&&node==='randomizer' || node==='inner'
  const readsR=!context && (node==='randomizer'||!edited && (node==='inner'||node==='digest'))
  // Preview one stage without changing the equation the reader is studying.
  const preview=typeof hover==='number'?hover:undefined
  const marked=preview?['M','R','inner','digest'][preview-1]:
    hover??selectedTerm??(context?'M':node==='randomizer'?'R':node==='inner'?'inner':'digest')
  const watch=(port:Port|number)=>walk?undefined:({
    onPointerEnter:(e:{pointerType:string})=>{if(e.pointerType==='mouse')point(port)},
    onPointerLeave:()=>point(undefined),
    onFocus:(e:{target:HTMLElement})=>{if(e.target.matches(':focus-visible'))point(port)},
    onBlur:()=>point(undefined),
  })
  function pick(next:'randomizer'|'inner'|'digest',term?:number|'context'|null){
    if(walk){
      walk.select(term==='context'?'bound':next==='randomizer'?'R':next)
      return
    }
    editor.go({...editor.at,node:next},term===undefined?(comparing?undefined:null):term)
    // Only explicit node selections scroll. Typing and hovering never do.
    if((term===undefined&&!comparing)||term===null||term==='context')requestAnimationFrame(()=>{
      const formula=ref.current?.closest('main')?.querySelector('.ah-formula,.mf-context .mb-bound')
      if(formula&&formula.getBoundingClientRect().bottom>window.innerHeight)
        formula.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    })
  }
  const inspectingR=selectedTerm==='R'
  const inspectR=walk?.locateR??(()=>pick(node==='digest'?'digest':'inner',inspectingR?null:0))
  const chooseM=()=>{
    walk?.binding.select()
    pick('randomizer','context')
  }
  function line(port:Port,pts:Point[],to:Location['node'],arrow=true){
    const d=route(pts)
    const [x,y]=pts.at(-1)!,prev=pts.at(-2)!
    const angle=Math.atan2(y-prev[1],x-prev[0])*180/Math.PI
    const active=preview===3?to==='inner'||to==='digest':
      preview===2?to==='randomizer'||port==='R'&&!edited:
      marked===port||(!context&&!hover&&!selectedTerm&&(
        to===node || !arrow && port==='R' && (node==='inner'||node==='digest')
      ))
    return <g className="mf-link" data-active={active}>
      <path d={d}/>
      {arrow&&<path transform={'translate('+x+' '+y+') rotate('+angle+')'} d="M-5 -3.8L0 0L-5 3.8"/>}
      <path d={d} pathLength="1" className={'mf-flow mf-'+port} key={port==='M'?inputs.bound:values[port]}/>
    </g>
  }
  const down=(from:Point,to:Point):Point[]=>[[from[0],from[1]+above+20],[to[0],to[1]-above]]
  const inputLine=(from:Point,to:Point,end:number,active:boolean,offset=0)=>{
    const y=from[1]+22,wall=to[1]-end
    const x=from[0],target=to[0]+offset,mid=(y+wall)/2
    return <g className="mf-link" data-active={active}>
      <path d={`M${x} ${y} C${x} ${mid} ${target} ${mid} ${target} ${wall} m-4 -5 l4 5 4 -5`}/>
    </g>
  }
  function caption(label:ReactNode,value:string,against:string,rest?:string){
    const count=difference(value,against)
    return <span>{label}{count>0?
      <span className="mf-delta" title={count+(count===1?' bit':' bits')+' changed compared with '+lab?.baseline}> Δ{count}</span>:
      rest&&<> <i>·</i> {rest}</>}</span>
  }
  function hash(name:'inner'|'digest',coords:Point) {
    const first=name==='inner'
    const label=first?'First hash':'Second hash'
    return <button aria-label={first?'First hash · inner SHA-256':'Second hash · message digest'}
      title={label+' of H_msg_'+(sf?'sf':'sl')+' · '+name+' · 32 bytes'} {...watch(name)}
      style={area(coords)} className="mf-place mf-stage mf-hash" data-related={activeStage===3||!first&&activeStage===4} aria-pressed={node===name} onClick={()=>pick(name)}>
      <span className="mf-picture"><b>{walk?(first?'First hash':'Second hash'):'SHA-256'}</b><BytePattern value={values[name]} against={compare?.[name]}/></span>
      {caption(<code>{name}</code>,values[name],reference[name],first?undefined:'32 B')}
    </button>
  }
  const chooseCounter=(n?:number)=>{
    lab?.counter(n)
    if(editor)editor.go({...editor.at,node:'grind'},'counter')
  }
  const headings=[
    {label:walk?'Bind message':'Contextualize',pos:header(vertical?[0,(input[1]+raw[1])/2]:raw),action:chooseM,
      why:'Bind the message to the '+(sf?'stateless':'stateful')+' root.'},
    {label:verify?'Read R':'Randomizer',pos:header(prf),action:()=>pick('randomizer',null),
      why:verify?'Take bytes 1–16 from the signature.':sf?'Derive R from M, a secret key and the leaf.':
        edit?.random?'Use fresh randomness to vary R for the same M.':'Derive R from M and a secret key.'},
    {label:'Digest',pos:header([inner[0],(inner[1]+digest[1])/2]),action:()=>pick('inner',null),
      why:edited?'Use the edited R′ in both hashes.':'Use R in both hashes to get a 32-byte digest.'},
  ]
  if(sf)headings.push({label:verify?'Check sum':'Grinding',pos:header(vertical?[0,last[1]-24]:last),action:grind,
    why:verify?'Use the received counter once. The target sum is 240.':edited?'Check the sum with the original counter.':'Try counters until the 32 positions sum to 240.'})
  const splitToFors=()=>split({kind:'fors',index:0})
  const term=walk?.binding.term
  const field=walk&&term?term==='message'||term==='root'?term:'prefix':
    context||selectedTerm==='M'?lab?.boundField:undefined
  const parts=[
    ['prefix','00 00','Context prefix'],
    ['root',sf?'sl_root':'sf_root',sf?'Stateless root':'Stateful root'],
    ['message','msg','UTF-8 message'],
  ] as const
  const messageWidth=Math.max(124,box)
  const halfRaw=(height-20)/2
  const cutX=Math.round((digest[0]+last[0])/2)
  const splitY=last[1]-31
  const branch:Point=[cutX,last[1]+44]
  const packet:Point=verify&&vertical?[Math.round(w*.19),prf[1]+48]:rTag
  const forkR:Point=[xr,edited?digest[1]:prf[1]]
  const rStart:Point=edited?rTag:[prf[0]-gap+5,prf[1]]
  return <section id={walk?undefined:'ah-graph'} className={walk?'mf-graph sn-message':'ah-graph mf-graph'} data-cue={cue}
    data-compare-row={vertical&&(inspectingR||different)} aria-label={sf?'Message to WOTS+C positions':'Message to FORS leaves and hypertree address'} aria-busy={lab?.pending}>
    <div className="mf-canvas" ref={ref} data-vertical={vertical} data-diff={!!compare} data-preview={preview}
      data-step={preview??activeStage}
      style={{'--mf-chart':chart+'px','--mf-height':height+'px'} as CSSProperties}>
      <svg className="mf-wiring" aria-hidden="true" width="100%" height="100%">
        {inputLine(input,raw,halfRaw+4,marked==='M',messageWidth*.34)}
        {line('inner',down(inner,digest),'digest')}
        {!vertical?<>
          <path className="mf-guide" d={'M'+raw[0]+' 0 H'+last[0]}/>
          {line('M',[[raw[0]+messageWidth/2+5,raw[1]],[xm,raw[1]]],verify||node==='inner'?'inner':'randomizer',false)}
          {!verify&&line('M',[[xm,raw[1]],[prf[0]-gap,prf[1]]],'randomizer')}
          {line('M',[[xm,raw[1]],[xm,mTag[1]],[inner[0],mTag[1]],[inner[0],inner[1]-above]],'inner')}
          <circle cx={xm} cy={raw[1]} r="2.5" data-active={marked==='M'}/>
          {edited?line('R',[[rTag[0]+64,rTag[1]],[xr,rTag[1]],forkR],'digest',false):<>
            {line('R',[[prf[0]+gap-3,prf[1]],forkR],'inner',false)}
            {verify?line('R',[[prf[0],packet[1]-16],[prf[0],prf[1]+above+20]],'randomizer'):
              line('R',[[prf[0],prf[1]+above+20],[prf[0],packet[1]-16]],'randomizer')}
          </>}
          {line('R',[forkR,[xr,inner[1]],[inner[0]-gap,inner[1]]],'inner')}
          {line('R',edited?[forkR,[digest[0]-gap,digest[1]]]:
            [forkR,[xr,digest[1]],[digest[0]-gap,digest[1]]],'digest')}
          <circle cx={xr} cy={forkR[1]} r="2.6" data-active={marked==='R'}/>
          {sf?<>
            {inputLine(counter,last,above,(preview??activeStage)===4)}
            {line('digest',[[digest[0]+gap,digest[1]],[cutX,digest[1]],[cutX,last[1]],[last[0]-gap,last[1]]],'grind')}
          </>:<>
            {line('digest',[[digest[0]+gap,digest[1]],[cutX,digest[1]],branch],'grind',false)}
            {line('digest',[branch,[cutX,last[1]-44],[last[0]-gap+8,last[1]-44]],'grind')}
            {line('digest',[branch,[last[0]-gap+8,branch[1]]],'grind')}
            <circle cx={cutX} cy={branch[1]} r="2.5" data-active={marked==='digest'}/>
          </>}
        </>:<>
          {verify?line('R',[[packet[0]+50,packet[1]],[xr,packet[1]],[xr,prf[1]],[prf[0]-gap,prf[1]]],'randomizer'):
            line('M',[[raw[0],raw[1]+halfRaw+26],[prf[0],prf[1]-above]],'randomizer')}
          {line('M',[[raw[0]+messageWidth/2+2,raw[1]],[xm,raw[1]],[xm,inner[1]],[inner[0]+gap,inner[1]]],'inner')}
          {edited?line('R',[rTag,[xr,inner[1]],[inner[0]-gap,inner[1]]],'inner'):
            line('R',down(prf,inner),'inner')}
          {line('R',edited?[rStart,[xr,digest[1]],[digest[0]-gap,digest[1]]]:
            [rStart,[xr,prf[1]],[xr,digest[1]],[digest[0]-gap,digest[1]]],'digest')}
          {sf?line('digest',down(digest,last),'grind'):
            [-1,1].map(side=><g key={side}>{line('digest',[[digest[0],digest[1]+above+20],[digest[0],splitY],
              [last[0]+side*fork,splitY],[last[0]+side*fork,last[1]-18]],'grind')}</g>)}
        </>}
      </svg>
      <div className="mf-headings">
        <ol aria-label="Message preparation steps">
          {headings.map(({pos,label,action,why},i)=><li className="mf-heading" key={label} style={pos}>
            <button type="button" aria-current={activeStage===i+1?'step':undefined} onClick={action}
              {...watch(i+1)} aria-controls={calculation} aria-describedby={'mf-why-'+i}>
              {!walk&&<span>{i+1}</span>}{label}{walk&&i===3&&<Icon name="right" size={14}/>}
            </button>
            <p id={'mf-why-'+i}>{why}</p>
          </li>)}
        </ol>
        {!sf&&<div className="mf-heading mf-split-heading" style={header(last)}>
          <button type="button" {...watch(4)} onClick={walk?grind:splitToFors}>Split digest <Icon name="right" size={13}/></button>
          <p>Select FORS leaves and a hypertree address.</p>
        </div>}
      </div>
      {lab?<MessageInput lab={lab} style={area(input,messageWidth)}/>:
        <div className="mf-place mf-text" style={area(input,messageWidth)}>
          <span className="mf-input-label">Message</span>
          <button className="mf-edit" onClick={()=>{chooseM();walk.binding.select('message')}}>“{walk.text}”</button>
        </div>}
      <div className="mf-place mf-stage mf-bound" style={area(raw,messageWidth)} {...watch('M')}
        role="group" aria-label="Fields of M" data-related={readsM} data-selected={context}>
        <div className="mf-picture mf-parts">
          {parts.map(([id,text,description])=>{
            const selected=field===id||id==='prefix'&&['mode','length','context'].includes(field??'')
            return <button key={id} aria-pressed={selected} aria-controls={calculation}
              aria-label={description+' · '+text} title={description}
              onClick={()=>{
                chooseM()
                if(walk)walk.binding.select(selected?undefined:id==='prefix'?'00':id)
                else lab.focusField(context&&field===id?undefined:id)
              }}>{text}</button>
          })}
        </div>
        <span><button type="button" onClick={chooseM} aria-label="Inspect the bound message M" aria-pressed={context}>
          <code>M</code> <i>·</i> {inputs.bound.length/2} B
        </button></span>
      </div>
      <button className="mf-place mf-tag" data-hot={selectedTerm==='M'} style={area(mTag,vertical?28:36)}
        {...watch('M')} onClick={chooseM} aria-label="M also enters the first hash" title="M also enters the first hash"><code>M</code></button>
      <button className="mf-place mf-stage mf-prf" data-related={readsR} style={area(prf)} onClick={()=>pick('randomizer')} {...watch('R')}
        aria-label={verify?'Read R from signature bytes 1 to 16':'Randomizer R · PRF_msg_'+(sf?'sf':'sl')}
        title={verify?'Copy the 16 received bytes':'PRF_msg_'+(sf?'sf':'sl')+' · randomizer'}
        aria-pressed={!context&&node==='randomizer'}>
        <span className="mf-picture"><b>{verify?'Bytes 1–16':'HMAC-SHA256'}</b><BytePattern value={inputs.R} against={compare?.R} focus={inspectingR?lab?.byte:undefined}/></span>
        {edited?<span>Original R</span>:caption(<code>R</code>,inputs.R,reference.R,'16 B')}
      </button>
      <button className="mf-place mf-tag mf-r-tag" data-hot={inspectingR} {...watch('R')}
        data-edited={edited} style={area(packet,vertical?verify?96:36:126)}
        onClick={inspectR} aria-expanded={walk?undefined:inspectingR} aria-controls={calculation}
        title={walk?'Locate R in the signature':'Inspect or change R in the signature'}
        aria-label={walk?'Locate R in the signature':'Inspect the 16 bytes of R'}>
        {verify&&vertical?<span>Signature</span>:<><code>{edited?'R′':'R'}</code>{!vertical&&<span>in signature</span>}</>}<Icon name={walk?'right':inspectingR?'minus':vertical?'inspect':'plus'} size={13}/>
      </button>
      {hash('inner',inner)}
      {hash('digest',digest)}
      <div className="mf-place mf-output" data-related={activeStage===4||node==='digest'} data-counter={sf} style={area(last,vertical&&!sf?fork*4:undefined)} {...watch('digest')}>
        {mapping?<Positions mapping={mapping} active={node==='grind'}
          verify={verify} pair={cue==='Output'?lab?.pair:undefined} inspect={grind}/>:<Indices short={w<380} digest={values.digest} split={split}/>}
      </div>
      {mapping&&walk&&<button className="mf-place sn-fixed-counter" style={vertical?{left:0,top:counter[1]}:area(counter,132)}
        onClick={grind}>Counter <code>{mapping.counter}</code></button>}
      {lab?.trace.mapping&&<Counter mapping={lab.trace.mapping} change={chooseCounter} edited={edited}
        style={vertical?{left:0,top:counter[1]}:area(counter,116)}/>}
    </div>
    {lab&&different&&<button type="button" className="mf-compare" role="switch" aria-checked={isolate} aria-label={'Changed bits only vs '+lab.baseline}
      onClick={()=>setIsolate(value=>!value)}
      title="Highlight each bit that differs. The equation and bytes keep their actual values.">
      <span aria-hidden="true"/><strong>Changed bits only</strong> <span>Δ vs {lab.baseline}</span>
    </button>}
    {lab&&<span className="sr-only" aria-live="polite">{!lab.pending&&'R, '+difference(values.R,reference.R)+(edited?' bit':' bits')+' changed. Digest, '+difference(values.digest,reference.digest)+' of 256 bits changed compared with '+lab.baseline+'.'}</span>}
    {lab?.error&&<p role="alert">Couldn’t calculate these values. <button onClick={lab.reset}>Reset example</button></p>}
  </section>
}
