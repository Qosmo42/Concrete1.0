import {clamp} from '../../src/core.js'
import {sample} from './source.js'

// A moving hand specifies a demanded die gap. The ram can take up slack
// quickly, but a fragile layer must still fail in a finite time. Adapt the
// speed limit to the time distribution of the actual instabilities. Time
// itself is never interpolated across a reversal of the recorded ram.
export function resistance(stroke){
  const {clock:c,meta}=stroke.data
  const intervals=[...(meta.free||[])]
  for(const e of meta.events||[]){
    if(['buckle','collapse','fold','snap','burst','shatter','valve'].includes(e.kind)){
      intervals.push([e.t-.023,e.t+.064])
    }
  }
  const pace=new Float64Array(c.length/4)
  const peak=Math.max(30,meta.peak||0)
  const energy=Math.max(.012,c[c.length-1])
  const duration=stroke.bottom-stroke.contact
  const web=meta.id==='claybrick'&&meta.free?.[0]
  for(let i=1;i<pace.length;i++){
    const t=c[i*4],v=c[(i-1)*4],dt=t-v
    // Free slack moves quickly. Under load limit the rate by both the
    // current force and the share of work done by this increment. This
    // keeps catches audible without delaying small changes of direction.
    const work=Math.max(0,c[4*i+3]-c[4*i-1])
    const load=Math.sqrt(clamp(c[4*i+2]/peak))
    const dissipation=clamp(work*duration/(energy*dt*1.83))
    const contact=t>=stroke.contact-.013&&t<stroke.contact+.127
    let cap=contact?1.81:clamp(4.29-1.23*load-1.26*Math.sqrt(dissipation),1.97,4.29)
    if(meta.id==='forge'&&c[4*i+2]<1.)cap=5.63
    for(const [a,b]of intervals){
      if(t>=a-.019&&b>=v)cap=Math.min(cap,1.84,Math.max(.56,(b-a)/.081))
    }
    // An instant lever throw must still resolve a brick's web fractures
    // and the hard follow-up contacts of the two rows of apertures.
    if(web){
      const delta=t-web[0]
      cap=Math.min(cap,delta<-.075?2.91:delta<.417?1.12:delta<1.35?1.94:2.52)
    }
    if(meta.id==='bearing'&&meta.hard&&t<=meta.start)cap=Math.min(cap,2.86)
    // A tiny part of commanded travel may account for almost the entire
    // experiment (e.g. the ball bearing). Preserve the fracture apex.
    const rate=t<stroke.contact-.011?9.7:t>=stroke.release?6.1:cap
    pace[i]=pace[i-1]+dt/rate
  }
  return pace
}
function arrival(stroke,at){
  const {pace:p}=stroke
  const j=sample(stroke.data,at,stroke.scratch).i
  const k=Math.min(p.length-2,Math.floor(j))
  return p[k]+(p[k+1]-p[k])*(j-k)
}
export function approach(stroke,at,seconds){
  const {pace:p,data:{clock:c}}=stroke
  const old=arrival(stroke,stroke.cursor),end=arrival(stroke,at)
  if(Math.abs(old-end)<=seconds)return at
  const i=old+Math.sign(end-old)*seconds
  let l=0,r=p.length-1
  while(r-l>1){const m=(l+r)>>1;if(p[m]<=i)l=m;else r=m}
  return c[4*l]+(c[4*r]-c[4*l])*(i-p[l])/(p[r]-p[l])
}

export function crossing(c,i,gap){
  const h=c[i-3]
  const f=clamp((gap-h)/(c[i+1]-h))
  return c[i-4]+f*(c[i]-c[i-4])
}
export function goal(stroke,value){
  const {data:{clock:c},cursor,top,min,bottom,contact,gap:actual}=stroke
  value=clamp(value)
  const gap=value===1?min:top-value*(top-min)
  if(cursor>=bottom){
    // Manual lifting at the lower stop stays on the independent ram.
    // Never start the automatic extraction just by moving off the stop.
    if(cursor===bottom||gap>=actual)return {value,at:cursor,lift:Math.max(0,gap-actual)}
    // A hand can also catch the automatic return. Only sample the elastic
    // part of the return, down to the seated gap, never the failure path.
    if(gap===min)return {value,at:bottom,lift:0}
    for(let i=4*(Math.ceil(sample(stroke.data,cursor,stroke.scratch).i));i>=4&&c[i]>=bottom;i-=4){
      if(c[i+1]>c[i-3]&&c[i-3]<=gap&&c[i+1]>=gap)
        return {value,at:clamp(crossing(c,i,gap),bottom,cursor),lift:0}
    }
    return {value,at:bottom,lift:Math.max(0,gap-min)}
  }
  if(value===1)return {value,at:bottom,lift:0}
  if(gap>actual&&cursor>contact)return {value,at:cursor,lift:gap-actual}
  if(cursor>contact&&Math.abs(gap-actual)<1e-6)return {value,at:cursor,lift:0}
  return {value,at:stroke.nextTimeAt(gap),lift:0}
}
