import {T,clamp,smooth} from '../../../src/core.js'

const {min,max,floor}=Math
export function bladeEdge(m,h){
  if(h<0)return -1.e5
  const line=m.lead+h*m.ratio
  if(line<m.halfWidth-.864*m.ratio)return line
  const p=m.profile
  if(h>=p[4][0])return m.halfWidth
  for(let j=2;j<=4;j++){
    if(h<=p[j][0]){
      const a=p[j-1],b=p[j]
      return a[1]+(b[1]-a[1])*clamp((h-a[0])/(b[0]-a[0]))
    }
  }
  return m.halfWidth
}

// Once the wedge is removed, the set of separated fibres stays fixed.
// Some of the cheek displacement is recoverable while the bottom ligament
// still connects the two sides. Estimate it from the remaining length.
export function releaseTimber(d,s,lift){
  s.woodGive=0
  const m=d.meta
  if(lift<=0)return s
  if(s.t>=m.start||s.force<=0){s.force=0;return s}
  const j=2*floor(s.i)
  const g=d.split[j]+(d.split[j+2]-d.split[j])*(s.i%1)
  const travel=clamp(m.height-s.materialGap,0,m.bladeTravel)
  const amount=min(travel*(.708-.379*g),1.734+1.927*travel/m.bladeTravel)
             *(1.-smooth(.849,1.,g))
  if(amount<1e-7){s.force=0;return s}
  const w=clamp(lift/amount),power=(1.-w)**1.43
  s.woodGive=amount*w
  s.work=max(0,s.work-s.force*.001*amount*(1.-power*(1.-w))/2.43)
  s.force*=power
  return s
}

export function splitState(s,d){
  const {meta:m,split}=d,i=floor(s.i),j=min(split.length-2,2*i+2)
  const f=s.i-i
  const depth=clamp(split[2*i+1]+f*(split[j+1]-split[2*i+1])-(s.woodGive||0)/m.bladeTravel)
  const growth=split[2*i]+f*(split[j]-split[2*i])
  const free=s.t>=m.start-1e-7
  const arrival=m.height-depth*m.bladeTravel
  const total=clamp(1.-growth)
  return {t:s.t,i:s.i,gap:s.gap,depth,growth,free,arrival,
     heel:depth*smooth(.46,1,growth),bind:smooth(.842,1.,growth),
     inv:1./Math.max(.0001,growth),early:total*growth*1.13}
}

// Segments use the same final hinge motion in the loaded and released
// branches. Only fibres behind the advancing tip of the crack can open.
export class Sector {
  constructor(d,k){
    this.d=d;this.k=k
    const m=this.m=d.meta,stock=this.stock=m.blocks[k]
    this.n=m.normal[k];this.u=Math.sign(this.n[0]);this.v=Math.sign(this.n[2])
    this.p=new T.Vector3();this.q=new T.Quaternion()
    this.end=new T.Quaternion();this.shift=new T.Vector3()
    this.matrix=new T.Matrix4()
    this.G=new T.Matrix4().makeRotationFromQuaternion(this.q.fromArray(stock.q)).setPosition(...stock.offset).elements
    this.base=new T.Vector3().fromArray(stock.center)
    this.first=m.extremaCount.slice(0,k).reduce((a,b)=>a+b,0)*3
    this.last=this.first+3*m.extremaCount[k]
    this.minY=0
  }
  apply(state){
    const m=this.m
    this.f=state
    if(!state.free){
      this.p.set(0,0,0);this.q.identity();this.matrix.identity()
      return
    }
    const {d,q,p,shift,base}=this
    const seek=clamp(state.i-m.blockFrame,0,d.tables.rigid.shape[0]-1)
    const span=m.blocks.length*7
    const j=floor(seek),w=seek-j
    const x=j*span+7*this.k,y=min(x+span,d.rigid.length-span+7*this.k)
    q.fromArray(d.rigid,x+3).slerp(this.end.fromArray(d.rigid,y+3),w).normalize()
    p.fromArray(d.rigid,x).lerp(shift.fromArray(d.rigid,y),w)
    p.sub(shift.copy(base).applyQuaternion(q))
    const e=this.matrix.makeRotationFromQuaternion(q).elements
    let bottom=1e6
    const F=d.extrema
    for(let l=this.first;l<this.last;l+=3){
      const h=F[l]*e[1]+F[l+1]*e[5]+F[l+2]*e[9]+p.y
      bottom=min(bottom,h)
    }
    p.y+=max(0.,.00047-bottom)
    this.minY=max(.00047,bottom)
    this.matrix.setPosition(p)
  }
  // Store into caller-owned memory, also used for the fibres crossing
  // the cleft. A bevel can crush a protruding strand on the upper face.
  displacement(x,y,z,defect,result,j=0){
    const {m,f,G}=this
    const h=clamp(1.-(1.-y/m.height)*f.inv*(1.+defect*f.early))
    const beam=h*h*(1.5-.5*h)
    const opened=beam+f.bind*(1.-beam)
    const yy=y+opened*f.heel*(G[1]*x+(G[5]-1)*y+G[9]*z+G[13])
    const width=f.depth*opened
    let xx=x+width*((G[0]-1)*x+G[4]*y+G[8]*z+G[12])
    let zz=z+width*(G[2]*x+G[6]*y+(G[10]-1)*z+G[14])
    if(yy>=f.arrival-.0001&&f.depth>0){
      const w=bladeEdge(m,max(0,yy-f.arrival))+.00053
      // Local crushing of the fibre ends. Blend a little of this shift
      // into the next millimetre instead of flattening an entire ridge.
      const ux=xx*this.u-w
      if(ux<.183)xx=this.u*(w+(ux>.0?ux+.014*(1.-ux/.183)**2:.014*Math.exp(ux/.4)))
      const uz=zz*this.v-w
      if(m.white&&uz<.183)zz=this.v*(w+(uz>.0?uz+.014*(1.-uz/.183)**2:.014*Math.exp(uz/.4)))
    }
    result[j]=xx;result[j+1]=yy;result[j+2]=zz
  }
  point(x,y,z,defect,out){
    if(!this.f.free){this.displacement(x,y,z,defect,out);return}
    const g=this.matrix.elements
    out[0]=x*g[0]+y*g[4]+z*g[8]+g[12]
    out[1]=x*g[1]+y*g[5]+z*g[9]+g[13]
    out[2]=x*g[2]+y*g[6]+z*g[10]+g[14]
  }
}
