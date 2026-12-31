import {sample} from './source.js'

// The descending branch is irreversible. An operator can catch the ram
// while it is being withdrawn and load the same bed a second time. The
// cylinder may then run backwards along its elastic unloading branch,
// but a broken particle can never join its neighbours again. Retain its
// own forward-only material clock and apply the current tool clearance
// independently. Whole parts with elastic recovery have their own solve.
export function retainedBed(d){
  const {id}=d.meta
  if(!['marbles','claybrick','cups','gummy','dragee','chips'].includes(id)
      &&!(id==='crayons'&&!d.pastel))return null
  return new Bed(d)
}
class Bed{
  constructor(d){
    this.data=d
    this.frame={}
    this.reset(0)
  }
  reset(t){
    this.time=t
    this.enabled=false
    this.caught=false
  }
  step(dt,stroke,previous){
    if(!this.enabled)return false
    const {cursor,bottom,release,duration,speed,mode}=stroke
    if(cursor<bottom){this.time=cursor;return false}
    if(cursor<previous-1e-7&&previous>bottom)this.caught=true
    const t=this.time,travel=cursor-previous
    let next=Math.max(cursor,t)
    // Complete the last short avalanche with the tool still parked.
    // Until the real upstroke starts, don't release the remaining load.
    const stop=this.caught?duration:release
    if(t>=bottom-1e-7&&t<stop&&(this.caught||mode==='rest'||t>previous+.00001)){
      const step=mode==='cycle'&&travel>0?travel:dt*speed
      next=Math.max(next,Math.min(stop,t+step))
    }
    this.time=next
    return next!==t
  }
  ahead(t){return Math.max(0,this.time-t)}
  pose(s,bottom){
    if(s.t<bottom||this.time<=s.t+.0000001)return s
    const state=sample(this.data,this.time,this.frame)
    s.reseat=s.gap<state.gap-.0001
    s.t=state.t
    s.i=state.i
    return s
  }
}
