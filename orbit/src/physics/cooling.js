// Accumulate only the extra heat transfer caused by live operation.
// The archived stroke already contains plastic work, sliding heat and
// both moving tools. On return to that stroke the offset diffuses with
// the new shape of the same material cells, including the ring bore.
const width=19,height=49,steel=width*height,die=34*16
const {max,min,round,exp}=Math
export class Cooling{
  constructor(data){
    const w=this.w=new WebAssembly.Instance(new WebAssembly.Module(data.steelHeat)).exports
    const {temperature,carbon,tool,friction,transfer}=data.meta.thermal
    const stock=data.meta.stock
    w.bore(stock.bore||0)
    w.start(stock.radius,stock.height,temperature,tool,carbon,friction,transfer)
    this.width=w.heatColumns()
    this.packet=new Uint16Array(w.memory.buffer,w.storage(),this.width)
    this.correction=new Float32Array(w.memory.buffer,w.clearHeat(),steel+2*die)
    this.data=data
    this.fps=data.meta.sampleHz
    this.born=new Float64Array(data.meta.bodies)
    this.version=0
    this.reset(0)
  }
  reset(t){
    this.w.clearHeat()
    this.version++
    this.time=0;this.error=0;this.idle=0
    this.born.fill(-1)
    for(const [id,birth] of this.data.meta.detached)if(t>=birth)this.born[id]=0
  }
  integrate(t,dt,lift,travel){
    if(dt<=1.e-8)return
    const d=this.data
    const i=min(d.clock.length/4-1,round(t*this.fps))
    const k=i*this.width
    this.packet.set(d.heatStore.subarray(k,k+this.width))
    const force=d.clock[i*4+2],give=d.thermalGive[i*2]
    const actual=lift>0?force*max(0,1.-lift/max(1.e-8,give)):force
    this.error=this.w.exchangeHeat(dt,actual,force,travel?1:0)
    if(!travel)this.time+=dt
    this.version++
  }
  step(dt,s,previous){
    const t=s.cursor
    const travel=max(0,t-previous)
    const parked=s.mode==='rest'||s.mode==='lifting'||s.lift>0
    const surplus=parked?max(0.,dt*s.speed-travel):0.
    // A paused replay calls neither step nor integrate. Physical holds
    // advance up to 30 Hz. Resume on the exact stored reference time.
    const serial=this.version
    if(this.time>0&&travel>0){
      const steps=max(1,Math.ceil(travel*.12*this.fps))
      for(let i=0;i<steps;i++)this.integrate(previous+(i+.5)*travel/steps,travel/steps,s.lift,true)
    }
    if(travel>0)for(const [id,birth] of this.data.meta.detached)
      if(t>=birth&&this.born[id]<0)this.born[id]=this.time
    this.idle+=surplus
    if(this.idle>=.0333||travel>0){
      this.integrate(t,this.idle,s.lift,false)
      this.idle=0
    }
    return serial!==this.version
  }
  atTool(face,r){
    const t=min(32.9999,max(0,r/1.35)),j=t|0
    const k=steel+face*die+j,a=this.correction
    return a[k]+(a[k+1]-a[k])*(t-j)
  }
  wear(strip){
    const a=this.correction
    for(let j=0;j<height;j++){
      strip.rings[10*j+2]+=a[width*j+width-1]
      if(strip.inner)strip.inner[6*j+2]+=a[j*width]
    }
    for(let i=0;i<width;i++){
      strip.caps[4*i+1]+=a[i]
      strip.caps[4*i+3]+=a[i+steel-width]
    }
    for(let j=0;j<2;j++)for(let k=0;k<34;k++)strip.heat[34*j+k]+=a[steel+j*die+k]
  }
  flake(f,id,temp,clock,base){
    const a=this.correction,k=f.j*width+width-1
    let drop=a[k]+(a[k+width]-a[k])*f.t
    if(clock<f.birth)return max(24,temp+drop)
    const at=max(0,this.born[id])
    const t=max(0,this.time-at-max(0,clock-base)/this.fps)
    const detached=(clock-f.birth)/this.fps
    // A loose flake has its own thermal mass. The flight clock already
    // removes radiant heat during coasting. After landing account for
    // prolonged contact and the extra time since detachment only.
    drop*=exp(-detached*2.7)*(at>0?1:0)
    const p=f.poses,n=p.length
    const onTool=p[n-6]>6.9
    const surface=onTool?this.data.meta.thermal.tool:24.
    const tau=(.00374*f.thick)/(onTool?.00089:.00087)
    return max(24,min(temp+drop,surface+(temp+drop-surface)*exp(-t/tau)))
  }
}
