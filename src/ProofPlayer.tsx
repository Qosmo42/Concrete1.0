import { usePauseOnBrowse, useWalkthrough } from './WalkthroughControls.tsx'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icons.tsx'
import { ROUND_MS, type Timeline } from './proofSteps.ts'
import { PhaseTrack } from './PhaseTrack.tsx'
import './proofPlayer.css'

// Both lessons follow the same timeline until all tips have become one key.
export function useProofPlayer({ mode, first, tips, leaf, end, origin = 0 }: Timeline, initialFrame = origin) {
  // One manual forward step plays the same movement as a timer tick.
  // The hash also plays when a reader selects the leaf directly.
  const [{ frame, advancing, hashRun }, move] = useState({ frame:initialFrame, advancing:false, hashRun:0 })
  const setFrame = useCallback((next: number, instant = false) => {
    move(previous => ({
      frame:next, advancing:!instant && next === previous.frame + 1,
      // Replaying just the final hash also restarts the path into the tree.
      hashRun:previous.hashRun + Number(next === leaf),
    }))
  }, [leaf])
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const graph = useRef<HTMLDivElement>(null)
  const {guided,setGuided}=useWalkthrough()
  const pause = useCallback(()=>setPlaying(false),[])
  usePauseOnBrowse(playing,pause)
  useLayoutEffect(()=>{ if (!guided) pause() },[guided,pause])
  function togglePlay() {
    setGuided(true)
    if (frame === end) setFrame(origin)
    setPlaying(frame === end || !playing)
  }

  // Keep the full matrix and the controls together during playback.
  useEffect(() => {
    if (!playing || !graph.current) return
    const { top } = graph.current.getBoundingClientRect()
    const controlsEnd = graph.current.querySelector('.trace-controls')?.getBoundingClientRect().bottom
    if (controlsEnd !== undefined && (top < 0 || controlsEnd > window.innerHeight)) {
      window.scrollBy({
        top:Math.max(Math.min(0,top), controlsEnd - window.innerHeight),
        behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    }
  }, [playing])

  useEffect(() => {
    if (!playing) return
    if (frame === end) {
      const finish = window.setTimeout(() => setPlaying(false), (frame === leaf ? 1750 : 960) / speed)
      return () => window.clearTimeout(finish)
    }
    const hashing = frame > first && frame < tips
    const duration = mode === 'tree'
      ? frame === 0 ? 900 : hashing ? 395 : frame > leaf ? 970 : 1750
      : origin ? frame === origin ? 1650 : 2050
      : frame === 0 ? 1800 : hashing ? ROUND_MS : 2600
    const timer = window.setTimeout(() => setFrame(frame + 1), duration / speed)
    const hide = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [playing, frame, first, end, tips, leaf, mode, speed, setFrame, origin, pause])
  return {graph, frame, setFrame, advancing, hashRun, playing, setPlaying, togglePlay, speed, setSpeed}
}

export function Playback({ frame, steps, playing, jump, play, reset, speed, setSpeed, stepText, tw = false, compact = false }: {
  compact?: boolean
  speed: number, setSpeed: (speed: number) => void
  stepText?: string
  tw?: boolean
  frame: number, steps: Timeline, playing: boolean, jump: (step: number, instant?: boolean) => void,
  play: () => void, reset: () => void
}) {
  const { first, tips, leaf, end, maxRounds, origin = 0 } = steps
  const building = steps.mode === 'tree'
  const generating = steps.mode !== 'proof'
  const signing = steps.mode === 'sign'
  const longTrack = building && !compact
  // The tree builder uses a different scale from the shorter phase track.
  const stops = [0, first, tips, leaf, end]
  const locations = [0, 19, 49, 70, 100]
  const names = ['Seeds', 'PRF', 'Tips', 'Leaves', 'Root']
  function scale(n: number) {
    const i = stops.findIndex(stop => stop >= n)
    if (i <= 0) return 0
    const fraction = (n - stops[i-1]) / (stops[i] - stops[i-1])
    return locations[i-1] + fraction * (locations[i] - locations[i-1])
  }
  function unscale(x: number) {
    for (let n = origin; n < end; n++) if (x < (scale(n) + scale(n+1))/2) return n
    return end
  }
  const percent = building ? scale(frame) : 0
  const description = origin ? frame === leaf ? 'Start at the WOTS+C leaf'
    : frame === end ? 'Compare roots' : `Hash sibling ${frame-leaf} of ${end-leaf-1}${frame === end-1 ? ' to recover the root' : ''}`
    : building && frame === 0 ? 'Two seeds and a unique address per chain'
    : building && frame === first ? 'Derive 32 starts per key with the PRF'
    : building && frame === tips ? 'Collect 32 tips for each of the eight keys'
    : building && frame === leaf ? 'Compress each group of tips into a leaf'
    : building && frame > leaf ? frame === end ? 'FXMSS root' : `Hash pairs, level ${frame-leaf} of ${end-leaf}`
    : generating && frame === 0 ? `Derive all ${tw ? 35 : 32} starts with the PRF`
    : tw && frame <= first ? ['Read inputs', 'Read the message', 'Read positions', 'Compute the checksum'][frame]
    : frame <= first ? ['Read inputs', 'Map digest', 'Read positions', 'Check sum'][frame]
    : frame < tips ? `Chain round ${frame-first} of ${maxRounds}`
    : frame === tips ? `Collect ${tw ? 35 : 32} tips in chain order` : frame === leaf ? `Hash the tips into one ${tw ? 'WOTS-TW' : 'WOTS+C'} public key`
    : frame === end ? 'Compare roots' : `Tree level ${frame-leaf} of ${end-leaf-1}`
  return <PlayerBar {...{frame,origin,end,jump,playing,speed,setSpeed,play,reset,longTrack}}
    resetLabel={signing ? 'Reset signing' : generating ? 'Reset key generation' : 'Reset proof'}
    label={signing ? 'Step through signing' : generating ? 'Step through key generation' : 'Step through the proof'}>
    {!longTrack ? <PhaseTrack steps={steps} frame={frame} description={stepText ?? description} tw={tw} jump={jump} />
    : <div className="trace-track">
      <div className="trace-rail" aria-hidden="true">
        <span style={{width:percent + '%'}} />
        {Array.from({length:end-origin+1}, (_,i) => origin+i).map(n => <i key={n} style={{left:scale(n)+'%'}}
          className={(stops.includes(n) ? 'milestone ' : '') + (n <= frame ? 'reached' : '')} />)}
        <b style={{left:percent+'%'}} />
      </div>
      <input type="range" min="0" max="100" step="any" value={percent} aria-label={generating ? 'Key generation progress' : 'Proof progress'}
        aria-valuetext={stepText ?? description} title={stepText ?? description}
        onChange={e => jump(unscale(e.target.valueAsNumber))}
        onKeyDown={e => {
          if (['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)) {
            e.preventDefault()
            e.stopPropagation()
            jump(frame + (['ArrowRight','ArrowUp'].includes(e.key) ? 1 : -1))
          }
        }} />
      {stops.map((n, i) => <button key={n} style={{left: locations[i] + '%'}}
        className={frame >= n ? 'reached' : ''} aria-label={'Jump to ' + names[i]}
        aria-current={frame >= n && frame < (stops[i+1] ?? Infinity) ? 'step' : undefined} onClick={() => jump(n)}>{names[i]}</button>)}
    </div>}
  </PlayerBar>
}

export function PlayerBar({frame,origin=0,end,jump,playing,speed,setSpeed,play,reset,longTrack=false,
  label,resetLabel,children,finished=frame===end}: {
  frame:number, origin?:number, end:number, jump:(frame:number)=>void, playing:boolean,
  speed:number, setSpeed:(v:number)=>void, play:()=>void, reset:()=>void, longTrack?:boolean,
  label:string, resetLabel:string, children:ReactNode, finished?:boolean
}) {
  const {guided,setGuided}=useWalkthrough()
  const action = finished ? 'Replay' : playing ? 'Pause' : 'Play'
  return <div id="walkthrough-controls" hidden={!guided} onKeyDown={e=>{
    if (e.key==='Escape') {
      e.preventDefault()
      e.stopPropagation()
      setGuided(false)
    }
  }} className={longTrack ? 'trace-controls' : 'trace-controls phase-player'} role="group"
    aria-label={label}>
    <div className="trace-transport">
      <button aria-label="Step back" title="Step back" disabled={frame === origin} onClick={() => jump(frame-1)}><Icon name="left" size={17} /></button>
      <button className="trace-play" aria-label={action} title={action} onClick={play}>
        <Icon name={playing && !finished ? 'pause' : action === 'Replay' && !longTrack ? 'replay' : 'play'} size={16} />{action}
      </button>
      <button aria-label="Step forward" title="Step forward" disabled={frame === end} onClick={() => jump(frame+1)}><Icon name="right" size={17} /></button>
    </div>
    {children}
    <div className="trace-options">
      <label className="play-speed">
        <select aria-label="Playback speed" title="Playback speed" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
          <option value={0.5}>½×</option><option value={1}>1×</option><option value={2}>2×</option>
        </select>
        <Icon name="down" size={13} />
      </label>
      <button data-clear-trace aria-label={resetLabel} title={resetLabel} onClick={reset}><Icon name="replay" size={17} /><span>Reset</span></button>
      <button type="button" className="walk-close" aria-label="Close playback controls" title="Close playback controls"
        onClick={()=>setGuided(false)}><Icon name="close" size={17}/></button>
    </div>
  </div>
}
