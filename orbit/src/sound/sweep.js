// Hand-operated sound. Fast movement may cross several hundred ms of
// local waveform in one display interval. Preserve short material fronts,
// and overlap the non-impulsive texture on a separate, nearly unity-rate
// clock. All decisions are made from the same orbitable W,X,Z signal.
import {clamp} from '../../../src/core.js'
const {sqrt,floor,ceil,max,min,abs,round}=Math

function character(kind){
  // Typical duration of a distinct impact, sparsity of new attacks and
  // sharpness of the travelling texture, in physical time.
  const family={
    marbles:[.123,.046,.96],bearing:[.134,.053,.95],bowling:[.109,.048,1.04],
    coins:[.093,.031,.96],studs:[.082,.038,.99],forge:[.094,.044,1.06],
    can:[.064,.025,.86],helmet:[.093,.038,.95],flask:[.077,.034,.97],copper:[.078,.049,.93],
    chips:[.048,.018,.94],bricks:[.063,.022,.96],crayons:[.054,.023,.88],
    claybrick:[.081,.027,1.04],coil:[.143,.037,.907],gummy:[.041,.029,1.1],
    dragee:[.061,.021,.96],cups:[.069,.025,.97],timber:[.101,.023,.975],
    napkins:[.042,.029,.94]
  }
  const [tail,separation,friction]=family[kind]||[.064,.032,1.]
  return {tail,separation,friction}
}

function attacks(buffer,profile){
  const fs=buffer.sampleRate,n=round(fs*.002),size=ceil(buffer.length/n)
  const m=buffer.getChannelData(0),x=buffer.getChannelData(1),z=buffer.getChannelData(2)
  const low=new Float32Array(size),high=low.slice(),flux=low.slice(),level=low.slice()
  let lp=0,mid=0,prev=0,baseline=0,top=0,edge=0,tonal=0,total=0
  for(let j=0;j<size;j++){
    const end=min(m.length,(j+1)*n)
    let l=0,a=0,h=0,r=0,p=0
    for(let i=j*n;i<end;i++){
      const w=m[i],upper=w-prev
      lp+=.046*(w-lp)
      mid+=.268*(w-mid)
      l+=lp*lp;a+=(mid-lp)*(mid-lp);h+=upper*upper
      r+=w*w+.36*(x[i]*x[i]+z[i]*z[i])
      p=max(p,abs(w))
      prev=w
    }
    const u=sqrt(l/n),v=sqrt(a/n),b=sqrt(h/n)
    const e=level[j]=sqrt(r/n)
    low[j]=u;high[j]=b;total+=e*e
    // Three independent onset probes prevent a low note from masking a
    // fine sugar crack and a loud crack from suppressing the lower thud.
    const rise=.63*max(0.,u-tonal)+.86*max(0.,v-baseline)+.88*max(0.,b-edge)
    flux[j]=rise+max(0,e-(level[j-1]||0))*.26+.022*p
    tonal+=(u-tonal)*(u>tonal?.39:.154)
    baseline+=(v-baseline)*(v>baseline?.46:.126)
    edge+=(b-edge)*(b>edge?.47:.147)
    top=max(e,top)
  }
  const rms=sqrt(total/size)
  const candidates=[],quiet=max(.00031,.106*rms,.0071*top)
  for(let j=1;j<size-1;j++){
    const s=flux[j]
    if(s<quiet||s<flux[j-1]||s<=flux[j+1])continue
    let base=0,rise=0
    for(let i=j-12;i<j-1;i++)if(i>=0)base+=level[i]/11
    const band=high[j]+low[j]*.46
    const merit=s+level[j]*.14+band*.12
    rise=merit/(base+.0077)
    if(merit<max(.009,rms*.46)||rise<.703)continue
    const score=merit*(.72+.163*min(rise,4.))
    candidates.push({j,score,rise})
  }
  candidates.sort((a,b)=>b.score-a.score)
  const locked=new Uint8Array(size),bursts=[]
  for(const p of candidates){
    const {j,score,rise}=p
    if(locked[j])continue
    const mask=clamp(.11+rise*.289+score*.893,.224,1)
    const range=ceil(profile.separation*fs/n*(.72+.653*mask))
    locked.fill(1,max(0,j-range),j+range+1)
    let first=j
    while(first>max(0,j-6)&&level[first-1]>level[j]*.13&&level[first-1]<=level[first]*1.13)first--
    const origin=first*n/fs
    const t=j*n/fs
    const begin=max(0,origin-.0031)
    const length=profile.tail*(.481+.584*mask)
    bursts.push({at:origin,begin,t,stop:min(buffer.duration,t+length),score,mask})
  }
  bursts.sort((a,b)=>a.t-b.t)
  // The attack and its original local decay are carried once. Leave
  // untouched ambience outside the window and a complementary residual.
  const gate=new Float32Array(m.length)
  for(let j=0;j<bursts.length;j++){
    const b=bursts[j],next=bursts[j+1]
    if(next)b.stop=min(b.stop,max(b.t+.006,next.begin))
    const lead=floor(b.begin*fs),slot=max(1.,fs*b.at-lead)
    const tail=min(m.length,ceil(b.stop*fs))
    const up=max(1.,(tail-b.t*fs)*.613)
    for(let i=lead;i<tail;i++){
      const u=min(1,(i-lead)/slot,(tail-i)/up)
      gate[i]=max(gate[i],(u*u*(3-2*u))*b.mask)
    }
  }
  return {bursts,gate,rms,top}
}

function split(c,buffer,shape){
  const a=c.createBuffer(3,buffer.length,buffer.sampleRate)
  const b=c.createBuffer(3,buffer.length,buffer.sampleRate)
  for(let k=0;k<3;k++){
    const src=buffer.getChannelData(k)
    const edge=a.getChannelData(k),body=b.getChannelData(k)
    for(let i=0;i<src.length;i++){
      const head=shape.gate[i]*src[i]
      edge[i]=head;body[i]=src[i]-head
    }
  }
  return [a,b]
}

export class Sweep{
  constructor(desk,buffer,kind){
    this.d=desk
    this.profile=character(kind)
    const events=attacks(buffer,this.profile)
    this.notes=events.bursts
    this.top=events.top
    this.fs=buffer.sampleRate
    const [pulse,body]=split(desk.ctx,buffer,events)
    this.pulse=pulse;this.body=body
    this.reset()
  }
  reset(){
    this.front=-1
    this.tick=-1
    this.lastNote=-1
    this.voice=null
    this.grain=null
    this.stamp=-1
    this.speed=1.
    this.lastId=-1
    this.heard=0
  }
  preview(a,b,now,cut){
    b=min(cut,b)
    if(b<=a||b<=this.front||!this.d.ctx)return
    const begin=max(this.front,a-.0036)
    const dt=now-this.tick
    const rate=this.tick<0||dt>.14?clamp((b-a)*60,.18,5.3):clamp((b-a)/max(.006,dt),.02,8.)
    this.speed=this.tick<0?rate:this.speed+.47*(rate-this.speed)
    this.tick=now
    this.front=b
    // Wake the small number of distinct attacks in this display step.
    // The time of each leading edge, not the loudest bin, triggers it.
    const notes=this.notes
    let left=0,right=notes.length
    while(left<right){
      const mid=(left+right)>>1
      if(notes[mid].at<begin)left=mid+1
      else right=mid
    }
    const spans=[]
    for(let k=left;k<notes.length&&notes[k].at<=b+.00016;k++){
      if(k>this.lastId){spans.push(notes[k]);this.lastId=k}
    }
    const count=spans.length
    const limit=clamp(ceil((dt>.08?.017:dt)*97),2,5)
    if(count>limit)spans.sort((a,b)=>b.score-a.score).splice(limit)
    spans.sort((a,b)=>a.at-b.at)
    const when=min(now+.021,max(now+.0019,this.lastNote+.0057))
    const wait=clamp(min(dt,.022)/max(1,spans.length),.0057,.013)
    let voice=null
    if(spans.length){
      const intensity=.994/(1.+max(0,this.speed-1.3)*.052+max(0,count-1)*.069)
      if(spans.length===1){
        const p=spans[0]
        voice=this.d.source(this.pulse,this.d.split,when,p.begin,1,min(p.stop,cut)-p.begin,intensity,.00059,.0017)
      }else{
        const batch=this.mix(spans,cut,wait)
        if(batch)voice=this.d.source(batch,this.d.split,when,0,1,Infinity,intensity,.00059)
      }
      if(voice){
        voice.held=true
        this.voice=voice
        this.heard+=spans.length
        this.lastNote=when+wait*(spans.length-1)
      }
    }
    return this.texture(a,b,now,cut)||voice
  }
  mix(group,cut,wait){
    const notes=group.map((p,i)=>({
      start:round(i*wait*this.fs),first:floor(p.begin*this.fs),last:floor(min(p.stop,cut)*this.fs)
    }))
    const total=max(...notes.map(n=>n.start+n.last-n.first))
    if(total<2)return
    const wave=this.d.ctx.createBuffer(3,total,this.fs)
    for(let k=0;k<3;k++){
      const from=this.pulse.getChannelData(k),to=wave.getChannelData(k)
      for(const {start,first,last} of notes){
        for(let j=first;j<last;j++)to[start+j-first]+=from[j]
      }
    }
    return wave
  }
  align(expected,ideal,maxSource){
    if(abs(expected-ideal)<.0033)return expected
    // WSOLA for the travelling scrape. Search a short band for the best
    // coherent overlap on mid, then carry the same index into both sides.
    const input=this.body.getChannelData(0)
    const step=6,span=402
    const left=round(expected*this.fs),centre=round(ideal*this.fs)
    const last=min(input.length,round(maxSource*this.fs))-span-3
    if(left<0||left>last||centre<2||centre>last)return ideal
    let norm=0
    for(let j=0;j<span;j+=step)norm+=input[left+j]*input[left+j]
    if(norm<.000004)return ideal
    let best=-2,pick=centre
    const score=(i)=>{
      let a=0,b=0
      for(let j=0;j<span;j+=step){
        const s=input[i+j]
        a+=s*input[left+j];b+=s*s
      }
      return 2*a/(norm+b+1e-10)-.00000121*(i-centre)**2
    }
    for(let i=max(0,centre-326),end=min(last,centre+326);i<=end;i+=4){
      const q=score(i)
      if(q>best){pick=i;best=q}
    }
    for(let i=max(0,pick-3),end=min(last,pick+3);i<=end;i++){
      const q=score(i)
      if(q>best){pick=i;best=q}
    }
    return pick/this.fs
  }
  texture(a,b,t,cut){
    if(t-this.stamp<.021||t<0)return null
    this.stamp=t
    const speed=this.speed
    // Short overlapping windows cover sliding, crackling and air flow.
    // Keep their fine acoustic structures in their native frequency range.
    const ratio=clamp(.968+.031*speed,.923,1.089)
    const seconds=.076
    let source=max(0,b-min(.021,.011*speed))
    const last=this.grain
    const maxSource=min(cut,this.body.duration)
    let coherent=false
    if(last&&t-last.t<.057){
      const expected=last.at+(t-last.t)*last.ratio
      source=this.align(expected,source,maxSource)
      coherent=abs(expected-source)<.00012
    }
    const length=min(seconds,(maxSource-source)/ratio)
    if(length<=.0035)return null
    const amplitude=(.461+.496*sqrt(clamp(speed*1.6)))*this.profile.friction
    const voice=this.d.source(this.body,this.d.split,t+.0034,source,ratio,length,amplitude,coherent?.0197:.0157,.027)
    if(voice){
      if(last&&last.voice&&!last.voice.stopping)this.d.retire(last.voice,coherent?.0231:.026)
      this.grain={at:source,t,ratio,voice}
    }
    return voice
  }
}
