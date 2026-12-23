import { GRIND, POSITIONS, SUM, pathMilestones, type Timeline } from './proofSteps.ts'

// The short player needs both direct jumps and continuous scrubbing. A
// multi-round operation gets more space, without one new label per round.
export function proofPhases(steps: Timeline, tw = false) {
  const { first, origin = 0, tips, leaf, end } = steps
  const phase = (label:string, start:number, width=1, jump=start) => ({ label, start, width, jump })
  const list = origin ? pathMilestones(steps).names.map((label,i) =>
    phase(label,origin+i, i === 0 ? 1.28 : origin+i === end ? 1.5 : 1))
  : steps.mode === 'sign' ? [
    phase('PRF',0,1.05), phase('Hash chains',1,2.48), phase('Signature',end,1.37),
  ] : steps.mode === 'tree' ? [
    phase('Seeds',0), phase('PRF',first,.88), phase('Hash chains',first+1,2.3),
    phase('Leaves',leaf,1.05), phase('Root',leaf+1,1.2,end),
  ] : [
    ...steps.mode === 'key' ? [phase('PRF',0,1.05)]
      : tw ? [phase('Message',0,1.18,GRIND), phase('Checksum',SUM,1.32)]
      : [phase('Start positions',0,1.62,POSITIONS)],
    phase('Hash chains',first + 1,2.48),
    phase(leaf === end ? 'Public key' : 'Leaf',tips,leaf === end ? 1.37 : .93,leaf),
    ...leaf === end ? [] : [phase('Root',leaf+1,.93,end)],
  ]
  const total = list.reduce((a, p) => a+p.width, 0)
  let left = 0
  return list.map((p,i) => {
    const right = i === list.length-1 ? 100 : left + p.width * 100 / total
    const last = (list[i+1]?.start ?? end+1) - 1
    const span = { ...p, left, right, last }
    left = right
    return span
  })
}

type Phases = ReturnType<typeof proofPhases>

export function seekFrame(phases: Phases, percent: number) {
  const p = phases.find(p => p.right > percent) ?? phases.at(-1)!
  const fraction = Math.max(0, (percent - p.left) / (p.right - p.left))
  return Math.min(p.last, p.start + Math.floor(fraction * (p.last - p.start + 1)))
}

export function frameCenter(phases: Phases, frame: number) {
  const p = phases.find(p => frame <= p.last) ?? phases.at(-1)!
  return p.left + (frame - p.start + .5) / (p.last - p.start + 1) * (p.right - p.left)
}
