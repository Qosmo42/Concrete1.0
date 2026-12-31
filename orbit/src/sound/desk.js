import {WorkshopSound} from './after.js'
import {landing} from './grains.js'
import {adaptation} from './library.js'
import {between,sample} from '../source.js'
import {Hand} from './hand.js'
import {Drops} from './drops.js'
import {clamp} from '../../../src/core.js'
// Three synchronized material channels (mono and two perpendicular difference
// signals) plus a stereo machine bus. The decoder stays live during an orbit.
const time=(ctx,param,value,tau=.013)=>param.setTargetAtTime(value,ctx.currentTime,tau)
function gain(c,v=1){
  const node=c.createGain()
  node.gain.value=v
  return node
}
function sliceBuffer(c,data,channels,rate){
  const n=data.length/channels,b=c.createBuffer(channels,n,rate)
  for(let j=0;j<channels;j++){
    const t=b.getChannelData(j)
    for(let i=0;i<n;i++)t[i]=data[j*n+i]/32768
  }
  return b
}
export class Desk{
  constructor(){
    this.volume=.9;this.muted=false;this.work=1;this.drive=.88
    this.azimuth=0;this.zoom=1;this.bypass=false
    this.voices=new Set()
    this.hand=new Hand(this)
    this.lastSlice=-1;this.lastPose=[]
  }
  init(context){
    if((!window.AudioContext&&!context)||this.ctx)return
    const c=this.ctx=context||new AudioContext({latencyHint:'interactive',sampleRate:48000})
    const out=this.master=gain(c,this.muted?0:this.volume)
    const clampLoud=c.createDynamicsCompressor()
    clampLoud.threshold.value=-2.4;clampLoud.knee.value=2.2;clampLoud.ratio.value=8.5
    clampLoud.attack.value=.0017;clampLoud.release.value=.081
    out.connect(clampLoud);clampLoud.connect(c.destination)
    const tone=this.tone=c.createBiquadFilter();tone.type='highshelf'
    tone.frequency.value=5184;tone.gain.value=0
    tone.connect(out)
    const bed=this.bed=gain(c,this.drive);bed.connect(out)
    const near=this.near=gain(c,this.work);near.connect(tone)
    const sum=c.createChannelMerger(2),split=this.split=c.createChannelSplitter(3)
    this.gains=[]
    for(let i=0;i<2;i++){
      split.connect(sum,0,i)
      const a=[]
      for(let j=1;j<3;j++){
        const weight=gain(c,0)
        split.connect(weight,j,0);weight.connect(sum,0,i)
        a.push(weight.gain)
      }
      this.gains.push(a)
    }
    sum.connect(near)
    this.face(this.azimuth,0,this.zoom,true)
    this.decode()
    if(this.controls)this.configure()
  }
  setup(controls){
    this.controls=controls
    if(this.ctx)this.configure()
  }
  configure(){
    this.hand.prepare(this.controls,sliceBuffer)
    this.pressure?.set(false)
    if(this.controls.bay)this.pressure=new WorkshopSound(this,this.controls,sliceBuffer)
  }
  room(...args){this.pressure?.set(...args)}
  seal(...args){this.pressure?.close(...args)}
  releaseStock(...args){this.pressure?.after(...args)}
  debris(m,id,speed){
    const c=this.ctx
    if(!c||this.bypass||this.muted||!this.work||!this.volume||this.leader)return
    const drop=landing(c,m,id,speed)
    if(drop)this.source(drop.b,this.split,c.currentTime+.0014,0,1,Infinity,drop.gain,.000184)
  }
  unlock(){
    try{
      this.init()
      if(this.ctx?.state!=='running')this.ctx?.resume().catch(()=>{})
    }catch(e){this.bypass=true;console.warn('Audio',e)}
  }
  face(yaw,pitch,zoom,force=false){
    this.azimuth=yaw;this.zoom=zoom
    const c=this.ctx
    if(!c||(!force&&Math.abs(this.lastPose[0]-yaw)<.0003&&Math.abs(this.lastPose[1]-pitch)<.001&&Math.abs(this.lastPose[2]-zoom)<.001))return
    const tau=force?.001:.019
    for(let i=0;i<2;i++){
      const side=(i?1:-1)*(1-.15*Math.sin(pitch))
      time(c,this.gains[i][0],side*Math.cos(yaw),tau)
      time(c,this.gains[i][1],-side*Math.sin(yaw),tau)
    }
    time(c,this.tone.gain,clamp(Math.log2(zoom)*1.81,-2.5,1.55),tau)
    this.lastPose=[yaw,pitch,zoom]
  }
  setMix(values){
    Object.assign(this,values)
    const c=this.ctx
    if(!c)return
    time(c,this.master.gain,this.muted?0:this.volume)
    time(c,this.bed.gain,this.drive)
    time(c,this.near.gain,this.work)
  }
  load(data,scores){
    // Slow motion has its own large score. Fetch it only on demand.
    this.scores=scores||null
    this.stop(true)
    this.pending?.cancel();this.pending=null;this.cache=null
    this.raw=data;this.buffers=null;this.lastSlice=-1
    if(this.ctx)this.decode()
  }
  decode(){
    if(!this.raw)return
    const {piece,machine,meta}=this.raw
    this.drops=this.raw.flights?new Drops(this.raw):null
    this.buffers=[sliceBuffer(this.ctx,piece,3,meta.rate),sliceBuffer(this.ctx,machine,2,meta.rate)]
    this.hand.material(this.buffers[0],this.raw.key.split('-')[1])
  }
  source(buffer,node,start,at,rate,length=Infinity,level=1,edge=.004,tail=.032){
    const c=this.ctx,n=c.createBufferSource(),amp=gain(c,0)
    const seconds=Math.min((buffer.duration-at)/rate,length)
    if(seconds<=.001)return
    n.buffer=buffer;n.playbackRate.value=rate
    n.connect(amp);amp.connect(node)
    const voice={n,amp,time:start,level}
    this.voices.add(voice)
    n.onended=()=>{n.disconnect();amp.disconnect();this.voices.delete(voice)}
    amp.gain.setValueAtTime(0,start)
    amp.gain.linearRampToValueAtTime(level,start+Math.min(edge,seconds*.26))
    if(Number.isFinite(length)){
      const until=start+seconds
      amp.gain.setValueAtTime(level,until-Math.min(seconds*.54,tail))
      amp.gain.linearRampToValueAtTime(0,until)
      n.stopAt=until
    }
    n.start(start,at)
    if(n.stopAt)n.stop(n.stopAt+.002)
    return voice
  }
  retire(voice,seconds){
    if(!voice||voice.stopping)return
    const {n,amp}=voice
    voice.stopping=true
    const t=this.ctx.currentTime
    if(n.stopAt<=t||!this.voices.has(voice))return
    if(t<voice.time){
      n.stop(t);n.disconnect();amp.disconnect();this.voices.delete(voice)
      return
    }
    const end=Math.min(n.stopAt||Infinity,t+seconds)
    if(amp.gain.cancelAndHoldAtTime)amp.gain.cancelAndHoldAtTime(t)
    else{const old=amp.gain.value;amp.gain.cancelScheduledValues(t);amp.gain.setValueAtTime(old,t)}
    amp.gain.linearRampToValueAtTime(0,end)
    n.stop(end+.001)
  }
  settling(take,pos,kind,lift){
    const c=this.ctx,bank=take.response
    if(!bank||!c||this.bypass||this.leader)return
    const previous=this.wake
    if(previous?.kind===kind)return
    if(previous){
      for(const v of previous.voices)this.retire(v,.044)
      this.wake=null
    }
    if(!kind)return
    const frame=sample(take,pos).i
    if(frame<take.unload.frames[0]+.5)return
    const [a,b,u]=between(take.unload.frames,frame)
    const len=bank.tables[kind].shape[2]*3
    const voices=[]
    const start=c.currentTime+.003
    const gain=kind==='hold'?.83:clamp(.61+lift*.114,.62,1.08)
    for(const [j,w] of [[a,1-u],[b,u]]){
      if(!j||w<.003)continue
      const packed=bank[kind].subarray(j*len,(j+1)*len)
      const part=sliceBuffer(c,packed,3,bank.meta.rate)
      voices.push(this.source(part,this.split,start,0,1,Infinity,Math.sqrt(w)*gain,.008))
    }
    this.wake={kind,voices}
  }
  stop(instant=false,allowTail=false){
    this.drops?.clear()
    this.wake=null
    this.leader=null
    this.rolling=null
    if(!this.ctx)return
    for(const voice of this.voices)if(!voice.held||!allowTail)this.retire(voice,instant?.009:.045)
    this.hand.reset(instant)
  }
  // The display clock reads the same sample counter as both stems. No
  // accumulation of per-frame error, even on a slower display.
  prepareRate(rate){
    if(!this.ctx||!this.raw||rate===1||this.cache?.rate===rate)return
    if(this.pending?.rate===rate)return this.pending.ready
    this.pending?.cancel()
    try{
      const job=this.pending=adaptation(this,rate)
      job.ready=job.ready.then(pack=>{
        if(this.pending!==job)return
        this.pending=null
        if(!pack)return
        const buffers=pack.map(({factor,channels})=>{
          const b=this.ctx.createBuffer(channels.length,channels[0].length,this.raw.meta.rate)
          for(let j=0;j<channels.length;j++)b.copyToChannel(channels[j],j)
          return {factor,b}
        })
        this.cache={buffers,rate,method:job.method}
        if(this.leader?.rate===rate)this.startPair(this.leader,true)
        else if(this.rolling?.rate===rate)this.rolling.switched=true
      }).catch(e=>console.warn('Audio buffer',e.message))
      return job.ready
    }catch(e){console.warn('Slow motion audio',e.message)}
  }
  startPair(lead,cross=false){
    const start=cross?this.ctx.currentTime+.002:lead.start
    const at=lead.at+(start-lead.start)*lead.rate
    if(cross)for(const voice of lead.pair)this.retire(voice,.037)
    lead.pair=this.buffers.map((normal,i)=>{
      const {factor,b}=this.cache?.rate===lead.rate?this.cache.buffers[i]:{factor:1,b:normal}
      return this.source(b,i?this.bed:this.split,start,(at+(i?0:lead.ahead))*factor,lead.rate*factor,Infinity,1,cross?.033:.004)
    })
  }
  // Only the material continues after a physical stop. This source does
  // not drive the ram or repeat the hydraulic pump.
  fall(at,rate,onset){
    const c=this.ctx
    if(!c||!this.buffers||this.bypass||this.leader||(c.state!=='running'&&!c.startRendering))return null
    let lead=this.rolling
    if(!lead||lead.rate!==rate||lead.switched){
      if(lead)this.retire(lead.voice,.011)
      const {factor,b}=this.cache?.rate===rate?this.cache.buffers[0]:{factor:1,b:this.buffers[0]}
      const first=at<=onset+.000001
      const start=c.currentTime+.0015
      const t=first?Math.max(0,at-.013):at
      const voice=this.source(b,this.split,start,t*factor,rate*factor,Infinity,1,first?.002:.009)
      lead=this.rolling={at:t,start,rate,voice}
      this.prepareRate(rate)
    }
    return lead.at+Math.max(0,c.currentTime-lead.start-Math.min(.037,c.outputLatency||0)+.008)*rate
  }
  falling(frames,rate){
    const c=this.ctx
    if(!c||!this.drops||this.leader||this.bypass)return
    this.drops.activate(this,c.currentTime+.0025,null,rate,frames)
  }
  play(at,rate=1,ahead=0,frames=null){
    this.stop(true,!!this.hand.snip)
    const c=this.ctx
    if(!c||!this.buffers||this.bypass)return
    const start=c.currentTime+.003
    this.leader={at,rate,start,ahead}
    this.startPair(this.leader)
    this.drops?.activate(this,start,at,rate,frames)
    this.prepareRate(rate)
  }
  elapsed(){
    const l=this.leader,c=this.ctx
    if(!l||(c.state!=='running'&&!c.startRendering))return null
    return l.at+Math.max(0,c.currentTime-l.start-Math.min(.037,c.outputLatency||0)+.008)*l.rate
  }
  audition(t,speed=1){
    const c=this.ctx
    if(!c||!this.buffers||c.currentTime-this.lastSlice<.04||this.leader||this.muted)return
    const start=c.currentTime+.002,rate=clamp(speed,.62,1.38)
    this.lastSlice=c.currentTime
    this.source(this.buffers[0],this.split,start,Math.max(0,t-.017),rate,.078,.701,.009)
  }
  arrest(force){
    // Latching a moving ram closes the valve locally, even while other
    // material voices continue. A timeline pause remains silent.
    if(!this.ctx||!this.hand.bank||this.bypass)return
    const load=clamp(Math.sqrt(Math.max(0,force)/151000))
    this.hand.valve('bottom',.67+.2*load,load)
  }
  move(down){
    this.stop(true)
    this.hand.travel(down,1.,0.,true)
  }
}
