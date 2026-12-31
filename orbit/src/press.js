import {moment} from './observation.js'
import {resistance,approach,crossing,goal} from './hydraulics.js'
import {MaterialTime} from './material-time.js'
import {freeFlight} from './flight.js'
import {retainedBed} from './residue.js'
import {Response} from './physics/response.js'
import {Recoil} from './physics/winding.js'
import {sample} from './source.js'
import {clamp} from '../../src/core.js'

// The irreversible part of a stroke and the vertical position of the ram
// are separate. Pulling the lever back can lift the die but never uncrush
// the specimen. Only the timeline is a bidirectional inspection tool.
export class Stroke{
  constructor(workshop,sound){
    this.w=workshop;this.sound=sound
    this.speed=1;this.anchor=0;this.mode='rest';this.cursor=0;this.lift=0
    this.scratch={};this.dirty=true;this.witness=0
  }
  load(data){
    this.sound.stop(true)
    this.data=data;this.duration=data.meta.seconds;this.relax=0
    this.material=data.unload?new MaterialTime(data):null
    this.recoil=data.gaugeLength?new Recoil(data):null
    this.flight=freeFlight(data)
    this.bed=retainedBed(data)
    this.live=new Response(data)
    this.top=data.clock[1];this.min=this.top;this.down=[]
    for(let i=0;i<data.clock.length;i+=4){
      const gap=data.clock[i+1]
      if(gap<this.min||!i){
        this.min=gap;this.down.push({i,at:data.clock[i],gap})
      }
    }
    this.bottom=this.down.at(-1).at
    this.release=data.meta.events?.find(e=>e.kind==='release')?.t??data.meta.release
    if(this.release===undefined){
      let i=this.down.at(-1).i
      while(i+4<data.clock.length&&data.clock[i+5]<=this.min+.0001)i+=4
      this.release=data.clock[i]
    }
    this.contact=data.meta.events?.find(e=>e.kind==='contact')?.t??data.meta.cues?.[0]?.t??0
    this.release=clamp(this.release,this.bottom,this.duration)
    this.sound.hand.calibrate?.(data,this)
    this.pace=resistance(this)
    this.forceSamples=data.scope
    if(!data.scope){
      this.forceSamples=new Float32Array(data.clock.length/2)
      for(let j=0;j<this.forceSamples.length;j+=2){
        this.forceSamples[j]=data.clock[j*2];this.forceSamples[j+1]=data.clock[j*2+2]
      }
    }
    this.maxLoad=this.forceSamples.slice()
    let current=0
    for(let i=1;i<this.maxLoad.length;i+=2)this.maxLoad[i]=current=Math.max(current,this.maxLoad[i])
    this.reset()
  }
  get busy(){return this.mode!=='rest'||!!this.command||!!this.flight?.running}
  get demand(){return this.command?.value??this.lever}
  get gap(){return sample(this.data,this.cursor,this.scratch).gap}
  get lever(){return clamp((this.top-(this.gap+this.lift))/(this.top-this.min))}
  get done(){return this.returned||this.cursor>=this.duration-1e-5}
  get seated(){return this.cursor>=this.bottom&&this.lift<=.00001&&this.gap<=this.min+.00001}
  get phase(){
    if(this.done)return '完成'
    if(this.command&&this.command.value>this.lever+.0001)return '下行'
    if(this.seated)return '到底保压'
    if(this.recoil&&this.lift>.01&&this.mode==='rest'&&!this.command)return this.gap+this.lift<this.data.meta.height?'保压':'卸压'
    if(this.lift>.01||this.mode==='lifting')return this.mode==='hold'||this.mode==='full'?'下行':'提起'
    if(this.cursor>=this.release)return '回程'
    if(this.flight?.running&&this.mode==='rest'&&!this.command)return '散落'
    if(this.cursor>=this.bottom-.001)return '保压'
    if(this.cursor>=this.contact)return this.busy?'加载':'保压'
    return this.busy?'下行':'就绪'
  }
  maxAt(t){
    let a=0,b=this.maxLoad.length>>1
    if(t<this.maxLoad[0])return 0
    while(b-a>1){const k=(a+b)>>1;if(this.maxLoad[k*2]>t)b=k;else a=k}
    const k=a*2,p=this.forceSamples,peak=this.maxLoad[k+1]
    if(k+3>=p.length||p[k+3]<=peak)return peak
    const w=clamp((t-p[k])/Math.max(1e-9,p[k+2]-p[k]))
    return Math.max(peak,p[k+1]+(p[k+3]-p[k+1])*w)
  }
  timeAt(gap){
    const a=this.down
    if(gap>=this.top)return 0
    if(gap<=this.min)return this.bottom
    let l=0,r=a.length-1
    while(l<r-1){const k=(r+l)>>1;if(a[k].gap>gap)l=k;else r=k}
    return crossing(this.data.clock,a[r].i,gap)
  }
  nextTimeAt(gap){
    const at=this.timeAt(gap)
    // During multi-pass forging the current surface is already shorter. A
    // new loading branch may pass through the same height a second time.
    if(at>=this.cursor||this.cursor<=this.contact)return at
    const c=this.data.clock
    for(let j=Math.max(4,4*(Math.floor(sample(this.data,this.cursor,this.scratch).i)+1));j<c.length;j+=4){
      if(c[j+1]<=gap&&c[j-3]>=gap&&c[j+1]<c[j-3]){
        return Math.max(this.cursor,crossing(c,j,gap))
      }
    }
    return this.cursor
  }
  watch(){
    const [at]=moment(this.data.key)
    this.reset()
    this.start('hold')
    this.brakeAt=at
  }
  start(mode='cycle'){
    this.brakeAt=0
    if(this.done)this.reset()
    this.live.play()
    this.command=null
    const seat=mode==='hold'||mode==='full'
    // A click after manually lifting a seated tool means "finish
    // returning". Only an explicit downward command may re-load it.
    if(!seat&&this.cursor>=this.bottom&&this.lift>.00001){this.back();return}
    if(seat&&this.cursor>=this.bottom){
      if(this.seated){this.rest(false,true);return}
      this.request(1)
      if(this.command){
        this.command.hold=mode==='hold'
        this.command.seat=true
        this.finishLever()
      }
      return
    }
    if(this.material){
      if(!seat)this.material.resume(this)
      this.material.active=true
    }
    if(this.flight)this.flight.engaged=true
    if(this.bed)this.bed.enabled=true
    this.mode=mode;this.sync();this.dirty=true
  }
  sync(){
    this.anchor=performance.now();this.from=this.cursor
    this.skew=this.flight?.ahead(this.cursor)||0
    if(this.lift>.0001)this.sound.move(true)
    else this.sound.play(this.cursor,this.speed,Math.max(this.skew,this.bed?.ahead(this.cursor)||0),this.flight?.part)
  }
  changeRate(speed){
    this.speed=speed
    if(this.mode!=='rest'&&this.mode!=='lifting')this.sync()
    else this.sound.prepareRate(speed)
  }
  rest(abrupt=false,physical=false){
    this.brakeAt=0
    const close=physical&&!abrupt&&(this.mode==='hold'||this.mode==='full')
    if(this.material)this.material.active=physical
    if(this.flight)this.flight.engaged=physical
    if(this.bed)this.bed.enabled=physical
    this.mode='rest';this.command=null;this.sound.stop(abrupt);this.dirty=true
    if(physical)this.live?.play()
    else{this.live?.pause();this.sound.room?.(false)}
    if(close){
      this.sound.arrest?.(sample(this.data,this.cursor,this.scratch).force)
      if(this.seated)this.sound.hand.dwell?.(this.cursor,true)
    }
  }
  releaseControl(){
    if(this.command?.hold){
      this.command=null;this.sound.hand.backoff();this.dirty=true
      return
    }
    if(this.mode!=='hold')return
    // Once released the ram is locked. Only the separate fragment,
    // material and ambient clocks may keep moving.
    this.rest(false,true)
  }
  back(){
    if(this.cursor>=this.bottom-.001&&this.lift<=.00001){
      if(!this.done)this.start()
      return
    }
    if(this.gap+this.lift>=this.top-.001){
      if(this.cursor>=this.bottom){this.returned=true;this.rest(false,true)}
      return
    }
    const engaged=this.lift===0
    this.rest(true,true);this.mode='lifting';this.sound.move(false)
    if(engaged)this.sound.hand.catchAt?.(this.cursor,sample(this.data,this.cursor,this.scratch).force,false)
  }
  // A direct positioning operation is useful to step or test the linkage.
  // Pointer and keyboard motion go through the bounded ram controller below.
  setLever(value,voice=true){
    if(this.busy)this.rest(true)
    const before=this.cursor
    const {at,lift}=goal(this,value)
    this.position(at,lift,voice)
    if(this.bed){
      this.bed.enabled=true
      this.bed.step(0,this,before)
    }
    if(this.cursor>=before||this.cursor<this.contact)this.flight?.reset(this.cursor)
  }
  request(value){
    if(this.mode!=='rest')this.rest(true)
    if(this.done)return
    this.live.play()
    if(this.flight)this.flight.engaged=true
    if(this.bed)this.bed.enabled=true
    if(this.material){
      if(value<this.lever&&this.cursor<this.bottom)this.material.resume(this)
      this.material.active=true
    }
    this.command=goal(this,value)
    this.dirty=true
  }
  position(t,lift,voice){
    if(this.material)this.material.active=true
    const previous=this.cursor,before=this.gap+this.lift,raised=this.lift>0
    this.cursor=clamp(t,0,this.duration)
    this.lift=Math.max(0,lift)
    if(voice){
      const frame=sample(this.data,this.cursor,this.scratch)
      const power=this.lift>0?0:Math.sqrt(clamp(frame.force/Math.max(1,this.maxLoad.at(-1))))
      const cut=this.flight?.engaged?this.flight.start-.015:Infinity
      this.sound.hand.sweep(previous,this.cursor,before-frame.gap-this.lift,power,!this.lift&&previous<cut,cut)
      if(raised!==(this.lift>0))this.sound.hand.catchAt?.(this.cursor,frame.force,raised)
      if(this.seated&&previous<this.bottom)this.sound.hand.dwell?.(this.cursor)
    }
    this.dirty=true
  }
  follow(dt){
    const q=this.command
    const travel=this.data.gaugeLength?192:Math.max(214,(this.top-this.min)*6.9)
    const d=q.lift-this.lift
    const max=dt*travel
    let y=q.lift
    if(Math.abs(d)>max)y=this.lift+Math.sign(d)*max
    const remain=Math.max(0,dt-Math.abs(y-this.lift)/travel)
    let at=approach(this,q.at,remain)
    if(this.flight)at=this.flight.limit(this.cursor,at,remain,this.speed)
    this.position(at,y,true)
    if(this.cursor===q.at&&y===q.lift){
      this.command=null
      if(q.released)this.finishLever()
    }
  }
  finishLever(){
    if(this.command){this.command.released=true;return}
    this.sound.hand.backoff()
    this.live.play()
  }
  seek(t,voice=false){
    if(this.busy||this.sound.hand.nodes)this.rest(true)
    this.material?.clear()
    this.recoil?.clear()
    this.lift=0;this.relax=0;this.returned=false;this.cursor=clamp(t,0,this.duration);this.dirty=true
    this.flight?.reset(this.cursor)
    this.bed?.reset(this.cursor)
    this.live.reset(this.cursor)
    this.sound.room?.(false)
    if(voice)this.sound.audition(this.cursor)
  }
  reset(){this.rest(true);this.seek(0);this.live.play()}
  advance(dt){
    const before=this.cursor
    const height=this.recoil?this.gap+this.lift:0
    const manual=!!this.command||this.mode==='lifting'
    this.actuate(dt)
    if(this.live.run&&this.recoil?.advance(this,height,dt,manual))this.dirty=true
    if(this.flight?.step(dt,this))this.dirty=true
    if(this.bed?.step(dt,this,before))this.dirty=true
    if(this.live.step(this,dt))this.dirty=true
    if(this.material){
      if(this.material.advance(dt,this,before))this.dirty=true
      this.relax=this.material.relax
      const effect=!this.material.active?null:this.lift>0?'up':this.material.dwell&&this.mode==='rest'&&!this.command?'hold':null
      this.sound.settling?.(this.data,this.cursor,effect,this.lift)
    }
  }
  actuate(dt){
    if(this.mode==='rest'&&!this.command)return
    if(this.command){this.follow(Math.min(.045,dt));return}
    this.dirty=true
    if(this.mode==='lifting'){
      const gap=this.gap
      if(this.cursor<=this.contact){
        this.cursor=this.timeAt(Math.min(this.top,gap+dt*126))
        if(this.cursor<=.0001)this.rest(false,true)
      }else{
        const before=gap+this.lift
        this.lift=Math.min(this.top-gap,this.lift+dt*137)
        if(this.data.gaugeLength)this.sound.hand.rebound?.(before,gap+this.lift)
        if(gap+this.lift>=this.top-.001){
          if(this.cursor>=this.bottom)this.returned=true
          this.rest(false,true)
        }
      }
      return
    }
    if(this.lift>.0001){
      const before=this.lift
      this.lift=Math.max(0,this.lift-dt*89)
      if(this.data.gaugeLength)this.sound.hand.rebound?.(this.gap+before,this.gap+this.lift)
      if(this.lift<=.0001){
        this.lift=0;this.sync()
        this.sound.hand.catchAt?.(this.cursor,sample(this.data,this.cursor,this.scratch).force,true)
      }
      return
    }
    let t=this.sound.elapsed()
    if(t==null)t=this.from+(performance.now()-this.anchor)*.001*this.speed
    if(this.brakeAt&&t>=this.brakeAt){this.cursor=this.brakeAt;this.releaseControl();return}
    this.cursor=clamp(t,this.cursor,this.duration)
    if((this.mode==='hold'||this.mode==='full')&&t>=this.bottom){this.cursor=this.bottom;this.rest(false,true);return}
    if(this.done){this.cursor=this.duration;this.rest(false,true)}
  }
  paint(){
    this.w.latched=this.mode==='rest'&&!this.command&&this.seated
    this.w.render(this.cursor,this.lift,this.relax,this.material,this.flight,this.bottom,this.bed,this.recoil?.value,this.live.valid?this.live:null)
    this.sound.face(this.w.yaw,this.w.pitch,this.w.pose.zoom)
    this.witness=Math.max(this.maxAt(this.cursor),this.w.f.force)
    this.dirty=false
  }
}
