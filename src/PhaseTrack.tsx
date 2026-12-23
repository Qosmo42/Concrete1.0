import { frameCenter, proofPhases, seekFrame } from './proofPhases.ts'
import type { Timeline } from './proofSteps.ts'
import './phaseTrack.css'

export function PhaseTrack({ steps, frame, description, tw, jump }: {
  steps: Timeline, frame: number, description: string, tw: boolean, jump: (n:number, instant?:boolean) => void
}) {
  const phases = proofPhases(steps,tw)
  const origin = steps.origin ?? 0
  return <div className="phase-track">
    {phases.map(({label, start, last, jump:target, width}, i) => {
      const active = start <= frame && frame <= last
      const done = frame > last
      const counting = label === 'Hash chains' && active && steps.mode !== 'tree'
      const count = Math.max(0,Math.min(frame,last)-start+1)
      const fill = count / (last-start+1)
      const name = origin && i && start !== steps.end ? 'sibling ' + i : label
      return <button key={start} style={{flexGrow:width}} aria-label={'Jump to ' + name}
        aria-current={active ? 'step' : undefined} className={done ? 'complete' : undefined}
        onClick={() => jump(target)}>
        {label}{counting && <small>{count}/{steps.maxRounds}</small>}
        <span aria-hidden="true"><i style={{transform:'scaleX(' + fill + ')'}} /></span>
      </button>
    })}
    <input type="range" min={0} max={100} step="any"
      value={frameCenter(phases,frame)}
      aria-label={steps.mode==='sign' ? 'Signing progress' : steps.mode !== 'proof' ? 'Key generation progress' : 'Proof progress'}
      aria-valuetext={description} title={description}
      onChange={e => jump(seekFrame(phases,e.target.valueAsNumber), true)}
      onKeyDown={e => {
        const dest = {ArrowRight:frame+1, ArrowUp:frame+1, ArrowLeft:frame-1, ArrowDown:frame-1, Home:origin, End:steps.end}[e.key]
        if (dest === undefined) return
        e.preventDefault()
        e.stopPropagation()
        jump(dest)
      }} />
  </div>
}
