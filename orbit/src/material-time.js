import {sample} from './source.js'
import {clamp,smooth} from '../../src/core.js'

// The operator can arrest the hydraulic cylinder. A pressure hold still
// permits redistribution inside the specimen. The inspection controls,
// in contrast, stop every clock and can step the experiment backwards.
export class MaterialTime{
  constructor(data){
    this.data=data
    this.wet=data.unload.meta.wet
    if(this.wet)this.delays=new Float32Array((data.clock.length>>2)+1)
    this.clear()
  }
  clear(){
    this.active=false;this.changed=(this.changed||0)+1
    this.dwell=null;this.wave=null;this.relax=0
    this.delays?.fill(0)
  }
  // The programmed cycle itself contains a short bottom dwell. The
  // operator may have already spent some or all of that time here. Rejoin
  // the cycle at the same age and remove just the displacement now shared
  // by the two trajectories. Never skip moving ram positions.
  resume(stroke){
    const d=this.dwell
    if(!d||d.seated!=null||stroke.lift>0||Math.abs(stroke.cursor-stroke.bottom)>.00001)return
    if(Math.abs(d.frame-sample(this.data,stroke.bottom).i)>.002)return
    const {hz}=this.data.dwell.meta
    let limit=stroke.release
    const c=this.data.clock
    for(let j=4*(Math.round(d.frame)+1);j<c.length&&c[j]<=limit+.0001;j+=4){
      if(Math.abs(c[j+1]-stroke.min)>.00001){limit=c[j-4];break}
    }
    if(limit<=stroke.bottom)return
    d.seated=Math.max(0,Math.min(d.ticks,(limit-stroke.bottom)*hz))
    stroke.cursor=stroke.bottom+d.seated/hz
    this.changed++
  }
  advance(dt,stroke,previous){
    if(!this.active)return false
    const {lift,cursor,mode,command}=stroke
    if(cursor<=stroke.contact)return false
    const {data}=this,r=data.unload
    const old=this.relax,hz=r.meta.hz
    const next=lift>0?Math.min(r.h.at(-1)+r.separate.at(-1),old+dt*r.meta.speed):0
    this.relax=next
    let changed=next!==old
    const current=sample(data,cursor)
    const frame=current.i
    const elapsed=Math.max(0,cursor-previous)
    const isHeld=mode==='rest'&&!command&&lift<=0&&cursor<=stroke.bottom+.0001
    // Only births at or before this stop can keep falling. Once the
    // piston resumes its motion, newly ejected drops have zero offset.
    if(this.delays&&(isHeld||lift>0||command)&&elapsed<dt){
      const i=frame-data.meta.start
      const extra=hz*(dt-elapsed)
      for(let j=Math.max(0,Math.floor(i)-14);j<=Math.ceil(i);j++){
        const q=this.delays[j]
        if(q<16){this.delays[j]=Math.min(16,q+extra);changed=true}
      }
    }
    const run=(obj,fading)=>{
      if(!obj)return null
      const t=Math.min(135,obj.ticks+dt*hz)
      if(t!==obj.ticks){obj.ticks=t;changed=true}
      if(fading){
        obj.level*=Math.exp(-elapsed*16.-dt*5.6)
        changed=true
        if(obj.level<.002)return null
      }
      return obj
    }
    if(isHeld&&data.dwell&&(!this.dwell||Math.abs(this.dwell.frame-frame)>.002)){
      this.dwell={frame,ticks:0,level:1}
    }
    if(lift>0&&this.wet&&!this.wave){
      this.wave={frame,ticks:this.dwell?.ticks||0,level:1}
    }
    if(lift===0){
      this.dwell=run(this.dwell,!isHeld)
      const d=this.dwell
      if(d?.seated!=null&&elapsed>0)d.seated=Math.min(d.ticks,(Math.min(cursor,stroke.release)-stroke.bottom)*hz)
    }
    if(this.wave)this.wave=run(this.wave,lift===0)
    if(changed)this.changed++
    return changed
  }
}

// A general-purpose hold is valid only while the pressure source stays
// on this part of the forming path. The excess relaxes over a short stroke
// when the operator applies power again.
export function exposure(state,lift){
  if(!state?.dwell)return 0
  return clamp(state.dwell.level*(1-smooth(.02,9.,lift)))
}
