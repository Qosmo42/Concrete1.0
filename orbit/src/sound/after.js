import {clamp,random} from '../../../src/core.js'
const {min,max,cos,sin,exp,abs,round,sqrt,PI}=Math
// Steel support, elasticity, typical grain count, spread, modal persistence,
// high-frequency bed, gain. These characteristics only drive already loaded
// aftersounds. They never trigger the next event in an automatic take.
const material={
  can:[0,1273,7,.163,.0102,.397,.086],
  copper:[1,758,3,.164,.027,.13,.063],
  flask:[1,1393,4,.271,.0324,.221,.078],
  helmet:[1,753,3,.199,.034,.121,.066],
  forge:[7,3621,11,.24,.0091,.211,.064],
  coins:[5,3293,5,.152,.0353,.124,.059],
  studs:[2,1137,2,.122,.023,.11,.074],
  marbles:[6,5181,29,.216,.0194,.218,.065],
  bowling:[1,1276,4,.17,.009,.123,.072],
  bricks:[0,2378,7,.175,.0168,.149,.083],
  claybrick:[7,1771,51,.267,.00643,.645,.087],
  chips:[4,5324,18,.167,.0058,.531,.103],
  bearing:[6,4809,2,.142,.0412,.115,.084],
  crayons:[3,2631,6,.113,.0079,.542,.076],
  cups:[3,2143,11,.149,.0068,.329,.109],
  gummy:[4,721,3,.216,.0111,.57,.069],
  coil:[5,847,3,.23,.057,.127,.073],
  dragee:[3,3862,13,.167,.0097,.241,.081],
  timber:[2,1438,8,.21,.0102,.431,.079],
  napkins:[4,6131,14,.123,.0041,.726,.043]
}

// Transmitted impulse, passband (Hz), pitch of the loaded shoe. These
// describe only the short machine transient. The fracture and crumpling
// channels already contain their own material sounds.
const transmission={
  can:[.45,3880,1.04],copper:[.57,5430,.89],flask:[.41,4250,.95],helmet:[.47,3160,.81],
  forge:[.75,4370,.85],coins:[.61,6010,1.09],studs:[.54,4930,.94],marbles:[.24,2570,1.12],
  bowling:[.16,1260,.83],bricks:[.32,1470,.94],claybrick:[.46,1960,.82],chips:[.085,804,.91],
  bearing:[.42,5590,1.14],crayons:[.17,857,.85],cups:[.11,646,.77],gummy:[.09,469,.73],
  coil:[.65,7110,1.13],dragee:[.18,1630,.98],timber:[.13,1040,.8],napkins:[.047,392,.75]
}

// Predict resonances from the previous 28 ms of the material microphone.
// The all-pole model is fitted only to sound which has already happened.
// A little diagonal loading suppresses unstable peaks in near-silence.
// Excite with separate micro-impacts to give the end of each stroke the
// acoustic colour of the object which was actually being pressed.
function filter(b,at){
  const p=29,x=b.getChannelData(0)
  const stop=min(x.length,round(at*b.sampleRate))
  const start=max(p,stop-round(.028*b.sampleRate))
  const r=new Float64Array(p+1)
  for(let j=0;j<=p;j++){
    let v=0
    for(let i=start;i<stop;i++)v+=x[i]*x[i-j]
    r[j]=v
  }
  const rms=sqrt(r[0]/max(1,stop-start))
  const a=new Float64Array(p+1),old=a.slice()
  a[0]=1
  if(rms<.00014)return {a,rms}
  let err=r[0]*1.004
  for(let j=1;j<=p;j++){
    let sum=r[j]
    for(let k=1;k<j;k++)sum+=a[k]*r[j-k]
    const l=clamp(-sum/max(1e-13,err),-.993,.993)
    old.set(a)
    a[j]=l
    for(let k=1;k<j;k++)a[k]=old[k]+l*old[j-k]
    err*=1.-l*l
  }
  for(let i=1;i<=p;i++)a[i]*=.992**i
  return {a,rms}
}
function decay(c,source,id,at,energy,activity,seed){
  const [,center,n,spread,tau,air,volume]=material[id]
  const rnd=random(seed)
  const {a,rms}=filter(source,at)
  if(!Number.isFinite(rms))return null
  const news=.235+.765*clamp(5.7*Math.pow(rms,.648))
  const fs=c.sampleRate,note=min(1.163,spread*3.78+tau*6.)
  const b=c.createBuffer(3,Math.ceil(fs*note),fs)
  const w=b.getChannelData(0),x=b.getChannelData(1),z=b.getChannelData(2)
  const count=Math.ceil(n*(.39+.29*energy+.35*news)*rnd(.796,1.264))
  const drive=new Float32Array(Math.ceil(tau*fs*6.4))
  for(let i=0;i<count;i++){
    const lag=i===0?.0035:min(note*.742,.019+spread*(-Math.log(rnd(.043,1.))))
    const pos=round(fs*lag),A=rnd(-3.14159,3.14159)
    const radius=rnd(.032,.46)
    const l=radius*cos(A),r=radius*sin(A)
    const freq=center*rnd(.602,1.71),drift=id==='gummy'?rnd(.384,1.437):rnd(-.061,.072)
    const life=tau*rnd(.54,1.24)
    const amplitude=news*volume*(.43+.57*energy)*(.533+.467*activity)*exp(-lag/(spread*1.49))*rnd(.524,1.1)
    const k=max(1,min(w.length-pos,round(life*fs*5.1),drive.length))
    let peak=.01,phase=0,lp=0
    const feather=min(life*.133,.00039)
    for(let t=0;t<k;t++){
      const h=t/fs,noise=rnd(-1,1)
      lp+=.18*(noise-lp)
      let hit=noise*exp(-h/(life*.23))+.53*lp
      for(let j=1;j<=min(t,a.length-1);j++)hit-=a[j]*drive[t-j]
      drive[t]=hit;peak=max(peak,abs(hit))
    }
    if(!isFinite(peak))continue
    const phase0=rnd(-.21,.17)
    const mode=rnd(1.435,1.79)
    for(let t=0;t<k;t++){
      const h=t/fs
      phase+=2*PI*freq/fs*(1.+drift*min(1.,h/(life*2.)))
      const envelope=amplitude*min(1,h/feather)*exp(-h/life)*min(1,(k-t)/35)
      const chirp=.513*sin(phase+phase0)+.272*sin(mode*phase-.39)
      const hiss=drive[t]/peak+.137*rnd(-1,1)*exp(-h/(life*.392))
      const value=envelope*((1-air)*chirp+(.714+air*.86)*hiss)
      const j=pos+t
      w[j]+=value;x[j]+=value*l;z[j]+=value*r
    }
  }
  // Near-field cabinet reflections. Late energy dies on its own clock.
  for(const [t,g,L,R] of [[.00161,-.212,.113,.02],[.0069,.177,.067,-.082],[.01576,.124,-.067,-.056],[.03311,-.107,.069,.054],[.0587,.084,.036,-.018]]){
    const off=round(t*fs)
    for(let i=w.length-1;i>=off;i--){
      const v=w[i-off]
      w[i]+=g*v;x[i]+=L*v;z[i]+=R*v
    }
  }
  return b
}

export class WorkshopSound{
  constructor(d,controls,convert){
    this.d=d;this.c=d.ctx;this.seed=972
    this.loops=['bay','holdLine'].map(k=>convert(this.c,controls[k],2,controls.meta.ambientRate))
    this.hits=Array.from({length:8},(_,i)=>convert(this.c,controls['dieHit'+i],2,controls.meta.rate))
    this.lastSeat=-2;this.lastRelease=-2;this.prev=[]
  }
  set(active,load=0,moving=false,seated=false){
    const {c,d}=this
    active=active&&!d.bypass&&!d.muted&&d.volume>0&&d.drive>0
    if(!active){
      if(!this.tracks)return
      for(const {n,g} of this.tracks){
        g.gain.setTargetAtTime(0,c.currentTime,.012)
        n.stop(c.currentTime+.093)
      }
      this.prev=[];this.tracks=null
      return
    }
    if(!this.tracks){
      this.tracks=this.loops.map((b,i)=>{
        const n=c.createBufferSource(),g=c.createGain()
        n.buffer=b;n.loop=true;g.gain.value=0
        n.connect(g);g.connect(d.bed)
        n.onended=()=>{n.disconnect();g.disconnect()}
        n.start(c.currentTime+.002,(c.currentTime+(i*.423+.2)*b.duration)%b.duration)
        return {n,g}
      })
    }
    const t=c.currentTime
    const absolute=(d.hand.pressureScale||0)*load
    const levels=[moving?.154:.271,moving?.04:load>.01?.171+.301*absolute+.201*load+(seated?.042:0):.039]
    for(let i=0;i<2;i++){
      const {g,n}=this.tracks[i]
      if(abs((this.prev[i]??-1)-levels[i])<.007)continue
      g.gain.setTargetAtTime(levels[i],t,moving?.064:i?.173:.366)
      if(i)n.playbackRate.setTargetAtTime(.973+.074*absolute,t,.31)
      this.prev[i]=levels[i]
    }
  }
  close(id,load,velocity,rate){
    const {d,c}=this
    if(!material[id]||!transmission[id]||d.bypass||!d.drive||d.muted||c.currentTime-this.lastSeat<.176)return
    this.lastSeat=c.currentTime
    const variant=d.raw?.key?.split('-')?.at(-1)||52
    const hit=this.hits[material[id][0]]
    const turn=++this.seed
    const [gain,band,tune]=transmission[id]
    // At a free stroke (e.g. after the ball has burst) the ram stops
    // hydraulically. There is no steel-on-steel strike through air.
    const speed=clamp(abs(velocity)/46)
    const energy=load*(.44+.24*d.hand.pressureScale+.21*speed)+.11*speed*load*load
    if(energy<.021)return
    const scale=gain*energy*(.958+.052*sin(turn*3.8))
    const pitch=tune*(.997+.02*sin(turn*1.313)+.053*sin(variant*1.38))*(.65+.35*rate)
    const contact=c.createBiquadFilter()
    contact.type='lowpass';contact.Q.value=-3.5
    contact.frequency.value=band*(.63+.29*energy+.11*speed)
    contact.connect(d.bed)
    const voice=d.source(hit,contact,c.currentTime+.001,0,pitch,Infinity,scale,.00034)
    voice.n.addEventListener('ended',()=>contact.disconnect(),{once:true})
  }
  after(id,at,load,activity){
    const {d,c}=this
    if(!material[id]||d.bypass||!d.buffers||c.currentTime-this.lastRelease<.14)return
    if(d.hand.loose||d.hand.soft||d.hand.timber&&at>d.hand.contact+.712)return
    this.lastRelease=c.currentTime
    const turn=++this.seed
    const body=decay(c,d.buffers[0],id,at,load,activity,turn*149+round(at*2131))
    if(body)d.source(body,d.split,c.currentTime+.002,0,1,Infinity,1,.0012)
  }
}
