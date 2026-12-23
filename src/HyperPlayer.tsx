import { useRef, useState } from 'react'
import { DiagramControls, useDiagramPlayer } from './DiagramPlayer.tsx'
import { HEIGHTS, N_LAYERS } from './hyperPath.ts'
import { XMSS_HEIGHT } from './xmss.ts'

const routeLabels = ['FORS',...Array.from({length:N_LAYERS},(_,n)=>'Layer '+n),'Check']
const treeLabels = ['Leaf',...HEIGHTS.map(h=>'S'+h)]
const joinedLabels = ['Digest','Proof','Leaves','Roots','FORS key',...routeLabels.slice(1)]
const forestStages = [0,2,3,4,5]
const keyStep = forestStages.length-1

export function useHyperPlayer(initialLayer?:number, initialForest=false, initialStep=0) {
  const [layer,setLayer] = useState<number|null>(initialLayer ?? null)
  const [expanded,setExpanded] = useState(initialForest)
  const overview = useRef<{layer:number,step:number,at:number} | null>(null)
  const previous = useRef<{step:number,at:number} | null>(null)
  const detail = layer !== null
  const joined = expanded && !detail
  const offset = joined ? keyStep : 0
  const labels = detail ? treeLabels : joined ? joinedLabels : routeLabels
  const end = labels.length-1
  const player = useDiagramPlayer(end, i=> {
    if (joined && i<=keyStep) return [960,2100,2000,2850,2250][i]
    return i===0 ? 720 : detail ? 1330 : i===end ? 770 : 2240
  },initialStep)
  const {step,progress,seek} = player
  // The top diagram always uses frame zero for the FORS key. When the
  // forest opens, four steps precede that key on the shared timeline.
  const frame = Math.max(0,step-offset)
  const current = layer ?? Math.max(0,Math.min(N_LAYERS-1,frame-1))
  const forestStage = forestStages[Math.min(step,keyStep)]
  function toggleForest() {
    if (detail) return
    // Swap the current layer and the reader's place in FORS. If they
    // already followed the proof up to a layer, stay on that layer.
    if (joined && frame>0) {
      previous.current = null
      seek(frame,progress.current)
    } else {
      const saved = previous.current
      previous.current = {step,at:progress.current}
      seek(saved?.step ?? 0,saved?.at)
    }
    setExpanded(!joined)
  }
  function reset() {
    if (!detail) previous.current = null
    player.jump(0)
  }
  function zoom(n:number) {
    if (!detail) overview.current = {layer:current,step,at:progress.current}
    setLayer(n)
    seek(0)
  }
  function back(check=false) {
    const resume = !check && overview.current?.layer===current ? overview.current : null
    const start = expanded ? keyStep : 0
    setLayer(null)
    seek(check ? start+N_LAYERS+1 : resume?.step ?? start+current+1,resume?.at)
  }
  return {...player,layer,detail,current,back,zoom,labels,joined,offset,frame,forestStage,toggleForest,reset,
    trace:(n:number)=>player.jump(n+offset)}
}
export type HyperPlayer = ReturnType<typeof useHyperPlayer>

export function HyperControls({player:p,reset,signing}:{player:HyperPlayer,reset:()=>void,signing?:boolean}) {
  const {detail,offset,joined} = p
  const labels=signing && !detail ? [...p.labels.slice(0,-1),'Signature'] : p.labels
  function stage(i:number) {
    const layer=i-offset-1
    if (!detail && layer>=0 && layer<N_LAYERS) {
      return <b className="hp-stage-label" data-layer={layer}>Layer {layer}</b>
    }
    if (joined) return <b className="hp-joined-label" data-short={i===offset?'Key':labels[i]}
      data-mini={['Bits','Sig','Leaf','Root','Key'][i] ?? labels[i]}>{labels[i]}</b>
    return labels[i]
  }
  return <DiagramControls player={p} reset={reset} label={detail ? 'Follow nine XMSS hashes' : joined ? 'Follow FORS through the hypertree' : 'Trace the hypertree'}
    resetLabel={detail ? 'Reset XMSS path' : 'Reset hypertree'} slider={detail ? 'XMSS progress' : 'Hypertree progress'}
    labels={labels} buttonName={i=>detail && i ? 'sibling '+i : labels[i]} stage={stage}/>
}
