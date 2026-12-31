// Released grit and chips have their own clocks. The ram is allowed to
// stop halfway through a plume. Only launches which have already happened
// at the *current damaged pose* can continue. A timeline seek discards
// these clocks, a lift or a new loading stroke preserves them.
import {clamp} from '../../../src/core.js'

function runouts(d){
  const {motion:m,tables,life,clock,meta}=d
  if(!m||!life||!tables.motion)return null
  const {shape:[frames,n],scale}=tables.motion
  const out=[]
  const R=meta.die+({marbles:1.26,claybrick:4.37,cups:2.39,dragee:1.63}[meta.id]||1.)
  const hz=(frames-1)/clock[4*frames-4]
  // No future split may occur on this branch. Work backwards from each
  // surviving piece until its last exit from the loaded footprint. Never
  // pull a new daughter through the surface before its parents have split.
  for(let i=0;i<n;i++){
    if(life[2*i+1]<frames)continue
    let away=frames,j=(n*(frames-1)+i)*7,last=0
    const x=m[j]*scale[0],z=m[j+2]*scale[2],y=m[j+1]*scale[1]
    if(x*x+z*z<=R*R)continue
    for(let k=frames-1;k>=life[2*i];k--,j-=n*7){
      const u=m[j]*scale[0],v=m[j+2]*scale[2],w=m[j+1]*scale[1]
      if(u*u+v*v<=R*R)break
      if(!last&&(u-x)**2+(w-y)**2+(v-z)**2>.014)last=Math.min(frames-1,k+Math.ceil(hz*.16))
      away=k
    }
    if(away>=last)continue
    // If a piece was already near the rim in the intact object, wait for
    // an actual outward impulse rather than just using its radial position.
    const step=Math.max(1,Math.floor(.013*hz))
    for(;away<last;away++){
      const a=(away*n+i)*7,b=(Math.max(life[2*i],away-step)*n+i)*7
      const speed=Math.hypot((m[a]-m[b])*scale[0],(m[a+1]-m[b+1])*scale[1],(m[a+2]-m[b+2])*scale[2])
      if(meta.id==='cups'){
        // The wide single cup already overhangs the ram before contact.
        // Only a shard actually flung out of the filling can coast freely.
        const radial=k=>Math.hypot(m[k]*scale[0],m[k+2]*scale[2])
        if(speed<.51||radial(a)-radial(b)<.24||away<meta.start)continue
      }
      if(speed>.119&&clock[4*away]>(meta.start&&meta.start<10?meta.start:0))break
    }
    if(away<last)out.push({i,birth:away,end:last})
  }
  return {n,hz,paths:out}
}

export function looseMatter(d){
  if(!d.grainRange||d.meta.detached||!['marbles','claybrick','cups','dragee'].includes(d.meta.id))return null
  return new Loose(d)
}
class Loose{
  constructor(d){
    this.data=d
    this.info=d.grainRange
    this.hz=d.meta.grainHz
    this.ticks=new Float64Array(this.info.length/5)
    this.bodies=runouts(d)
    if(this.bodies)this.poses=new Float64Array(this.bodies.n)
    this.reset(0)
  }
  reset(time){
    this.ticks.fill(-1)
    this.poses?.fill(-1)
    this.fines=this.frames=null
    this.last=time
    this.checked=-1;this.moving=0
    this.active=false
    this.independent=false
  }
  step(dt,s){
    const time=Math.max(this.last,s.cursor,s.bed?.time||0)
    const parked=s.mode==='rest'||s.mode==='lifting'||s.lift>0
    const distance=time-this.last
    const delta=parked?Math.max(distance,dt*s.speed):distance
    if(delta>distance+1e-6&&time>s.contact)this.independent=true
    this.last=time
    if(!this.independent||(!distance&&!this.active&&this.checked===time))return false
    this.checked=time
    let moving=false,dirty=false,offset=false
    const {info,ticks,hz,bodies}=this
    let n=0
    for(let i=0;i<ticks.length;i++){
      const birth=info[5*i]/hz
      if(time+1.e-8<birth)continue
      const end=birth+(info[5*i+1]-1)/hz
      if(time>=end)continue
      const t=ticks[i]<0?Math.max(time,birth):ticks[i]
      const after=ticks[i]<0&&distance>0?delta*clamp((time-birth)/distance):delta
      const next=Math.min(end,Math.max(time,ticks[i]<0&&distance>0?birth+after:t+after))
      if(next!==ticks[i])dirty=true
      if(next>time+1.e-7)offset=true
      if(next<end){moving=true;n++}
      ticks[i]=next
    }
    this.fines=offset?ticks:null
    if(bodies){
      const {paths,hz}=bodies,f=time*hz
      let shifted=false
      const live=this.frames
      const previous=live?live.slice():null
      this.poses.fill(f)
      for(const {i,birth,end} of paths){
        if(f<birth||f>=end)continue
        const t=previous?.[i]??-1
        const from=t>=birth?t:Math.max(birth,f-distance*hz)
        const left=distance>0?clamp((f-birth)/(distance*hz)):1
        const next=Math.min(end,Math.max(f,from+delta*left*hz))
        this.poses[i]=next
        if(next>f+.000001)shifted=true
        if(next<end){moving=true;n++}
        if(next!==t)dirty=true
      }
      this.frames=shifted?this.poses:null
    }
    this.moving=n
    this.active=moving
    return dirty
  }
}
