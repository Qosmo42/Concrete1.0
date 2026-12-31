import {clamp,lerp,min,max,abs,PI,smooth,exp} from '../core.js';

import {timeScale} from './time.js';

// Units throughout the mechanics: mm, s, N, MPa (= N/mm²), J.
// Hydraulic chamber compliance and frame compliance are in series.
export const AREA=PI*50**2;
export const RAM_RATING=200000;
export const STEP=1/120;
const BULK=1380, LINE_LENGTH=460, FRAME_STIFFNESS=90000;
export const STIFFNESS=1/(LINE_LENGTH/(BULK*AREA)+1/FRAME_STIFFNESS);
const zero=()=>0;

// Damped hand following a linearly varying load, integrated exactly.
// The red maximum register comes from the force transducer. The black
// moving hand has inertia and cannot follow every millisecond crack.
const drag=23,omega2=1296,pole=Math.sqrt(omega2-drag*drag);
function gauge(s,from,to,dt){
  if(dt<1e-9)return;
  const slope=(to-from)/dt;
  const lag=2*drag/omega2*slope;
  const a=s.indicator-from+lag,b=s.needleRate-slope;
  const k=exp(-drag*dt),c=k*Math.cos(pole*dt),u=k*Math.sin(pole*dt)/pole;
  s.indicator=to-lag+a*c+(b+drag*a)*u;
  s.needleRate=slope+b*c-(drag*b+omega2*a)*u;
  if(s.indicator<=0||s.indicator>=1){s.needleRate=0;s.indicator=clamp(s.indicator)}
}
const labels={idle:'就绪',down:'空程',retract:'提锤',load:'加压',hold:'保压',limit:'到达限压',dwell:'保压',up:'回程',settle:'卸压',done:'完成'};
export function phaseLabel(phase){return labels[phase]||phase}

export class Drive {
  constructor(model){
    this.model=model;
    this.H=model.height;
    this.D=model.travel;
    this.pass=0;this.stop=model.stages?.[0]??this.D;
    this.clearance=model.clearance??clamp(this.H*.245,28,46);
    this.top=this.H+this.clearance;
    this.speed=this.ratedSpeed=model.speed??max(this.D/3.65,9);
    this.maximum=min(model.limit||RAM_RATING,RAM_RATING);
    this.limit=this.maximum;
    this.barriers=(model.barriers||[]).slice().sort((a,b)=>a-b);
    this.events=[];
    this.x=this.pump=-this.clearance;
    this.velocity=0;
    this.phase='idle';
    this.halt=0;this.wait=0;this.pressed=false;
    this.state={t:0,i:0,gap:this.top,d:0,rate:0,flow:0,indent:0,maxD:0,peak:0,stepPeak:0,force:0,area:0,stress:0,oil:0,energy:0,peakOil:0,stroke:0,phase:'idle',limit:this.limit,unloading:false,shake:0,indicator:0,needleRate:0,register:0,entry:0};
    this.history=[this.state];
    this.state.feed=this.ratedSpeed;
    this.crestTime=0;
    this.hit=Object.create(null);
    this.slowUntil=0;
    this.slowRate=1;
    this.isActive=false;
  }
  event(kind,gain=1,detail={}){
    const e={t:this.state.t,i:this.state.i,kind,gain,force:this.state.force,rate:this.state.rate,peak:this.state.peak,sequence:this.events.length,...detail};
    this.events.push(e);
    if(e.shake)this.state.shake+=e.shake;
    if(e.slow){
      this.slowRate=e.slow[0];this.slowUntil=e.t+e.slow[1];
    }
    return e;
  }
  once(id,kind,gain=1,detail={}){
    if(this.hit[id])return;
    return this.hit[id]=this.event(kind,gain,detail);
  }
  get scale(){
    return timeScale(this.state.t,this.slowRate,this.slowUntil);
  }
  start(){
    if(this.stream)return this.stream.command('start');
    if(this.phase==='idle'){
      this.phase='down';this.isActive=true;
      this.event('start',.72);
    }
    if(this.phase==='hold')this.event('valve',.31);
    this.pressed=true;this.halt=0;
  }
  hold(){
    if(this.stream)return this.stream.command('hold');
    if(this.phase==='retract'){this.pressed=false;return}
    if(this.phase==='down' ||this.phase==='load' || this.phase==='limit'){
      this.pressed=false;this.phase='hold';this.velocity=0;this.halt=0;this.event('valve',.41);
    }
  }
  release(){
    if(this.stream)return this.stream.command('release');
    if(['idle','up','done','settle'].includes(this.phase))return;
    this.pressed=false;this.wait=0;this.phase='up';this.velocity=0;
    this.event('release',.7,{shake:.22});
  }
  setFeed(multiplier){
    if(this.phase!=='idle'||!Number.isFinite(multiplier))return;
    this.speed=this.ratedSpeed*clamp(multiplier,.55,1.4);
    this.state.feed=this.speed;
  }
  setLimit(value){
    this.limit=clamp(value,min(10,this.maximum*.01),this.maximum);
    if(this.limit>(this.trippedAt??Infinity)+1.e-6)this.trippedAt=null;
    if(!this.state.i)this.state.limit=this.limit;
    this.stream?.command('setLimit',this.limit);
    this.halt=0;
  }
  resistance(x,v,s,elapsed=STEP){
    if(x<=0)return 0;
    const m=this.model;
    return max(0,m.force(min(this.D,x),v,s,elapsed));
  }
  // Substep integration resolves force maxima at both sides of a crack,
  // even when the post-fracture force has already gone to zero by frame end.
  integrate(s,x,f){
    const depth=max(0,x),force=clamp(f,0,this.limit);
    s.energy+=.0005*(this.lastForce+force)*max(0,depth-this.lastDepth);
    if(force>s.stepPeak){
      s.stepPeak=force;
      s.crestD=depth;
      s.crestWork=s.energy;
    }
    this.lastForce=force;this.lastDepth=depth;
  }
  // Oil introduced by the metering valve first takes up elastic deflection.
  // Bracket the first equilibrium, including a relief valve, without stepping
  // past a local buckling maximum. The material law may have several peaks.
  compress(dt,s,elapsed){
    const done=this.x>=this.stop-1e-6,working=this.x>=-1e-5;
    if(done)return;
    const feed=this.speed*(1-.46*(s.force/this.maximum)**.82)*(this.model.meter?.(s,this)??1);
    const desired=working?lerp(feed,max(feed,71),this.fast||0):lerp(this.speed,71,smooth(0,17,-this.x));
    const prev=this.x;
    this.velocity=lerp(this.velocity,desired,1-exp(-dt*(working?42:26)));
    const flow=this.velocity*dt;
    const x0=this.x;
    const input=this.pump+flow;
    const upper=min(this.stop,input,x0+max(flow*3,180*dt));
    if(upper<=0){this.x=this.pump=upper;this.phase='down';return}
    // Some material solvers advance the piston and the specimen in the
    // same implicit system. Commit that state only once per increment.
    if(this.model.stroke){
      const dtContact=x0<0?dt*clamp(upper/max(flow,1.e-9),.05,1):dt;
      return this.model.stroke(s,this,dtContact,input,elapsed);
    }
    // The rate used here is the piston feed rate, independent of playback speed.
    const rate=working?this.speed:this.velocity;
    const forceAt=x=>this.resistance(x,rate,s,elapsed);
    const canMove=x=>forceAt(x)<=min(this.limit,(input-x)*STIFFNESS)+1e-7;
    let low=x0,high=upper;
    // A discontinuous drop can make both endpoints feasible even though
    // the necessary fracture force exceeds the relief setting. Test the
    // one-sided maxima in loading order before solving each smooth segment.
    for(const threshold of this.barriers){
      if(threshold<=x0)continue;
      if(threshold>upper)break;
      const left=max(low,threshold-1e-9);
      if(!canMove(left)||!canMove(threshold)){high=left;break}
      this.integrate(s,left,forceAt(left));
      this.integrate(s,threshold,forceAt(threshold));
      low=threshold;
    }
    if(canMove(high))low=high;
    else {
      for(let i=0;i<19;i++){
        const mid=(high+low)*.5;
        if(canMove(mid))low=mid;
        else high=mid;
      }
    }
    const force=forceAt(low);
    this.integrate(s,low,force);
    this.x=low;
    this.pump=min(input,low+this.limit/STIFFNESS);
    const opening=force>=this.limit*.9998||(!canMove(Math.min(this.D,low+.0002))&&this.pump-low>=this.limit/STIFFNESS-1e-7);
    if(opening&&this.x-prev<1e-5){
      this.phase='limit';
      this.velocity=0;
    }else this.phase=this.x>0?'load':'down';
  }
  recover(s,prev,dt){
    const m=this.model,depth=s.maxD;
    if(m.rebound){
      const result=m.rebound(s,prev,dt);
      s.indent=max(s.d,result.indent);
      s.force=clamp(result.force,0,this.limit);
      return;
    }
    const r=typeof m.recovery==='function'?m.recovery(s):m.recovery??.02;
    const free=depth*(1-clamp(r));
    const pressed=max(s.d,free);
    const response=m.relaxation||.014;
    s.indent=max(pressed,lerp(prev.indent,pressed,1-exp(-dt/response)));
    const fraction=clamp((s.d-free)/max(1e-5,depth-free));
    s.force=s.d>0&&s.d>=s.indent-.025?min(this.limit,this.atPeakDepth*powRecovery(fraction,m)):0;
  }
  get canSleep() {return (this.phase==='hold'&&!this.pressed||this.phase==='limit')&&this.halt>2}
  step(){
    if(!this.isActive||this.canSleep)return this.state;
    const prev=this.state, dt=STEP;
    const s=this.state={...prev,i:prev.i+1,t:prev.t+dt,limit:this.limit,stepPeak:0,crest:null,shake:prev.shake*exp(-dt*18)};
    // On a complete fracture a long part of the remaining travel can
    // be empty. A load-sensing valve opens after sustained loss of
    // resistance. Close it on the first impact; no rapid feed across
    // unbroken barriers or through a slow, still-resisting specimen.
    const empty=this.model.rapidAfter&&prev.maxD>=this.barriers.at(-1)&&prev.force<.015&&prev.rate>0;
    this.freeTime=empty?(this.freeTime||0)+dt:0;
    this.fast=smooth(.087,.256,this.freeTime)*smooth(0,13,this.stop-this.x);
    const x0=this.x;
    if(this.phase==='dwell'){
      this.wait+=dt;
      if(this.wait>(this.model.dwell??.42))this.release();
    }
    if(this.phase==='up'||this.phase==='settle'){
      s.unloading=true;
      s.returnTime=(prev.returnTime||0)+dt;
      const top=-this.clearance;
      const target=-min(163,max(74,(this.D+this.clearance)*.92));
      this.velocity=lerp(this.velocity,target,1-exp(-22*dt));
      this.x=max(top,this.x+this.velocity*dt);
      if(this.x<=top+1e-5) {
        if(this.phase==='up')this.event('home',.53,{shake:.17});
        this.phase='settle';this.wait+=dt;
        if(this.wait>(this.model.settle??.28)){this.phase='done';this.isActive=false}
      }
    }else if(this.phase==='retract'){
      this.wait+=dt;
      if(this.wait>.084){
        this.velocity=lerp(this.velocity,-87,1-exp(-22*dt));
        const top=this.stop-(this.model.retreat||15);
        this.x=this.pump=max(top,this.x+this.velocity*dt);
        if(this.x<=top+1e-5){
          this.stop=this.model.stages[++this.pass]??this.D;
          this.velocity=0;this.wait=0;this.phase=this.pressed?'down':'hold';
          this.event('valve',.35);
        }
      }
    }else if(this.pressed&&this.trippedAt!=null){
      // A spring-loaded check valve holds displacement while the
      // excess pump flow is bypassed. Material relaxation alone cannot
      // restart a stopped descent or chatter the pressure switch.
      this.phase='limit';this.velocity=0;
    }else if(this.pressed&&this.phase!=='dwell'){
      this.model.prepare?.(prev,this);
      this.lastDepth=prev.d;this.lastForce=prev.force;
      const steps=this.model.subdivisions?.(prev,this)??4;
      return this.loadStep(s,prev,x0,dt,steps,0);
    }
    return this.coastStep(s,prev,x0,dt);
  }
  // A distributed model may join its independent contacts between
  // increments. Commands stay in FIFO order until the step commits.
  loadStep(s,prev,x0,dt,steps,first){
    for(let sub=first;sub<steps;sub++){
      if(sub>0&&this.trippedAt!=null)break;
      const job=this.compress(dt/steps,s,(sub+1)*dt/steps);
      if(job?.then)return job.then(()=>this.loadStep(s,prev,x0,dt,steps,sub+1));
    }
    if(this.stop<this.D&&this.x>=this.stop-1e-6){
      this.phase='retract';this.wait=this.velocity=0;
      this.event('valve',.52,{shake:.23});
    }else if(this.x>=this.D-1e-6){
      this.phase='dwell';this.wait=0;this.velocity=0;
      this.event('bottom',.6,{shake:.34});
    }
    return this.coastStep(s,prev,x0,dt);
  }
  coastStep(s,prev,x0,dt){
    const job=this.model.coast?.(s,prev,this,dt);
    if(job?.then)return job.then(()=>this.commitStep(s,prev,x0,dt));
    return this.commitStep(s,prev,x0,dt);
  }
  commitStep(s,prev,x0,dt){
    if(this.phase==='hold'||this.phase==='limit')this.halt+=dt;
    else this.halt=0;
    if(this.phase==='limit'&&prev.phase!=='limit'){
      if(this.model.dynamicLoad)this.trippedAt=this.limit;
      this.event('relief',.4);
    }
    s.phase=this.phase;s.pass=this.pass;
    s.gap=this.H-this.x;
    s.stroke=this.x+this.clearance;
    s.d=max(0,this.x);
    s.entry=x0<0&&s.d>0?clamp(-x0/(s.d-x0),0,.99995):0;
    s.maxD=max(s.d,prev.maxD);
    s.rate=(this.x-x0)/dt;
    s.flow=Math.abs(s.rate)*AREA*6e-5;
    if(!s.unloading){
      s.force=min(this.limit,this.resistance(s.d,this.speed,s));
      s.indent=this.model.stages?s.maxD:s.d;this.atPeakDepth=s.force;
    }else this.recover(s,prev,dt);
    if(prev.d<=0&&s.d>0&&!s.unloading)this.once('contact','contact',.42,{shake:.13});
    this.model.advance?.(s,prev,this);
    // Contact solvers return impulses at the end of this time step. Use
    // them for the same frame's gauge, contact area and footprint, even
    // when all pieces just left the platen. Integrate the end correction.
    if(!s.unloading&&s.reaction!==undefined){
      const now=min(this.limit,this.resistance(s.d,this.speed,s));
      if(this.model.dynamicLoad){
        // A predictor guides the hydraulic root find. Only the integrated
        // platen impulse belongs to the load history and the work integral.
        s.energy=prev.energy+.0005*(now+prev.force)*max(0,s.d-prev.d);
        s.stepPeak=now;s.crestD=s.d;s.crestWork=s.energy;
      }else s.energy=max(prev.energy,s.energy+.0005*(now-s.force)*max(0,s.d-prev.d));
      s.force=this.atPeakDepth=now;
      if(this.model.dynamicLoad&&now>=this.limit-(this.model.reliefTolerance??.000001)&&this.phase==='load'){
        this.trippedAt=this.limit;this.velocity=0;this.pump=this.x+this.limit/STIFFNESS;
        s.phase=this.phase='limit';this.event('relief',.4);
      }
    }
    s.area=s.force>0?max(.001,(this.model.area||zero)(s.indent,s)):0;
    s.oil=s.force/AREA;
    s.stress=s.area>0?s.force/s.area:0;
    s.stepPeak=max(s.stepPeak,s.force);
    if(s.stepPeak>s.force+1e-8&&s.crestD>prev.d&&s.crestD<s.d){
      const depth=s.crestD,part=clamp((depth-x0)/(s.d-x0),s.entry+.000001,.999999);
      const at={...prev,d:depth,maxD:max(prev.maxD,depth),indent:depth};
      const area=max(.001,this.model.crestArea?.(s)??(this.model.area||zero)(depth,at));
      s.crest={part,force:s.stepPeak,d:depth,area,work:s.crestWork,t:prev.t+part*dt};
    }
    if(s.stepPeak>prev.peak)this.crestTime=s.crest?.t??s.t;
    s.peak=max(prev.peak,s.stepPeak);
    s.peakOil=s.peak/AREA;
    // Estimate the energy returned by the elastic oil volume and steel
    // frame at a sudden drop in load. Signal only the impulsive part.
    const topLoad=max(prev.force,s.stepPeak),fall=max(0,topLoad-s.force);
    const recoil=(s.unloading||s.controlBleed)&&this.model.meteredRelease?0:fall*(topLoad+s.force)*.0005/STIFFNESS*smooth(48,730,fall);
    s.shock=(prev.shock||0)*exp(-dt/.031)+recoil;
    if(recoil>.012&&s.t-(this.lastPulse??-1)>.114){
      const amplitude=clamp(.018+.103*Math.log1p(Math.sqrt(5*recoil)),0,.426);
      this.event('recoil',amplitude,{elastic:recoil,drop:fall});
      this.lastPulse=s.t;
    }
    s.register=clamp(s.peak/this.maximum);
    const f0=prev.force/this.maximum,f1=s.force/this.maximum;
    if(s.crest){
      const fc=s.stepPeak/this.maximum;
      gauge(s,f0,fc,dt*(s.crest.part-s.entry));
      gauge(s,fc,f1,dt*(1-s.crest.part));
    }else gauge(s,f0,f1,dt*(1-s.entry));
    this.history.push(s);
    return s;
  }
  get cycleComplete(){return this.finished&&(this.model.fullStroke?.(this.state)??this.state.maxD>=this.D*.997)}
  get finished(){return this.phase==='done'}
  seek(t){
    const p=clamp(t/STEP,0,this.history.length-1);
    const index=Math.floor(p+1e-7);
    if(index>=this.history.length-1||p-index<.00001)return this.history[min(index,this.history.length-1)];
    const a=this.history[index],b=this.history[index+1],f=p-index;
    const frame={...a};
    for(const k of Object.keys(a))if(typeof a[k]==='number'&&typeof b[k]==='number')frame[k]=lerp(a[k],b[k],f);
    // A brittle sample can lose almost its entire load inside a 120 Hz
    // step. Preserve the one-sided maximum during replay, not a straight
    // ramp from the previous reading into the post-break value.
    const c=b.crest;
    if(b.entry>0){
      frame.d=frame.indent=frame.maxD=max(0,this.H-frame.gap);
      const h=clamp((f-b.entry)/(1-b.entry));
      frame.force=h*b.force;frame.area=h*b.area;frame.energy=h*b.energy;
      frame.peak=frame.force;frame.peakOil=frame.peak/AREA;
    }
    // On the first loaded interval there was no pattern on the
    // left. Use the first footprint as soon as the force is nonzero.
    // Keep a previous footprint available through the last release.
    if((!frame.traces||f>=.5)&&b.traces&&frame.force>0)frame.traces=b.traces;
    if(c){
      if(b.tipTraces){
        const near=f<.5*c.part?a.traces:f>.5*(1+c.part)?b.traces:null;
        frame.traces=near||b.tipTraces;
      }
      const before=f<=c.part;
      const q=before?clamp((f-b.entry)/(c.part-b.entry)):(f-c.part)/(1-c.part);
      const split=(u,v,w)=>before?lerp(u,v,q):lerp(v,w,q);
      frame.force=split(a.force,c.force,b.force);
      frame.oil=frame.force/AREA;
      frame.area=split(a.area,c.area,b.area);
      frame.stress=frame.area>0?frame.force/frame.area:0;
      frame.energy=split(a.energy,c.work,b.energy);
      frame.peak=max(a.peak,before?frame.force:c.force);
      frame.peakOil=frame.peak/AREA;
    }else{
      frame.oil=frame.force/AREA;
      frame.stress=frame.area>0?frame.force/frame.area:0;
    }
    this.model.interpolate?.(frame,a,b,f);
    frame.register=clamp(frame.peak/this.maximum);
    return frame;
  }
}
function powRecovery(f,m){return f**(m.unloadExponent||1.25)}
