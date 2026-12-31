// Detached fragments have separate material clocks. Schedule simultaneous
// clocks as one WXZ signal. A physical stop may include only the subset of
// fragments already in flight, at their own offsets in that signal.
export class Drops{
  constructor(raw){
    this.pcm=raw.flights
    this.rate=raw.meta.rate
    this.groups=new Map()
    for(const [i,j,p,n,scale] of raw.meta.sideHits){
      if(!this.groups.has(i))this.groups.set(i,[])
      this.groups.get(i).push({j,p,n,gain:scale/32768})
    }
    for(const waves of this.groups.values())waves.sort((a,b)=>a.j-b.j)
    this.scheduled=new Map()
    this.sources=[]
    this.clear()
  }
  clear(){
    this.speed=0
    this.batch=-1
    this.sources.length=0
    this.scheduled.clear()
  }
  mix(c,packets,duration){
    const b=c.createBuffer(3,duration,this.rate)
    for(let k=0;k<3;k++){
      const channel=b.getChannelData(k)
      for(const {offset,w} of packets){
        const src=w.p+k*w.n,start=Math.max(0,-offset)
        for(let i=start;i<w.n;i++)channel[offset+i]+=this.pcm[src+i]*w.gain
      }
    }
    return b
  }
  activate(d,start,at,speed,frames){
    const c=d.ctx
    const factor=speed===1?1:speed===.5?1.5:speed===.25?2.5:4
    if(this.speed!==speed){
      for(const voice of this.sources)d.retire(voice,.009)
      this.clear()
      this.speed=speed
    }
    // During direct control the individual clocks become irreversible at
    // release. Only wake the mixer when an onset is close. Then pack all
    // nearby onsets on *already released* fragments into the same signal.
    // Their sub-frame positions stay intact, even when hands move rapidly.
    // Batch short fragments across successive display callbacks. A
    // fragment which has just come free can already have reached the
    // bench since the last mix. Keep its attack even on 30 Hz displays.
    const fresh=at===null&&this.batch>=0
    const elapsed=fresh?start-this.batch:0
    if(at===null){
      if(fresh&&elapsed<.027)return
      let imminent=false
      for(const [i,group] of this.groups){
        if(!(frames?.[i]>=0))continue
        const w=group[this.scheduled.get(i)||0]
        if(w&&w.j/this.rate-frames[i]<=speed*.039){imminent=true;break}
      }
      if(!imminent)return
    }
    const minSamples=Math.round(this.rate*speed*factor*Math.min(.036,elapsed+.0015))
    const packets=[]
    let duration=0,lead=0
    for(const [i,group] of this.groups){
      let next=this.scheduled.get(i)||0
      if(next>=group.length)continue
      const moving=(frames?.[i]??-1)>=0
      if(!moving&&at===null)continue
      const cursor=moving?frames[i]:at
      for(;next<group.length;next++){
        const w=group[next]
        // The lever can release many groups in successive display
        // frames. Limit the queued silence during direct manipulation.
        if(at===null&&w.j/this.rate-cursor>speed*.078)break
        const offset=Math.round((w.j-this.rate*cursor)*factor)
        if(offset+w.n<=0)continue
        if(fresh&&-offset<=minSamples)lead=Math.max(lead,-offset)
        duration=Math.max(duration,offset+w.n)
        packets.push({offset,w})
      }
      this.scheduled.set(i,next)
    }
    if(duration<=0)return
    if(at===null)this.batch=start
    if(lead>0){
      for(const p of packets)p.offset+=lead
      duration+=lead
    }
    const b=this.mix(c,packets,duration)
    const now=Math.max(c.currentTime,start)
    const voice=d.source(b,d.split,now,(now-start)*speed*factor,speed*factor,Infinity,1,.002)
    if(voice)this.sources.push(voice)
  }
}
