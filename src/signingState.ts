import { LEAVES } from './merkle.ts'
import { signingHref, signingPath, type StateCounter } from './signing.ts'

// A teaching example only. Each slot below the saved counter is retired,
// even if the signer stopped between the write and the signature.
export type StateAction = 'save'|'sign'|'crash'|'lose'|'restore'|'fail'|'exhaust'|'stateless'
export type LeafStatus = 'spent'|'skipped'|'reserved'|'next'|'unused'|'unknown'
type Outcome = 'ready'|'saved'|'signed'|'crashed'|'exhausted'|'stateless'
export type CounterDemo = {
  next: StateCounter
  skipped: readonly number[]
  outcome: Outcome
  missing?: 'lost'|'restored'|'failed'
}

export function startDemo(next:StateCounter):CounterDemo {
  if (next!==null && (!Number.isInteger(next)||next<0||next>LEAVES)) throw new RangeError('Unknown example counter')
  if (next===null) return {next,skipped:[],outcome:'ready',missing:'lost'}
  return {next,skipped:[],outcome:next===LEAVES?'exhausted':'ready'}
}

export function heldLeaf(run:CounterDemo) {
  return run.outcome==='saved' && run.next!==null ? run.next-1 : undefined
}

export function leafStatus(run:CounterDemo,slot:number):LeafStatus {
  if (run.next===null) return 'unknown'
  if (slot===heldLeaf(run)) return 'reserved'
  if (run.skipped.includes(slot)) return 'skipped'
  if (slot<run.next) return 'spent'
  return slot===run.next?'next':'unused'
}

// The final reservation can still produce its signature after exhaustion
// has been recorded. A later call can only take the stateless path.
export function signingChoice(run:CounterDemo) {
  const held=heldLeaf(run)
  const candidate=held??run.next
  return candidate!==null && signingPath(candidate)==='stateful'?candidate:null
}

// The last issued signature can still be inspected while the saved
// counter points to a different leaf (or the end of this tree).
export function exampleCounter(run:CounterDemo) {
  if (run.outcome==='signed' && run.next!==null) return run.next-1
  return heldLeaf(run)??run.next
}

export function interrupted(run:CounterDemo) {
  return run.outcome==='crashed' || (run.missing==='failed' && run.outcome!=='stateless')
}

export function advanceDemo(run:CounterDemo, action:StateAction):CounterDemo {
  const {next}=run
  const held=heldLeaf(run)
  if (held!==undefined) {
    // An in-flight reservation has exactly two outcomes. Neither can
    // decrease the counter or start another stateful signing operation.
    if (action==='sign') return {...run,outcome:'signed'}
    if (action==='crash') return {...run,outcome:'crashed',skipped:[...run.skipped,held]}
    return run
  }
  if (action==='restore') return {...startDemo(null),missing:'restored'}
  if (action==='lose' && next!==null) return startDemo(null)
  if (next===null || next===LEAVES) {
    return action==='stateless' ? {...run,outcome:'stateless'} : run
  }
  if (action==='fail') return {...startDemo(null),missing:'failed'}
  if (action==='save') return {...run,next:next+1,outcome:'saved'}
  if (action==='exhaust') {
    // Fast-forward through normal saves and signatures, retaining skips.
    let current=run
    for (let i=next;i<LEAVES;i++) current=advanceDemo(advanceDemo(current,'save'),'sign')
    return {...current,outcome:'exhausted'}
  }
  return run
}

// The URL names the starting example. Reading a different proof or
// selecting a leaf in the drawing never edits the simulated counter.
export function stateHref(counter:StateCounter) {
  return signingHref(counter)+'/state'
}
export function stateLocation(hash:string) {
  const match=/^#signing(?:\/([0-7]|stateless(?:\/exhausted)?))?\/state$/.exec(hash)
  if (!match) return
  return match[1]==='stateless'?null:match[1]==='stateless/exhausted'?LEAVES:Number(match[1]??0)
}
