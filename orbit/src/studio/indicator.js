// Absolute load ranges in N. The calibrated face and digital bar use
// exactly the same scale throughout an experiment, including after a snap.
export function range(peak){
  if(!Number.isFinite(peak)||peak<=0)return 1
  const decade=10**Math.floor(Math.log10(peak))
  for(const tick of [1,1.2,1.5,2,2.5,3,4,5,6,8,10]){
    const mark=tick*decade
    if(peak<=mark)return mark
  }
  return decade*10
}

// The dial movement has finite inertia and damping. Exact solution of
// x'' + 2 g x' + w² x = w² F for a linearly changing load. Integrate on
// the high-rate force curve, independent of render speed and seek order.
const w=49.4,g=36.68,l=Math.sqrt(w*w-g*g),lag=2*g/(w*w)
function advance(a,b,t,x,v,out){
  if(t<=1e-9){out.x=x;out.v=v;return}
  const rate=(b-a)/t,p=x-a+lag*rate,q=(v-rate+g*p)/l
  const h=Math.exp(-g*t),c=h*Math.cos(l*t),s=h*Math.sin(l*t)
  const y=p*c+q*s
  out.x=b-lag*rate+y
  out.v=rate-g*y+l*(q*c-p*s)
}
export class Indicator{
  constructor(d){
    const raw=d.scope||d.clock,step=d.scope?2:4
    const lead=raw[0]>1.e-8?1:0
    this.n=raw.length/step+lead
    // t, F, register, needle position, angular velocity
    const points=this.points=new Float64Array(this.n*5)
    let f=0,t=lead?Math.max(0,raw[0]-(raw[step]-raw[0])):0,mark=0
    points[0]=t
    this.x=0;this.v=0
    for(let j=0,i=lead*5;j<raw.length;j+=step,i+=5){
      const next=raw[j],load=Math.max(0,raw[j+(step===4?2:1)])
      advance(f,load,next-t,this.x,this.v,this)
      mark=Math.max(mark,load)
      points[i]=t=next;points[i+1]=f=load;points[i+2]=mark
      points[i+3]=this.x;points[i+4]=this.v
    }
    this.limit=range(Math.max(mark,d.meta.peak||0))
    this.small=this.limit<1000
    this.units=this.small?'N':'kN'
    this.scale=this.small?this.limit:this.limit/1000
  }
  read(s,live=false){
    const p=this.points
    if(s.t<p[0]){
      this.x=this.needle=this.mark=s.force;this.v=0
      return this
    }
    let l=0,h=this.n
    while(h-l>1){
      const k=(l+h)>>1
      if(p[5*k]>s.t)h=k
      else l=k
    }
    const i=5*l,t=s.t-p[i],k=h===this.n?i:i+5
    const f=p[i+1]+(p[k+1]-p[i+1])*(k===i?0:t/Math.max(.000000001,p[k]-p[i]))
    this.mark=Math.max(s.force,p[i+2],f)
    if(live||s.lift>0||s.held){
      this.x=s.force;this.v=0
    }else advance(p[i+1],f,t,p[i+3],p[i+4],this)
    this.needle=Math.max(0,Math.min(this.mark,this.x))
    return this
  }
}
