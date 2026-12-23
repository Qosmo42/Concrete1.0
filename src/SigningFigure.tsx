import { fxSketch } from './fxSketch.ts'
import { useId, type CSSProperties, type KeyboardEvent } from 'react'
import type { Walkthrough } from './walkthrough.ts'
import type { SigningSample } from './signing.ts'
import { forsWords, xmssWords } from './signingFlow.ts'

type Point={x:number,y:number}
const bend=(a:Point,b:Point)=>{
  const y=(a.y+b.y)/2
  return 'M'+a.x+' '+a.y+'C'+a.x+' '+y+' '+b.x+' '+y+' '+b.x+' '+b.y
}
type Props={sample:SigningSample|Walkthrough,second:boolean,index:number,active:boolean,
  pick:(i:number)=>void,compress?:()=>void}
const place=(x:number,y:number,w:number,h:number)=>({
  left:x/2.4+'%',top:y/1.04+'%',width:w/2.4+'%',height:h/1.04+'%'
})

// The little charts show real positions. A single Tab stop per chart
// keeps navigation short, even when the chart contains all 32 chains.
export function SigningFigure({sample,second,index,active,pick,compress}:Props){
  const pattern=useId()
  // A verifier starts at each disclosed position and hashes the remaining
  // distance. The signing diagram covers the complementary part of each rail.
  const verifying='sig' in sample
  const sf=sample.path==='stateful'
  const fx=sf&&second?(verifying?sample.proof.kind==='stateful'?sample.proof.chains:null:sample.chains):null
  const sketch=fx?fxSketch(fx.treeShape?'balanced':'unbalanced',fx.leaf):null
  const fxPoint=({x,y}:Point)=>({x:x*240,y:9+85.5*y})
  const proof=verifying?sample.proof:sf?undefined:sample.data.original.proof
  const positions=proof?.kind==='stateful'?proof.positions:sf&&!verifying?sample.chains.rows.map(r=>r.start):[]
  const units=sf?1:second?xmssWords:forsWords
  const selected=sf?second?index:Math.max(0,index-1):Math.floor(index/units)
  const count=proof?.kind==='stateless'?(second?proof.layers.length:proof.positions.length):
    second?sketch?.depth??0:positions.length
  const choice=(i:number)=>pick(sf?second?i:i+1:i*units)
  function move(e:KeyboardEvent,i:number){
    if(e.metaKey||e.altKey||e.ctrlKey||e.shiftKey)return
    const next={Home:0,End:count-1,ArrowRight:i+1,ArrowLeft:i-1,
      ArrowUp:i+1,ArrowDown:i-1}[e.key]
    if(next===undefined)return
    e.preventDefault()
    const n=Math.max(0,Math.min(count-1,next))
    choice(n)
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button:not([data-parent])')[n]?.focus({preventScroll:true})
  }
  const targets:{label:string,style:CSSProperties}[]=[]
  function art(){
    if(sf&&!second) return positions.map((start,i)=>{
      const x=(i+.5)*240/count,y=7+6*start
      targets.push({label:'Chain '+i+(verifying?' starts at position ':' signs at position ')+start,style:{left:i*100/count+'%',width:100/count+'%'}})
      return <g key={i} data-unit={i} data-picked={i===selected}>
        <path d={'M'+x+' 7V97'} className="sn-rail"/>
        <path className="sn-stroke" d={verifying?'M'+x+' '+y+'V97':'M'+x+' 7V'+y} pathLength="1"/>
        <rect className="sn-stop" x={x-2.7} y={y-2.7} width="5.4" height="5.4" rx="1"/>
      </g>
    })
    if(sketch){
      const {rows,balanced}=sketch
      const size=balanced?30:24
      for(const [i,node] of sketch.siblings.entries()){
        const {x,y}=fxPoint(node)
        targets.push({label:'Sibling '+(i+1)+', '+(node.index%2?'right':'left')+', index '+node.index,
          style:place(x-size/2,y-size/2,size,size)})
      }
      return <>
        <defs><pattern id={pattern} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
          <rect width="4" height="4" fill="var(--paper)" stroke="none"/>
          <path d="M1 0v4" stroke="var(--accent)" strokeWidth="1.5"/>
        </pattern></defs>
        {rows.slice(1).map((row,i)=>row.map((node,j)=>{
          const {sibling,on}=node
          if(verifying&&balanced&&!on&&sibling===undefined)return null
          return <path key={i+'-'+j} d={bend(fxPoint(node),fxPoint(rows[i][j>>1]))} data-next={sibling===selected}
            opacity={verifying&&!on&&sibling===undefined?0.3:1} className={on?'sn-stroke':''} pathLength="1"/>
        }))}
        {rows.map((row,i)=>row.map((node,j)=>{
          const p=fxPoint(node), sibling=node.sibling!==undefined
          if(verifying&&balanced&&!node.on&&!sibling)return null
          const radius=!i?6.7:node.slot!==undefined?(balanced?6.7:5.5):4.5
          return <g key={i+'-'+j} data-unit={node.sibling} data-picked={node.sibling===selected}
            opacity={verifying&&!node.on&&!sibling?0.3:1}>
            {!i&&<circle cx={p.x} cy={p.y} r="9.5" className="sn-ring"/>}
            <circle cx={p.x} cy={p.y} r={sibling?radius+1.1:radius}
              style={sibling?{fill:'url(#'+pattern+')',stroke:'var(--accent)'}:undefined}
              className={node.on?'sn-stop':''}/>
            {sibling&&<circle className="sn-halo" cx={p.x} cy={p.y} r={radius+4}/>}
          </g>
        }))}
      </>
    }
    if(proof?.kind!=='stateless')return null
    if(!second)return <>
      {proof.forest.trees.map(({number:i,position},j)=>{
        const x=(i+.5)*240/count, px=x+18*(position/8191-.5)
        const root={x,y:53}
        const fork={x:x+(position>=4096?5:-5),y:31}
        targets.push({label:'FORS tree '+i+', leaf '+position,style:{left:j*100/count+'%',width:100/count+'%'}})
        return <g key={i} data-unit={i} data-picked={i===selected}>
          {[-1,1].map(s=><g key={s}>
            <path d={bend({x:x+s*5,y:31},root)}/>
            {[-1,1].map(k=><path key={k} d={bend({x:x+s*5+4*k,y:8},{x:x+s*5,y:31})}/>)}
          </g>)}
          <path d={bend({x:px,y:8},fork)+bend(fork,root)+bend(root,{x:120,y:95})} className="sn-stroke" pathLength="1"/>
          <rect className="sn-stop" x={px-3} y="5" width="6" height="6" rx="1"/>
          <circle cx={x} cy="53" r="3" className="sn-stop"/>
        </g>
      })}
      <rect x="109" y="90" width="22" height="10" rx="2" className="sn-stop"/>
    </>
    // Each of the eight small terminals groups 64 WOTS-TW leaves.
    const point=(layer:number,depth:number,i:number)=>({
      x:120+128*((i+.5)/2**depth-.5),y:87-21*layer+depth*4.45
    })
    return proof.layers.map(({key,tree},i)=>{
      const chosen=key>>6,root=point(i,0,0)
      const next=proof.layers[i+1]
      targets.push({label:'Layer '+i+', XMSS tree '+tree+', leaf '+key,style:{top:(count-1-i)*100/count+'%',height:100/count+'%'}})
      return <g key={i} data-unit={i} data-picked={i===selected}>
        {next&&<path className="sn-bridge" d={bend(root,point(i+1,3,next.key>>6))}/>}
        {[3,2,1].map(d=>Array.from({length:2**d},(_,j)=>{
          const p=point(i,d,j),hit=j===(chosen>>(3-d))
          return <g key={d+'-'+j}>
            <path d={bend(p,point(i,d-1,j>>1))} pathLength="1" className={hit?'sn-stroke':''}/>
            {d===3&&<rect className={hit?'sn-stop':''} x={p.x-2} y={p.y-1.6} width="4" height="3.2" rx=".6"/>}
          </g>
        }))}
        <text x="13" y={root.y+10}>L{i}</text><text x="227" y={root.y+10} textAnchor="end">{key}</text>
        <circle cx={root.x} cy={root.y} r={next?2:3} className="sn-stop"/>
      </g>
    })
  }
  const figure=art()
  return <div className={'sn-fig '+(sf&&second?'sn-fx':'')} data-active={active} role="group"
    aria-label={sf?second?count+' FXMSS sibling'+(count===1?'':'s'):'32 WOTS+C chain positions':second?'Five layers and their leaf indices':'Ten FORS trees'}>
    <svg viewBox="0 0 240 104" preserveAspectRatio="none" aria-hidden="true">{figure}</svg>
    {sketch&&compress&&sketch.path.map((node,i)=>{
      const {x,y}=fxPoint(node)
      const label=i===0?'Rebuilt leaf '+node.slot:i===sketch.depth?'Rebuilt root':'Parent '+i
      return <button key={'parent'+i} style={place(x-12,y-12,24,24)} title={label}
        aria-label={label} aria-controls="sn-calculation" tabIndex={-1} data-parent
        onClick={()=>i?choice(i-1):compress()}/>
    })}
    {targets.map(({label,style},i)=><button key={i} aria-label={label} title={label} aria-controls="sn-calculation"
      aria-pressed={active&&i===selected} tabIndex={i===selected?0:-1} onClick={()=>choice(i)}
      onKeyDown={e=>move(e,i)} style={style}/>)}
  </div>
}
