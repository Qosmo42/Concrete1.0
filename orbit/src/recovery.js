import {releaseTimber} from './physics/splitting.js'
import {winding} from './physics/winding.js'
import {clamp} from '../../src/core.js'
import {exposure} from './material-time.js'
import {between} from './source.js'

// Build the four interpolation weights on either side of the exact
// reversal and at the current age of the springback. Each trajectory has
// a different travel to detachment. Register this contact front first, so
// the surface won't start pulling away at an intermediate ram position.
function interval(r,k,h){
  const [a,b,w]=between(r.h,h)
  const start=r.h.length*k
  return [start+a,start+b,w]
}
function value(v,[a,b,w]){
  return v[a]+(v[b]-v[a])*w
}
function held(data,state,r,lift,motion){
  const strength=exposure(motion,lift)
  if(!r||!motion?.dwell||!motion.dwell.level)return
  const {frame,ticks,seated}=motion.dwell
  const [a,b,weight]=between(r.frames,frame)
  const height=t=>r.meta.speed*(t<.037?.5*t*t/.037:t-.0185)
  const h=height(ticks/r.meta.hz)
  const x=interval(r,a,h),y=interval(r,b,h)
  const indices=[x[0],x[1],y[0],y[1]]
  const weights=[(1-x[2])*(1-weight),x[2]*(1-weight),(1-y[2])*weight,y[2]*weight].map(f=>strength*f)
  const f0=value(r.reaction,x)
  let force=f0+(value(r.reaction,y)-f0)*weight
  if(seated>0){
    // At the bottom there is a single, exact continuation. Subtract the
    // portion that has made it back onto the main clock, including the
    // corresponding reaction, before relaxing the remainder.
    const [i,j,u]=interval(r,r.frames.length-1,height(seated/r.meta.hz))
    indices.push(i,j);weights.push(-strength*(1-u),-strength*u)
    force/=Math.max(1e-4,r.reaction[i]+(r.reaction[j]-r.reaction[i])*u)
  }
  // The unloading branch is normalized to the force at reversal. Keep
  // the relaxed preload for the full lift. Fading the pose is independent
  // from this force and must not re-pressurize the ram on its way up.
  state.force*=1+(force-1)*motion.dwell.level
  if(strength)state.held={indices,weights}
}
// Once the copper imprint is complete the magnetic pole lifts the ball.
// For an independent hand lift, use the same unloading branch by distance.
// Adjust the shape sample only. The user's clock and lift do not advance.
function pickupPose(data,s){
  const c=data.clock,contact=data.meta.events.find(e=>e.kind==='bottom')
  if(!contact||s.t<contact.t-.000001)return false
  const t0=data.meta.events.find(e=>e.kind==='release').t
  let lo=0,hi=c.length/4-1
  while(hi-lo>1){
    const m=(lo+hi)>>1
    if(c[m*4]<t0||c[m*4+1]<s.gap)lo=m
    else hi=m
  }
  const a=lo*4,b=hi*4
  const u=clamp((s.gap-c[a+1])/Math.max(1.e-9,c[b+1]-c[a+1]))
  const mix=i=>c[a+i]+u*(c[b+i]-c[a+i])
  s.poleTime=mix(0)
  s.i=lo+u
  s.force=mix(2)
  s.work=mix(3)
  return true
}
// In the middle of a stroke the pickup magnet is still off. Load and
// height decay together until the upper pole separates from the tool.
function springOff(data,s,lift){
  const at=data.meta.height-s.materialGap
  if(at<=0){s.force=0;return}
  const [a,b,f]=between(data.steps,at),m=data.tables.setback.shape[1]
  const h=data.rise[a]+f*(data.rise[b]-data.rise[a])
  const x=clamp(lift/Math.max(h,.00000001))*(m-1),j=Math.min(m-2,Math.floor(x)),t=x-j
  const indices=[a*m+j,a*m+j+1,b*m+j,b*m+j+1]
  const weights=[(1-f)*(1-t),(1-f)*t,f*(1-t),f*t]
  const read=column=>weights.reduce((v,w,k)=>v+w*data.setback[indices[k]*4+column],0)
  const center=read(1),cap=read(2),alpha=Math.min(h,lift)/Math.max(.00000001,center+cap)
  s.force*=clamp(read(0))
  s.work=Math.max(0,s.work-read(3))
  s.coin={indices,weights,center:center*alpha,cap:cap*alpha}
}
// Unloading snapshots for the assembled hollow shells. Interpolate the
// distance from reversal to separation first. A force ratio sampled at
// the same fractional distance is well-behaved even after a snap.
function stackOff(d,s,lift){
  const depth=d.meta.height-s.materialGap
  if(depth<=0||s.force<=0){s.force=0;return}
  const [a,b,u]=between(d.absFrame,s.i)
  const sample=(o,step,x=0)=>o[a*step+x]+u*(o[b*step+x]-o[a*step+x])
  const size=d.tables.absRatio.shape[1]
  const ratio=s.force/Math.max(.0001,sample(d.absGive,2,1))
  const g=Math.min(depth,sample(d.absGive,2)*clamp(ratio,.725,1.249))
  const contact=clamp(lift/Math.max(.000001,g))*(size-1)
  const j=Math.min(size-2,Math.floor(contact)),v=contact-j
  const entries=[a*size+j,a*size+j+1,b*size+j,b*size+j+1]
  const weights=[(1-u)*(1-v),(1-u)*v,u*(1-v),u*v]
  const get=k=>entries.reduce((q,t,i)=>q+d.absRatio[2*t+k]*weights[i],0)
  s.work=Math.max(0,s.work-.001*s.force*g*get(1))
  s.force*=clamp(get(0))
  s.stack={entries,weights,g}
}
// Each column unloads independently. A column with more elastic travel
// can still be in contact after the shorter one has separated. The energy
// recovered from each spring is the integral of its linearly falling load.
function releaseMetal(d,s,lift){
  const first=Math.floor(s.i),mix=s.i-first,last=Math.min(d.clock.length/4-1,first+1)
  const field=(v,n,j)=>v[n*first+j]*(1-mix)+v[n*last+j]*mix
  const slab=!!d.parallelLoad
  const count=slab?d.tables.parallelLoad.shape[1]:d.meta.layout.length
  const elastic=new Float64Array(slab?d.meta.coins.length:count)
  const depth=new Float64Array(count)
  let energy=0,force=0
  const reaction=slab?d.parallelLoad:d.perBore
  if(slab){
    for(let j=0;j<elastic.length;j++){
      const e=field(d.elastic,elastic.length,j)
      elastic[j]=e;depth[d.meta.coins[j].column]+=e
    }
  }
  for(let k=0;k<count;k++){
    const f=field(reaction,count,k)
    if(!slab){
      // Limit rebound to the actual embedment at this stage.
      const maxLoad=d.meta.aluminum?30800:48600
      const push=field(d.bolts,count*8,k*8)
      depth[k]=Math.min(.133,.133*Math.sqrt(clamp(f/maxLoad)),Math.max(0,push))
    }
    const shift=clamp(lift/Math.max(1e-12,depth[k]))
    const recovery=depth[k]*shift
    energy+=.001*f*recovery*(1.-shift*.5)
    force+=f*(1.-shift)
    if(!slab)elastic[k]=recovery
    else depth[k]=shift
  }
  if(slab)for(let k=0;k<elastic.length;k++)elastic[k]*=depth[d.meta.coins[k].column]
  s.metal=elastic
  s.work=Math.max(.0,s.work-energy)
  s.force=Math.min(s.force,Math.max(0.,force))
}

export function suspension(data,s,lift,age=lift,motion=null){
  s.coin=null;s.metal=null;s.poleTime=s.t
  s.spring=0
  s.detached=null;s.reseat=false;s.temperature=null
  s.stack=null
  s.materialGap=s.gap;s.lift=lift;s.recovery=null
  s.held=null;s.fluid=motion?{delays:motion.delays,dwell:motion.dwell,wave:motion.wave}:null;s.version=motion?.changed||0
  s.helix=null;s.oscillation=null;s.woodGive=0
  if(data.deflect&&data.gaugeLength){s.gap+=lift;return winding(data,s)}
  held(data,s,data.dwell,lift,motion)
  if(lift<=0)return s
  s.gap+=lift
  if(data.meta.id==='timber')return releaseTimber(data,s,lift)
  if(data.thermalGive){
    const f=Math.floor(s.i)*2,a=data.thermalGive[f]
    const b=data.thermalGive[Math.min(f+2,data.thermalGive.length-2)]
    const travel=a+(b-a)*(s.i%1)
    s.spring=Math.min(travel,lift)
    const recovered=clamp(s.spring/Math.max(travel,1.e-9))
    s.work=Math.max(0,s.work-s.force*s.spring*(1-.5*recovered)*.001)
    s.force=travel>1.e-9?s.force*(1-recovered):0
    return s
  }
  if(data.parallelLoad||data.perBore){releaseMetal(data,s,lift);return s}
  if(data.setback){
    if(!pickupPose(data,s))springOff(data,s,lift)
    return s
  }
  if(data.absFrame){stackOff(data,s,lift);return s}
  const r=data.unload
  if(!r||s.i<r.frames[0]){s.force=0;return s}
  const [a,b,u]=between(r.frames,s.i)
  const ga=data.clock[4*r.frames[a]+1],gb=data.clock[4*r.frames[b]+1]
  const weight=Math.abs(gb-ga)<.4?u:clamp((s.materialGap-ga)/(gb-ga))
  const g=r.separate
  const knee=g[a]+(g[b]-g[a])*weight
  const contact=Math.min(1,Math.min(age,lift)/Math.max(.00001,knee))
  const travel=k=>g[k]*contact
  let free=contact>=1?Math.max(0,age-knee):0
  const sampleRise=q=>{
    const x=value(r.rise,interval(r,a,travel(a)+q))
    const y=value(r.rise,interval(r,b,travel(b)+q))
    return x+weight*(y-x)
  }
  // The rod can stop with the pad still beneath it. As the free surface
  // expands, limit its relaxation by the remaining actual clearance.
  if(free&&sampleRise(free)>lift){
    let lo=0,hi=free
    for(let j=0;j<16;j++){
      const t=(lo+hi)*.5
      if(sampleRise(t)<lift)lo=t
      else hi=t
    }
    free=lo
  }
  const x=interval(r,a,travel(a)+free),y=interval(r,b,travel(b)+free)
  const indices=[x[0],x[1],y[0],y[1]]
  const weights=[(1-x[2])*(1-weight),x[2]*(1-weight),(1-y[2])*weight,y[2]*weight]
  const f0=value(r.reaction,x)
  const force=f0+(value(r.reaction,y)-f0)*weight
  const mean=(1-weight)*g[a]+weight*g[b]
  // A fast operator can withdraw faster than the free surface moves.
  // Fade the recorded force over the last fraction of a millimetre.
  const lead=Math.max(0,lift-age)
  const finish=clamp((mean-lift)/Math.min(.63,Math.max(.00001,mean)))
  s.force*=clamp(force)*finish*clamp(1-lead/.31)
  s.recovery={indices,weights,age,free,a,b,weight}
  return s
}

// The data arrays are immutable. Project directly on top of the current
// loading state in WebAssembly. The sparse corrections protect local
// buckles near the rim that carry little total energy in the basis.
export function modalFields(w,data,names){
  if(!data.unload)return ()=>0
  const sets=[data.unload,data.dwell].filter(Boolean)
  const dims=names.map(k=>{
    const rows=sets.map(r=>r.tables[k+'Mode'].shape)
    return [rows.reduce((s,r)=>s+r[0],0),rows[0][1]]
  })
  if(!w.reserve(dims[0][1],dims[0][0],dims[1][1],dims[1][0]))throw Error('回弹数据超出容量')
  const apply=names.map((key,id)=>{
    const [rank,n]=dims[id]
    const buf=w.memory.buffer
    const basis=new Int16Array(buf,w.vectorSlot(id,0),n*rank)
    const coeff=new Float32Array(buf,w.vectorSlot(id,1),rank)
    const delta=new Float32Array(buf,w.vectorSlot(id,2),n)
    let row=0
    const fields=sets.map(r=>{
      const m=r.tables[key+'Mode'].shape[0],start=row
      basis.set(r[key+'Mode'],start*n);row+=m
      const mix=r[key+'Mix'],offset=r[key+'Start'],idx=r[key+'Index'],patch=r[key+'Patch']
      return {
        project({indices,weights}){
          for(let j=0;j<indices.length;j++){
            const a=weights[j],p=indices[j]*m
            for(let k=0;k<m;k++)coeff[start+k]+=a*mix[p+k]
          }
        },
        correct({indices,weights}){
          for(let j=0;j<indices.length;j++){
            const f=.25*weights[j],p=indices[j]
            if(f)for(let k=offset[p],end=offset[p+1];k<end;k++)delta[idx[k]]+=f*patch[k]
          }
        }
      }
    })
    return ({recovery,held})=>{
      coeff.fill(0)
      if(recovery)fields[0].project(recovery)
      if(held)fields[1].project(held)
      w.applyModes(id)
      if(recovery)fields[0].correct(recovery)
      if(held)fields[1].correct(held)
    }
  })
  return s=>{
    if(!s.recovery&&!s.held)return 0
    for(const f of apply)f(s)
    return 1
  }
}
