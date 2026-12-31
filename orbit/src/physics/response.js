import {clamp} from '../../../src/core.js'
import {sample} from '../source.js'
import {looseMatter} from './loose.js'

// Rates are authored visual responses, in mm and seconds. None of these
// residual effects add work, restart a collapse or lower a stopped ram.
// The damped impulse is limited to the loaded piece. The supports, die
// and contact faces never take part in it.
const modes={
  can:[.238,15.4,8.2,.051],flask:[.183,12.9,7.28,.036],
  helmet:[.144,17.3,11.3,.028],copper:[.162,11.8,8.45,.029],
  forge:[.046,9.1,14.5,.123],coins:[.037,16.8,18.6,.013],
  studs:[.064,14.2,12.9,.024],bricks:[.23,10.4,7.36,.065],
  claybrick:[.058,16.2,11.3,.061],chips:[.17,9.6,12.6,.083],
  marbles:[.036,18.7,14.3,.014],bowling:[.077,12.5,8.87,.019],
  crayons:[.195,7.1,7.34,.217],cups:[.113,8.2,6.4,.182],
  dragee:[.126,9.8,8.2,.089],napkins:[.128,4.4,5.01,.09]
}
const passive=[0,8,8,0]
export class Response{
  constructor(d){
    this.id=d.meta.id
    this.mode=modes[this.id]||passive
    this.loose=looseMatter(d)
    this.tmp={}
    this.time=0
    this.reset(0)
  }
  reset(t){
    this.run=false;this.previousHeight=null;this.valid=false
    this.loose?.reset(t)
    this.idle=0;this.air=0;this.velocity=0
    this.load=0;this.heat=0
    this.rattle=0;this.sway=0;this.slump=0
    this.ring=0;this.hold=0;this.power=0;this.relaxation=0
    this.pressed=false;this.shake=0;this.next=0
    this.phase=0;this.last=t;this.seat=false
    this.flow=null;this.sag=0;this.coat=0;this.creep=0;this.drain=0
  }
  // Reset only the inspection pause. When returning to the lever, keep
  // the ages of individual escaped pieces and the deformed bed.
  play(){this.valid=this.run=true}
  pause(){this.run=false}
  step(s,dt){
    if(!this.run||!dt)return false
    const fx=s.w?.motion??0
    const t=s.cursor
    const travel=Math.max(0,t-this.last)
    const moving=s.mode!=='rest'||!!s.command||(travel>.000001&&!s.done&&!s.seated)
    const elapsed=dt*s.speed
    const raw=sample(s.data,t,this.tmp)
    const height=raw.gap+s.lift
    const before=this.previousHeight??height
    const velocity=clamp(before-height,-.5-212*dt,.5+212*dt)/dt
    this.previousHeight=height
    const level=clamp(Math.sqrt(Math.max(0,raw.force)/Math.max(.01,s.maxLoad.at(-1))))
    const on=level>.00001&&s.lift<=.001
    const driving=moving&&Math.abs(velocity)>.002
    const load=on?level:0
    const seated=s.seated
    const impact=seated&&!this.seat&&(this.last<s.bottom-.000001||before>s.min+.005)
    const release=!moving&&this.pressed
    const coast=this.loose?.step(dt,s)||false
    const rate=clamp((Math.abs(this.velocity)+Math.abs(velocity))*.021)
    const arrest=release||impact
    const struck=on||!!this.loose?.moving||this.heat>.116&&s.lift<=.001
    const wake=impact?1:release&&struck?.44+.32*rate+.23*level:0
    if(impact&&s.w?.finish)s.sound.seal?.(this.id,level,this.velocity,s.speed)
    this.seat=seated
    this.velocity+=(velocity-this.velocity)*(1-Math.exp(-dt*28))
    this.load=load
    this.idle=moving?0:this.idle+dt
    this.time+=dt
    if(driving&&on)this.heat=Math.min(1,this.heat+travel*5)
    else this.heat*=Math.exp(-elapsed*.91)
    const parked=!moving||s.mode==='lifting'||s.lift>0
    // Slow the mist to a stop as the last dust settles. A new fracture
    // gets its own clock, with no puffs appearing on an unloaded surface.
    let event=false
    if(this.id==='marbles'){
      for(const q of s.data.meta.glass)if(this.last<q.breakAt&&t>=q.breakAt)event=true
      const start=s.bottom-.526
      if(this.last<start&&t>=start)event=true
    }
    if(event||t<s.contact||s.done)this.air=0
    else if(parked)this.air=Math.min(6,this.air+Math.max(0,elapsed-travel))
    else if(this.id!=='marbles')this.air*=Math.exp(-travel*6.)
    if(this.id==='cups'){
      // Let the exposed spread relax on a second, longer time scale,
      // including after the die lifts away. Only advance from an actual
      // opening of the coat. The previously exposed material stays down
      // when the operator resumes, avoiding a backwards jump at restart.
      const exposed=clamp((t-s.data.meta.cues[1].t)/.549)
      if(parked&&exposed>0){
        this.coat+=(exposed-this.coat)*(1.-Math.exp(-elapsed*1.73))
        this.creep+=(exposed-this.creep)*(1.-Math.exp(-elapsed*.312))
      }else if(travel>0){
        // Freshly expressed volume takes over the visible surface.
        this.coat*=Math.exp(-travel*1.18)
        this.creep*=Math.exp(-travel*.807)
      }
      if(t>=s.bottom&&s.lift+raw.gap>s.min+1.22)
        this.drain+=elapsed
      else if(t<=s.bottom)this.drain=0
    }
    if(this.id==='gummy'){
      // Continue the material velocity at a physical halt. The free
      // spans take the load, the outlet and grounded bends stay pinned.
      const active=parked&&t>s.data.meta.cues[2].t
      this.sag+=((active?1:0)-this.sag)*(1-Math.exp(-elapsed*(active?1.93:6.42)))
      if(active&&!this.flow)this.flow={age:0,strength:1}
      if(this.flow){
        this.flow.age+=elapsed
        if(!active)this.flow.strength*=Math.exp(-elapsed*10.3)
        if(!active&&this.flow.strength<.0008)this.flow=null
      }
    }
    this.pressed=moving
    this.last=t
    const [max,hz,loss,relief]=this.mode
    if(wake>.001){
      if(this.loose&&(release||impact))s.sound.debris?.(this.loose,this.id,s.speed)
      this.phase=0
      this.power=Math.max(wake,this.power*.73)
      this.shake=Math.min(1,.327*this.shake+wake)
      if(release&&!impact&&struck)s.sound.releaseStock?.(this.id,t,Math.max(.173,level),Math.max(rate,this.heat))
    }
    this.phase+=elapsed
    this.power*=Math.exp(-elapsed*loss)
    this.shake*=Math.exp(-dt*11)
    const angle=6.2831853*hz*this.phase
    this.ring=max*this.power*(.78*Math.sin(angle)+.346*Math.sin(1.46*angle))
    // A limited amount of creep just after arrest. The field is zero at
    // the two faces. Let it ease back into the capture on resumption.
    const target=!moving&&on?Math.min(1,.24+.766*load+.21*this.heat):0
    this.hold+=(target-this.hold)*(1-Math.exp(-elapsed*(target>this.hold?1.53:6.2)))
    this.relaxation=Math.min(.152,relief*.62)*this.hold*(s.seated?.31:1.)
    this.slump=relief*this.hold
    const motor=this.time*2*Math.PI
    this.rattle=on?load*(.37*Math.sin(6.37*motor)+.24*Math.sin(9.72*motor)+.36*Math.sin(3.09*motor)):0
    this.sway=this.shake*(.673*Math.sin(43*this.phase)+.327*Math.sin(87*this.phase))
    this.next+=dt
    // Do not include the ambient rack in Stroke.busy. A user can
    // initiate a new stroke immediately while the studio is moving.
    const render=fx!==0&&this.next>=1/30-.0006
    if(render||moving||coast)this.next=0
    if(render||arrest||moving)s.sound.room?.(fx!==0,load,moving,seated)
    return !!(render||coast||arrest)
  }
}
