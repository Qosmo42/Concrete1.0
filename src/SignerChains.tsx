import { useEffect, useLayoutEffect, type CSSProperties } from 'react'
import { ChainMap, useChainView } from './ChainLesson.tsx'
import { Header } from './Lesson.tsx'
import { Icon } from './Icons.tsx'
import { Playback } from './ProofPlayer.tsx'
import { SignatureSize } from './SignatureSize.tsx'
import { PositionLab } from './PositionLab.tsx'
import type { ChainSet } from './wotsTw.ts'

export function SignerChains({chains,back,returnTo,follow,initialChain,search}:{
  chains:ChainSet, back:()=>void, returnTo:string, follow?:()=>void, initialChain?:number, search?:boolean
}) {
  const {graph,map,playback,pause}=useChainView(chains,chains,0,'signature',initialChain)
  const {playing,frame,jump,play,steps} = playback
  const {rows,scheme}=chains
  const count = rows.filter(r=>r.start<=map.rounds).length
  const total = rows.length
  const tw=scheme==='WOTS-TW'
  const done = frame===steps.end
  const index = map.selected.chain
  // A link to a specific byte can land on one of the bottom checksum rows.
  // On a short screen keep that row visible together with its calculation.
  useLayoutEffect(()=>{
    if (initialChain===undefined || !graph.current) return
    const cell=graph.current.querySelector('[role="gridcell"][aria-selected="true"]')
    const readout=document.querySelector('.calculation-slot .diagram-equation')
    if (!cell || !readout) return
    const overflow=readout.getBoundingClientRect().bottom-window.innerHeight+10
    const available=cell.getBoundingClientRect().top-30
    if (overflow>0 && available>0) window.scrollBy(0,Math.min(available,overflow))
  },[graph,initialChain])
  useEffect(()=>{
    function keyboard(e:KeyboardEvent) {
      if(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented ||
        document.querySelector('dialog[open],.block-menu') || e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLInputElement) return
      if (e.key==='Escape' && !e.repeat) {e.preventDefault();back()}
      else if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
        e.preventDefault()
        jump(frame+(e.key==='ArrowRight'?1:-1))
      } else if (e.key===' ' && !e.repeat && e.target===document.body) {e.preventDefault();play()}
    }
    document.addEventListener('keydown',keyboard)
    return ()=>document.removeEventListener('keydown',keyboard)
  })
  return <>
    <Header page="signing" path={tw?'stateless':'stateful'} inChains pause={pause}/>
    <main className="sg-chains kp-branch tracing">
      <div className="kp-heading">
        <h1>{scheme}</h1>
        <p>{tw ? <>Layer {chains.layer} · Leaf {chains.leaf}.</> : <>Leaf {chains.leaf} · Search counter {chains.counter}.</>} Stop at each <strong>striped position</strong>.</p>
        <button className="kp-back sg-back" onClick={back}><Icon name="left" size={15}/>{returnTo}</button>
      </div>
      <section className="kg-zoom trace-graph" aria-label={'Sign with '+scheme} ref={graph}
        style={{'--pace':1/playback.speed} as CSSProperties}>
        <div className="proof-board">
          <div className="matrix-key">
            <ul className="chain-key"><li><i className="key-initial"/>PRF</li><li><i className="key-signed"/>Signature</li></ul>
            <PositionLab initiallyOpen={search} chains={chains} index={index} pause={pause} follow={map.follow}/>
            <button className="sg-collect" onClick={()=>jump(done?0:steps.end)}
              aria-label={done?'Return to chain starts':'Collect all '+total+' signature values'}>
              {done?'Starts':'Collect'} <span>{count}/{total}</span> <Icon name={done?'replay':'right'} size={13}/>
            </button>
            <SignatureSize chains={chains} index={index} pause={pause} signing/>
          </div>
          <p className="sr-only" id="chain-help">Arrow keys move between available values. End moves to the signing position. Enter moves to the equation.</p>
          <ChainMap {...map}/>
        </div>
        <div className="kp-caption">
          <p aria-live={playing?'off':'polite'}>{done ? <>
            {initialChain!==undefined ? <>Chain <strong>{index}</strong> contributes the value at <strong>position {rows[index].start}</strong>. Select it to see the calculation.</>
              : tw?'Pack 35 values in chain order.':'Pack the two-byte search counter, then all 32 values in order.'}
          </> : !frame ? tw ? 'The message supplies 32 digits. Its checksum adds three more.'
            : 'The search counter makes the 32 digits add up to 240. Each digit sets a stopping position.'
            : <>Chain {index} stops at <strong>position {rows[index].start}</strong>. Include that value in the signature.</>}</p>
          <button className="lesson-link" onClick={follow??back}>{follow?'FXMSS path':returnTo}<Icon name="right" size={14}/></button>
        </div>
        <Playback {...playback} compact stepText={done?'Signature':!frame?'Chain starts':`Round ${frame}, ${count} of ${total} values ready`}/>
      </section>
    </main>
  </>
}
