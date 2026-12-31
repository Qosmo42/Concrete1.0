import {clamp} from '../../../src/core.js'
import {sample,between} from '../source.js'
import {Sweep} from './sweep.js'
// Manual drive and material voices share one contact clock.
export class Hand{
  constructor(desk){
    this.d=desk
    this.nodes=null
    this.last=-1
    this.lastValve=-1
    this.valveIndex=0
    this.pressureScale=.5
    this.lastPower=0
  }
  prepare(raw,convert){
    this.bank={}
    this.generations=raw.meta.changes||1
    this.parts=['lower','raise','strain']
    if(raw.creep)this.parts.push('creep')
    for(const k of this.parts)this.bank[k]=convert(this.d.ctx,raw[k],2,raw.meta.rate)
    for(const k of ['start','bottom','release'])for(let i=0;i<this.generations;i++){
      const name=i?k+i:k
      this.bank[name]=convert(this.d.ctx,raw[name],2,raw.meta.rate)
    }
  }
  material(buf,profile){
    this.playable=new Sweep(this.d,buf,profile)
    this.last=-1;this.snip=null
  }
  calibrate(data,stroke){
    this.seat=stroke.bottom
    this.release=stroke.release
    this.contact=stroke.contact
    this.lastGap=this.lastCatch=this.lastSeat=-2.
    this.timber=data.meta.id==='timber'
    this.coil=data.gaugeLength?stroke:null
    this.reversible=null
    this.scale=1/Math.max(.01,data.meta.peak||1)
    this.soft=Boolean(data.response)
    this.loose=data.meta.id==='bowling'||(data.meta.id==='bearing'&&data.meta.hard)
    this.pressureScale=clamp(Math.sqrt(Math.max(.01,data.meta.peak||0)/151000))
    this.lastPower=0
    // Continuous shaft phase and small operating speed differences.
    this.variant=(data.meta.seed*.977+Math.log(1+data.meta.peak||1))%1
    this.valveIndex=(this.valveIndex+data.meta.seed)%353
  }
  valve(k,level,load=this.lastPower){
    const {d,bank}=this
    if(!bank||d.ctx.currentTime-this.lastValve<.088)return
    this.lastValve=d.ctx.currentTime
    // Use a separate synthesized spool transient for each successive
    // stroke, chosen from the pair at the appropriate pressure.
    const j=++this.valveIndex
    const selection=this.generations===1?0:3*(j%2)+Math.round(2*clamp(load))
    const b=bank[selection?k+selection:k]
    const v=.987+.021*Math.sin(1.994*j)
    d.source(b,d.bed,this.lastValve+.0012,0,v,Math.min(.344,b.duration/v),level*(1+.068*Math.sin(2.41*j)),.00047)
  }
  travel(down,speed,pressure,continuous=false,tracking=false){
    const {d,bank}=this
    if(!d.ctx||!bank||d.bypass)return
    const c=d.ctx,t=c.currentTime
    if(!this.nodes){
      this.began=t
      this.nodes=[]
      for(const k of this.parts){
        const b=bank[k],n=c.createBufferSource(),amp=c.createGain()
        n.loop=true;n.buffer=b;amp.gain.value=0
        n.connect(amp);amp.connect(d.bed)
        n.onended=()=>{n.disconnect();amp.disconnect()}
        n.start(t,(t+(this.variant||0)*b.duration)%b.duration)
        this.nodes.push({n,amp})
      }
      this.valve(down?'start':'release',.81)
      this.lastFlip=t
    }else if(down!==this.down&&t-this.lastFlip>.086){
      this.valve(down?'start':'release',.55);this.lastFlip=t
    }
    this.down=down;this.last=t;this.continuous=continuous
    const absolute=this.pressureScale*clamp(pressure)
    this.lastPower=absolute
    const loud=(.61+.44*Math.min(1,Math.sqrt(speed)))*(tracking?.55:1)
    const strain=down?Math.min(1.52,1.39*absolute+.173*pressure):0
    const crawl=this.bank.creep?clamp(1-speed*1.25)*1.38:0
    const mix=down?[Math.cos(strain)*Math.cos(crawl),0,Math.sin(strain),Math.cos(strain)*Math.sin(crawl)]:[0,1,0,0]
    this.nodes.forEach(({n,amp},i)=>{
      amp.gain.setTargetAtTime(mix[i]*loud,t,.016)
      n.playbackRate.setTargetAtTime(.889+.024*(this.variant||0)+.094*clamp(speed,0,1.9)-.038*absolute,t,.082)
    })
  }
  // Track the speed of the rotating group without retriggering its start
  // valve at low hand speeds. Correct large timing deviations with a slow
  // crossfade between two moving sections of the same loaded actuator.
  supply(at,now,speed){
    const d=this.d,bank=d.buffers[1],last=this.jet
    const rate=.873+.116*clamp(speed,0,1.62)-.027*this.lastPower
    const end=Math.min(bank.duration-.03,this.seat-.097)
    if(last){
      const phase=last.at+Math.max(0,now-last.time)*last.rate
      if(now<last.end-.13&&(now-last.time<.43||Math.abs(phase-at)<.452))return
    }
    if(at>this.seat-.134)return
    const from=clamp(at,.179,end-.787)
    const seconds=Math.min(2.71,(end-from)/rate)
    if(seconds<.221)return
    const start=now+.0024
    const voice=d.source(bank,d.bed,start,from,rate,seconds,.69,last?.097:.076,.123)
    if(last)d.retire(last.voice,.117)
    this.jet={voice,time:start,at:from,rate,end:start+seconds}
  }
  catchAt(at,force,closing){
    if(this.coil)return
    const d=this.d,c=d.ctx
    if(!d.buffers||!c||d.bypass||at<this.contact-.002||this.loose||force<=.05||this.soft&&!closing)return
    const strength=clamp(Math.sqrt(force*this.scale))
    const now=c.currentTime
    if(closing){
      if(now-this.lastCatch<.113)return
      this.lastCatch=now
      // Re-engage at the compressed height, using only the short
      // first-contact response of this object. No repeated fractures.
      const from=Math.max(0,this.contact-.006)
      d.source(d.buffers[0],d.split,now+.002,from,.968,.038,.097+.183*strength,.0019)
    }else{
      if(now-this.lastGap<.167)return
      this.lastGap=now
      if(this.timber){
        // A loaded cheek slides back a few millimetres, leaving the
        // tear behind. Take only the pre-crack edge contact texture.
        const start=this.contact+.022+.004*Math.sin(this.variant*37.+at)
        d.source(d.buffers[0],d.split,now+.001,start,.912,.054,.183+.284*strength,.007,.015)
        return
      }
      // Local unload from a partial stroke: use the measured release of
      // the same object, softer at low load, with no new downward event.
      const from=Math.max(0,this.release-.004)
      d.source(d.buffers[0],d.split,now+.002,from,1,.136,.081+.276*strength,.004,.059)
    }
  }
  dwell(at,driven=false){
    const d=this.d,c=d.ctx
    if(!d.buffers||!c||d.bypass||this.soft||this.loose||Math.abs(at-this.seat)>.0001)return
    if(c.currentTime-this.lastSeat<.151)return
    this.lastSeat=c.currentTime
    const tail=this.release-at-.008
    if(tail>.006){
      // Continue the already loaded surface until just before withdrawal.
      // Flying pieces follow their own schedule in Drops.
      d.source(d.buffers[0],d.split,c.currentTime+.002,at,1,tail,driven?.92:.87,driven?.012:.034,.043)
      d.source(d.buffers[1],d.bed,c.currentTime+.003,at,1,tail,driven?.83:.67,.024,.053)
    }
  }
  // A spring moves on every reversal, even when the deepest point of
  // the experiment has not changed. Read a separate return branch so
  // each impact plays forward and its release has an independent sound.
  returnTime(height){
    const c=this.coil.data.clock
    let a=Math.floor(sample(this.coil.data,this.release).i),b=c.length/4-1
    if(height<=this.coil.min)return this.release
    while(a+1<b){
      const j=(a+b)>>1
      if(c[j*4+1]<height)a=j
      else b=j
    }
    const w=clamp((height-c[4*a+1])/Math.max(1e-9,c[4*b+1]-c[4*a+1]))
    return c[4*a]+w*(c[4*b]-c[4*a])
  }
  rebound(before,after){
    const {d,coil:s}=this
    if(!s||!d.ctx||!d.buffers||d.bypass||d.leader||!this.playable||Math.abs(after-before)<.00001)return
    const down=after<before
    if(this.reversible!==down){
      this.playable.reset()
      this.reversible=down
    }
    const a=down?s.timeAt(before):this.returnTime(before)
    const b=down?s.timeAt(after):this.returnTime(after)
    if(b<=this.contact-.019||a>s.data.meta.depart+.229||b<=a)return
    const now=d.ctx.currentTime
    const voice=this.playable.preview(a,b,now,down?this.seat+.006:s.duration)
    if(voice)this.snip={began:now,voice}
  }
  sweep(a,b,dy,pressure,renderMaterial,cut){
    const {d}=this
    if(!d.ctx||!d.buffers||d.leader||(Math.abs(dy)<.00015&&b<=a+.00001)||d.bypass)return
    const t=d.ctx.currentTime,dt=clamp(t-this.last,.007,.081)
    const down=dy>0
    const velocity=Math.abs(dy)/dt/(down?47:109)
    if(this.coil){
      const {coil:s}=this,height=s.gap+s.lift
      const {deflect,forcePath,meta}=s.data
      const [j,k,p]=between(deflect,clamp(meta.height-height,0,deflect.at(-1)))
      const load=Math.sqrt(clamp((forcePath[j]+p*(forcePath[k]-forcePath[j]))*this.scale))
      this.travel(down,velocity,load)
      this.rebound(height+dy,height)
      return
    }
    const moving=b>a+.00001
    const pumping=moving&&b>this.contact-.029&&velocity>.057
    this.travel(down,velocity,pressure,false,pumping)
    if(pumping)this.supply(b,t,velocity)
    if(renderMaterial&&moving){
      const voice=this.playable?.preview(a,b,t,cut)
      if(voice)this.snip={began:t,voice}
    }
  }
  tick(){
    if(!this.d.ctx)return
    const t=this.d.ctx.currentTime
    if(this.nodes&&!this.continuous&&t-this.last>.106)this.backoff()
  }
  backoff(quick=false){
    if(this.jet)this.d.retire(this.jet.voice,quick?.006:.052)
    this.jet=null
    if(!this.nodes)return
    const t=this.d.ctx.currentTime
    for(const {n,amp} of this.nodes){
      amp.gain.setTargetAtTime(0,t,quick?.003:.024)
      n.stop(t+(quick?.023:.17))
    }
    this.nodes=null
    if(!quick&&t-this.began>.147)this.valve('bottom',.77)
  }
  reset(quick){
    this.reversible=null
    this.playable?.reset()
    this.backoff(quick)
    this.snip=null
  }
}
