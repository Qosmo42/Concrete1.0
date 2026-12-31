import {sample} from './source.js'
import {Cooling} from './physics/cooling.js'
// A single loss of support starts free motion on this family of tests. The
// ram may stop or lift at any time. After onset, a blocking stroke can only
// move down as fast as the already computed debris clearance. The travelling
// time of a falling chip does not depend on input event frequency.
export function freeFlight(data){
  const m=data.meta
  if(m.detached)return new Detached(data)
  if(!(m.id==='bowling'||m.id==='timber'||m.id==='bearing'&&m.hard)||!Number.isFinite(m.start))return null
  return new Flight(m.start,m.seconds)
}
class Flight{
  constructor(start,duration){
    this.start=start
    this.end=duration
    this.buffer={}
    this.reset(0)
  }
  reset(t){
    this.engaged=false
    this.time=t
  }
  get running(){return this.engaged&&this.time>=this.start&&this.time<this.end-1e-6}
  ahead(cursor){
    return this.time>=this.start?Math.max(0,this.time-cursor):0
  }
  limit(cursor,t,dt,speed){
    if(t<=this.start||t<=cursor)return t
    const frontier=Math.max(cursor,this.start,this.time)
    return Math.min(t,frontier+dt*speed)
  }
  step(dt,s){
    if(!this.engaged||s.cursor<this.start)return false
    const previous=this.time,rate=s.speed
    const from=Math.max(this.start,previous)
    const paired=s.mode!=='rest'&&s.mode!=='lifting'&&s.lift<=0
    let t
    if(paired){
      // In an uninterrupted cycle the two clocks agree exactly.
      t=s.cursor+(s.skew||0)
    }else{
      const clock=s.sound.fall?.(from,rate,this.start)
      t=clock??(from+rate*dt)
    }
    this.time=Math.min(this.end,Math.max(previous,s.cursor,t))
    return this.time!==previous
  }
  pose(take,s,bottom){
    if(s.t<this.start||this.time<=s.t)return s
    const fly=sample(take,this.time,this.buffer)
    // In the first milliseconds of a fracture the ram recoils slightly.
    // Keep the live plate outside this clearance when the handle arrests.
    if(this.time<=bottom)s.gap=Math.max(s.gap,fly.gap)
    if(s.lift<=0)s.force=fly.force
    s.work=fly.work
    s.t=fly.t;s.i=fly.i
    return s
  }
}

// Successive detachments from an otherwise supported stack. Releasing
// the lever keeps only parts that have already let go in motion. Scrubbing
// a recording reconstructs all clocks from its time, including the fines.
class Detached {
  constructor(d){
    const n=(d.meta.half||d.meta.bodies||0)+(d.meta.splits?.length||0)
    this.start=Infinity
    this.bodies=d.meta.detached
    this.paths=this.bodies.map(([i,birth,end])=>({i,birth,end}))
    const size=d.grainRange?.length/5||0
    this.fines=new Float64Array(size)
    this.part=new Float64Array(n).fill(-1)
    this.thermal=d.heatStore?new Cooling(d):null
    for(let k=0;k<size;k++){
      const j=k*5
      const birth=d.grainRange[j]/d.meta.grainHz
      this.paths.push({i:k,birth,end:birth+Math.min(.829,(d.grainRange[j+1]-1)/d.meta.grainHz),grain:true})
    }
    this.version=0
    this.reset(0)
  }
  reset(t){
    this.engaged=false
    this.active=false
    this.thermal?.reset(t)
    this.last=t
    this.version++
    for(const p of this.paths){
      const a=p.grain?this.fines:this.part
      a[p.i]=t>=p.birth?t:-1
      if(t>=p.birth&&t<p.end)this.active=true
    }
  }
  get running(){return this.engaged&&this.active}
  ahead(){return 0}
  limit(cursor,t){return t}
  step(dt,s){
    if(!this.engaged)return false
    const base=s.cursor,previous=this.last
    const travel=Math.max(0,base-previous)
    const paired=s.mode!=='rest'&&s.mode!=='lifting'&&s.lift<=0
    const amount=paired?travel:dt*s.speed
    this.last=base
    let changed=false,active=false
    for(const p of this.paths){
      const a=p.grain?this.fines:this.part
      if(base<p.birth&&a[p.i]<0)continue
      if(a[p.i]>=p.end){
        if(base>a[p.i])a[p.i]=base
        continue
      }
      const old=a[p.i]
      let t
      if(old<0){
        // Retain the portion of this time step following the event.
        const fraction=travel>1e-8?Math.min(1,(base-p.birth)/travel):1
        t=paired?base:p.birth+fraction*amount
      }else t=old+amount
      if(paired&&Math.abs(t-base)<1e-7)t=base
      a[p.i]=Math.min(t,Math.max(p.end,base))
      changed||=a[p.i]!==old
      active||=t<p.end
    }
    this.active=active
    if(this.thermal?.step(dt,s,previous))changed=true
    if(changed)this.version++
    if(!paired)s.sound.falling?.(this.part,s.speed)
    return changed
  }
  pose(take,s){
    s.detached=this
    return s
  }
}
