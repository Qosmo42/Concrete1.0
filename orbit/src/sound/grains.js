import {clamp,random} from '../../../src/core.js'

// Reread only the flight paths already in progress at a physical stop.
// Their ages differ after successive arrests and restarts. For each
// change in normal velocity at the steel, the contact offset comes from
// the fragment clock. Nothing can trigger before the chip is in flight.
const voice={
  // lowest resonance, decay, dry proportion, impact scale, audibility
  marbles:[4356,.0142,.216,248,.061],
  claybrick:[1427,.00582,.642,433,.069],
  cups:[927,.00314,.513,156,.049],
  dragee:[2653,.00436,.462,74,.059]
}
export function arrivals(m,id,now,rate){
  const {info:a,hz,ticks}=m
  const {grainTrail:p,tables}=m.data
  const [dx,dy,dz]=tables.grainTrail.scale
  const [,tau,,norm]=voice[id]
  const events=new Map()
  let base=0
  for(let i=0,j=0;i<a.length;i+=5,j++){
    const start=base
    const n=a[i+1]
    base+=4*n
    const birth=a[i]/hz
    if(now+1e-7<birth||now>birth+n/hz)continue
    const age=(Math.max(now,ticks[j])-birth)*hz
    const radius=a[i+2]
    if(radius<.122)continue
    const stop=Math.min(n-1,age+hz*.814)
    for(let k=Math.floor(age)+1;k<stop;k++){
      const h=start+4*k+1
      const vy=(p[h-4]-p[h])*dy*hz
      if(vy<62.||p[h]*dy>radius+.31)continue
      const bounce=(p[h+4]-p[h])*dy*hz
      if(bounce<-vy*.2)continue
      const impulse=(vy+bounce)*radius*radius/norm
      if(impulse<.039)continue
      const t=(k-age)/hz/rate
      if(t>1.416)continue
      const x=p[h-1]*dx,z=p[h+1]*dz
      if(x*x+z*z>193*193)continue
      const key=Math.round(t/Math.max(.0019,tau*.297))*4+(x<0?1:0)+(z<0?2:0)
      const e=events.get(key)
      if(!e||e.impulse<impulse)events.set(key,{t,x,z,radius,impulse,j})
    }
  }
  return [...events.values()].sort((a,b)=>b.impulse-a.impulse).slice(0,83)
}

// Micro-impacts stay in world space like the other pressure voices. Shell,
// grit, molten coating and glass have distinct contact durations. Fold the
// smaller arrivals into the closest stronger one before synthesising.
export function landing(c,m,id,rate){
  if(!voice[id]||!m)return null
  const events=arrivals(m,id,m.last,rate)
  if(!events.length)return null
  const [center,tau,dry,norm,level]=voice[id]
  const fs=c.sampleRate,span=Math.max(...events.map(e=>e.t))+6*tau+.047
  const b=c.createBuffer(3,Math.ceil(span*fs),fs)
  const w=b.getChannelData(0),x=b.getChannelData(1),z=b.getChannelData(2)
  const speed=.739+.261*rate
  for(const e of events){
    const rnd=random(e.j*1129+Math.round(e.impulse*71)+85107)
    const width=rnd(.821,1.15)*Math.pow(.916/Math.max(.23,e.radius),.37)
    const pitch=Math.min(center*width,6963)*speed
    const step=pitch*2*Math.PI/fs
    const next=step*rnd(1.341,2.116)
    const start=Math.round(fs*e.t)
    const contact=tau*rnd(.672,1.14)/(speed*Math.sqrt(width))
    const A=level*Math.min(1.44,e.impulse**.62)*rnd(.73,1.19)
    const length=Math.min(Math.round(fs*contact*5.43),w.length-start)
    const inv=.591/Math.max(86,Math.hypot(e.x,e.z))
    const L=inv*e.x,R=inv*e.z
    let low=0
    for(let i=0;i<length;i++){
      const h=i/(contact*fs)
      const y=rnd(-1.,1.)
      low+=.267*(y-low)
      const resonance=.714*Math.sin(step*i)+.429*Math.sin(next*i)*Math.exp(-.48*h)
      const hiss=(y-.496*low)*Math.exp(-2.771*h)
      const tone=.58*Math.sin(i*6412/fs)*Math.exp(-i/(fs*.00263))
      const amp=A*Math.min(1,i/6)*Math.exp(-h)
      const p=amp*((1.-dry)*resonance+(.37+dry)*hiss+.31*tone)
      const t=start+i
      w[t]+=p;x[t]+=p*L;z[t]+=p*R
    }
  }
  // Sparse near reflections and a bounded peak even for a whole shower.
  const delay=Math.round(.00834*fs)
  let peak=.001
  for(let i=w.length-1;i>=0;i--){
    if(i>=delay)w[i]-=.261*w[i-delay]
    peak=Math.max(peak,Math.abs(w[i])+Math.hypot(x[i],z[i]))
  }
  return {b,gain:clamp(.237/peak),count:events.length}
}
