import type { CSSProperties } from 'react'
import { Icon } from './Icons.tsx'
import { TreeLocator } from './TreeLocator.tsx'
import { useScene } from './DiagramPlayer.tsx'
import { FORS_HEIGHT } from './fors.ts'
import { XMSS_HEIGHT } from './xmss.ts'
import { pathLeaf, proofLayout, type XY } from './addressFlow.ts'
import type { GraphProps } from './AddressGraph.tsx'

const place=({x,y}:XY)=>({left:x,top:y})
function wire(a:XY,b:XY,vertical=false) {
  const midX=(a.x+b.x)/2,midY=(a.y+b.y)/2
  const controls=vertical?[a.x,midY,b.x,midY]:[midX,a.y,midX,b.y]
  return 'M'+a.x+' '+a.y+' C'+controls.join(' ')+' '+b.x+' '+b.y
}

// Finish horizontally through the gap left by the selected tree. On a
// phone, turn below the siblings before feeding the horizontal root row.
function toSlot(a:XY,b:XY,turn:boolean){
  if(!turn){
    const before={x:b.x-43,y:b.y}
    return wire(a,before)+' H'+b.x
  }
  const y=b.y-23, r=Math.min(9,Math.abs(a.x-b.x)/2), offset=Math.sign(b.x-a.x)*r
  return 'M'+a.x+' '+a.y+' V'+(y-r)+' Q'+a.x+' '+y+' '+(a.x+offset)+' '+y+
    ' H'+(b.x-offset)+' Q'+b.x+' '+y+' '+b.x+' '+(y+r)+' V'+b.y
}

function Arrow({a,b}:{a:XY,b:XY}){
  const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI
  return <path className="ah-direction" d="M-2.5 -3.2 1 0 -2.5 3.2"
    transform={'translate('+(a.x+b.x)/2+' '+(a.y+b.y)/2+') rotate('+angle+')'}/>
}

// At this scale each neighboring tree is folded into a few upper forks.
// The selected tree takes their place as an expanded authentication path.
function MiniFork({end}:{end:XY}){
  return <g className="ah-mini-fork" transform={'translate('+end.x+' '+end.y+')'}>
    <path d="M-8 0 C-19 0 -18 -5 -27 -5 M-8 0 C-19 0 -18 5 -27 5
      M-27 -5 Q-31 -7.5 -38 -8 M-27 -5 Q-31 -2.5 -38 -2
      M-27 5 Q-31 2.5 -38 2 M-27 5 Q-31 7.5 -38 8"/>
    <circle cx="-27" cy="-5" r="1.6"/><circle cx="-27" cy="5" r="1.6"/>
  </g>
}

function Coordinate({at,cue,code,fieldValue}:GraphProps){
  const fors=at.scene==='fors'
  const prefix=cue==='Tree'||cue==='Layer'||cue==='Key'
  if(cue==='Height'||cue==='Index'||prefix)return <span className="ah-coordinate">
    {fors&&prefix?'XMSS · ':''}{cue} <b>{fieldValue}</b>
  </span>
  if(cue==='Type'&&(fors||at.node==='parent'))return <span className="ah-coordinate">
    Type <b>{code}</b> → <b>{at.node==='secret'?'PRF':at.node==='leaf'?'F':at.node==='roots'?'T_k':'H'}</b>
  </span>
  return null
}

export function Branch(props:GraphProps){
  const {at,go,samples,cue}=props
  const {ref,width,height}=useScene()
  const fors=at.scene==='fors'
  const proof=samples.stateless.data.original.proof
  const index=pathLeaf(samples,at)
  const n=fors?FORS_HEIGHT:XMSS_HEIGHT
  const {nodes,peers,roots,key,start,turn,step}=proofLayout(fors,index,width,height)
  const current=at.node==='parent'?at.height:at.node==='roots'?n+1:
    at.node==='leaf'||at.node==='tips'?0:-1
  const onNode=cue==='Height'||cue==='Index'
  const inputSide=cue==='Left'||cue==='Right'
  const topInput=current>0&&((index>>(current-1))&1)===1
  const fromPath=inputSide&&((cue==='Left')!==topInput)
  const bundle=at.node==='roots'
  const leaf=nodes[0],root=nodes[n]
  const slot=roots[at.tree]
  const diameter=Math.max(17,Math.min(fors?30:24,step-(fors?10:7)))
  const context=cue==='Tree'||cue==='Layer'||cue==='Key'
  const kind=fors?'FORS':'XMSS'

  return <div className={fors?'ah-forest':'ah-xmss'}>
    <div className="ah-toolbar">
      {fors?<button className="ah-fors-id ah-bits-link" title="Show the 13 digest bits for this leaf"
        onClick={()=>props.split({kind:'fors',index:at.tree})}>Tree {at.tree} <span>·</span> Leaf {index} <Icon name="inspect" size={14}/></button>:
        <label className="ah-select">XMSS · Layer {at.layer} <Icon name="down" size={14}/>
          <select aria-label="Choose XMSS layer" value={at.layer} onChange={e=>go({...at,layer:Number(e.target.value)})}>
            {proof.layers.map((l,i)=><option key={i} value={i}>Layer {i} · Leaf {l.key}</option>)}
          </select>
        </label>}
      <Coordinate {...props}/>
      {fors&&!turn&&<span className="ah-rack-label" style={{left:roots[0].x}}>10 roots</span>}
      {!fors&&!onNode&&!context&&!(cue==='Type'&&at.node==='parent')&&<button className="ah-bits-link"
        title="Show the 9 digest bits for this leaf" onClick={()=>props.split({kind:'layer',index:at.layer})}>Leaf {index} <Icon name="inspect" size={14}/></button>}
    </div>
    <div className="ah-branch" ref={ref} data-turn={turn} role="group" aria-label={kind+' authentication path'}
      style={{'--hash-size':diameter+'px'} as CSSProperties}>
      <svg className="ah-path-map" width="100%" height="100%" aria-hidden="true">
        {fors?<g>
          <path className={current===0&&!props.fixed?'ah-edge':current>0?'ah-path':'ah-ahead'} d={wire(start,leaf)}/>
          {leaf.x-start.x>39&&<Arrow a={{...start,x:start.x+(width>780?12:4)}} b={leaf}/>}
        </g>:<>
          <path className="ah-join ah-wide-wire" d={wire({x:-width*.125,y:leaf.y},leaf)}/>
          <path className="ah-join ah-phone-wire" d={wire({x:-width*.1125,y:leaf.y},leaf)}/>
        </>}
        {peers.map((peer,i)=>{
          const active=current===i+1
          const a=nodes[i],b=nodes[i+1]
          return <g key={i} data-pair={active}>
            <path className={active&&(!inputSide||fromPath)?'ah-edge':i<current?'ah-path':'ah-ahead'} d={wire(a,b)}/>
            <path className={active&&(!inputSide||!fromPath)?'ah-edge':''} d={wire(peer,b,turn&&i===6)}/>
            {((turn&&i===6)||(step>=diameter+8&&(i===n-1||i===3||i===8)))&&<Arrow a={a} b={b}/>}
          </g>
        })}
        {fors&&<>
          {roots.map((p,i)=><g key={i} data-contributes={i===at.tree||bundle}>
            {!turn&&i!==at.tree&&<MiniFork end={p}/>}
            <path className={bundle?'ah-path':i===at.tree?'ah-ahead':''} d={wire(p,key,turn)}/>
          </g>)}
          <path className={current>=n?'ah-edge':'ah-continuation'} d={toSlot(root,slot,turn)}/>
          {turn?Math.abs(slot.x-root.x)>34&&<Arrow a={{x:root.x,y:slot.y-23}} b={{...slot,y:slot.y-23}}/>:
            <Arrow a={{...slot,x:slot.x-52}} b={slot}/>}
        </>}
      </svg>
      {fors&&<>
        <button className="ah-box" style={place(start)} aria-pressed={at.node==='secret'}
          data-mark={cue==='Source'||cue==='Start'} onClick={()=>go({...at,node:'secret'})}>PRF</button>
        {!turn&&<span className="ah-caption" style={place({...start,y:start.y+34})}>Secret</span>}
        {!turn&&width>=780&&<span className="ah-caption" style={place({...leaf,y:leaf.y+(peers[0].y<leaf.y?34:-34)})}>Leaf</span>}
      </>}
      <button className="ah-round ah-input-leaf" style={place(leaf)} aria-pressed={current===0}
        data-input={current===1} data-mark={onNode&&current===0||!fors&&cue==='Key'||fromPath&&current===1}
        aria-label={fors?'F · FORS leaf '+index:'XMSS leaf '+index}
        onClick={()=>go({...at,node:fors?'leaf':'tips'})}>{cue==='Height'?'0':fors?'F':index}</button>
      {peers.map((peer,i)=>{
        const h=i+1
        const label='H · '+kind+' '+(h===n?'root':'height '+h)
        return <div key={h}>
          <button className="ah-peer" aria-label={'Inspect sibling at height '+i}
            title={'Sibling at height '+i} data-mark={inputSide&&!fromPath&&current===h} data-input={current===h}
            style={place(peer)} onClick={()=>go({...at,node:'parent',height:h},((index>>i)&1)?3:4)}/>
          <button className={'ah-round ah-hash'+(h===n?' ah-root':'')} style={place(nodes[h])}
            data-input={current===h+1} data-passed={h<current}
            data-mark={onNode&&current===h||fromPath&&current===h+1}
            aria-pressed={current===h} aria-label={label} title={label} onClick={()=>go({...at,node:'parent',height:h})}>
            {cue==='Height'?h:<span>H<sub>{h}</sub></span>}
          </button>
        </div>
      })}
      {!turn&&<span className="ah-caption ah-root-name"
        style={place({...root,y:root.y+(fors&&slot.y>root.y?-33:33)})}>Root</span>}
      {fors&&<>
        <div className="ah-root-list" role="group" aria-label="FORS trees in root order">
          {roots.map((p,i)=><button key={i} className="ah-root-slot" style={place(p)}
            aria-label={'FORS tree '+i} aria-pressed={i===at.tree} data-bundle={bundle}
            title={'Tree '+i+' · leaf '+proof.forest.trees[i].position}
            onClick={()=>go({...at,tree:i,node:bundle?'parent':at.node,height:bundle?n:at.height})}>{i}</button>)}
        </div>
        <button className="ah-box" style={place(key)} aria-pressed={bundle}
          aria-label="T_k · Hash ten roots" onClick={()=>go({...at,node:'roots'})}>T_k</button>
        {turn&&<span className="ah-caption" style={place({x:key.x-76,y:key.y})}>10 roots</span>}
        <span className="ah-caption ah-end" style={place(turn?{x:key.x+76,y:key.y}:
          {x:key.x+Math.max(0,(850-width)*.05),y:key.y+34})}>FORS key</span>
      </>}
      <div className="ah-branch-key">
        <span><i className="ah-peer"/>Sibling</span>
        <span>
          {fors&&context&&!turn?'FORS key → WOTS-TW':onNode&&current>=0&&current<=n?'Height '+current:'H × '+n}
          <span aria-hidden="true">·</span>
          <TreeLocator {...(fors?{tree:at.tree}:{layer:at.layer})}
            digest={samples.stateless.inputs.digest} trace={()=>props.split(fors?{kind:'fors',index:at.tree}:{kind:'layer',index:at.layer})}
            leaf={index} height={Math.min(n,Math.max(0,current))}
            jump={h=>go({...at,node:h?'parent':fors?'leaf':'tips',height:h||1},null)}/>
        </span>
      </div>
    </div>
  </div>
}
