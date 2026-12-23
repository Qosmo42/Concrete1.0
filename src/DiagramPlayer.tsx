import { useWalkthrough } from './WalkthroughControls.tsx'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { PlayerBar } from './ProofPlayer.tsx'

export function useScene() {
  const ref = useRef<HTMLDivElement>(null)
  const [size,set] = useState({width:682,height:470})
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      const width = el.clientWidth, height = el.clientHeight
      if (width && height) set({width,height})
    }
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(el)
    return () => observer.disconnect()
  },[])
  return {...size,ref}
}

// Both zoom levels keep their drawings in the same measured frame.
// A single animation clock drives SVG paths via a CSS custom property.
export function useDiagramPlayer(end:number, duration:(step:number)=>number, initialStep=0) {
  const {guided,setGuided}=useWalkthrough()
  const root = useRef<HTMLDivElement>(null)
  const [step,setStep] = useState(initialStep)
  const [playing,setPlaying] = useState(false)
  const [speed,setSpeed] = useState(1)
  const progress = useRef(1)
  const ms = duration(step)/speed
  const pause = () => setPlaying(false)
  function position(t:number) {
    progress.current = t
    root.current?.style.setProperty('--flight',String(t))
    root.current?.toggleAttribute('data-moving',t<.75)
  }
  function seek(n:number, at=1) {
    pause()
    position(at)
    setStep(n)
  }
  const jump = (n:number) => seek(Math.max(0,Math.min(end,n)))
  function animate(n:number) {
    position(0)
    setStep(n)
    setPlaying(true)
  }
  useLayoutEffect(()=>{ if (!guided) setPlaying(false) },[guided])
  function play() {
    setGuided(true)
    if (playing) { pause(); return }
    if (progress.current === 1) animate(step === end ? 0 : step+1)
    else setPlaying(true)
  }

  useLayoutEffect(() => { position(progress.current) })
  useLayoutEffect(() => {
    if (!playing) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now() - progress.current*ms
    let id:number
    function tick(now:number) {
      const t = Math.min(1,Math.max(0,(now-start)/ms))
      position(t)
      if (t < 1) id = requestAnimationFrame(tick)
    }
    // The preview can stop drawing frames while a lesson is still visible.
    // Advance on elapsed time and use animation frames only to draw the path.
    const advance = window.setTimeout(()=>{
      window.cancelAnimationFrame(id)
      if (step===end) {
        position(1)
        setPlaying(false)
      } else {
        position(0)
        setStep(step+1)
      }
    }, ms*(1-progress.current))
    const hide = () => { if(document.hidden) setPlaying(false) }
    document.addEventListener('visibilitychange',hide)
    // In reduced motion, move directly between complete, static frames.
    root.current?.classList.toggle('diagram-still', reduced)
    id=requestAnimationFrame(tick)
    return () => {
      window.clearTimeout(advance)
      window.cancelAnimationFrame(id)
      document.removeEventListener('visibilitychange',hide)
    }
  },[playing,step,end,ms])
  useEffect(()=>{
    if (!playing || !root.current) return
    const {top,bottom} = root.current.getBoundingClientRect()
    if (top < 0 || bottom > window.innerHeight) root.current.scrollIntoView({block:'nearest'})
  },[playing])
  return {root,step,playing,speed,setSpeed,play,pause,jump,seek,animate:guided ? animate : jump,progress,end,
    finished:step===end && progress.current===1}
}
type DiagramPlayer = ReturnType<typeof useDiagramPlayer>

export function DiagramControls({player:p,reset,label,resetLabel,slider,labels,buttonName,stage}:{
  player:DiagramPlayer,reset:()=>void,label:string,resetLabel:string,slider:string,
  labels:string[],buttonName:(i:number)=>string,stage?:(i:number)=>ReactNode
}) {
  const {step,jump} = p
  const half = 50/labels.length
  return <PlayerBar frame={step} end={p.end} finished={p.finished} playing={p.playing} speed={p.speed}
    setSpeed={p.setSpeed} play={p.play} jump={jump} reset={reset}
    label={label} resetLabel={resetLabel}>
    <div className="phase-track">
      {labels.map((text,i)=><button key={i} style={{flexGrow:1}}
        aria-label={'Jump to '+buttonName(i)}
        aria-current={step === i ? 'step' : undefined} className={i<step ? 'complete' : undefined} onClick={()=>jump(i)}>
        {stage?.(i) ?? text}
        <span aria-hidden="true"><i style={{transform:i>step ? 'scaleX(0)' : undefined}}/></span>
      </button>)}
      <input type="range" style={{left:`calc(${half}% - 4px)`,width:`calc(${100-2*half}% + 8px)`}}
        min={0} max={p.end} step={1} value={step}
        aria-label={slider}
        aria-valuetext={buttonName(step)}
        onChange={e=>jump(e.target.valueAsNumber)}/>
    </div>
  </PlayerBar>
}
