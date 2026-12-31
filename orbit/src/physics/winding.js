import {clamp} from '../../../src/core.js'
import {between} from '../source.js'

// Deflection, not take index, is the state variable for elastic turns.
// Stored torsion energy and the unloading envelope are tabulated on the
// same quadrature grid as the centre line.
export function winding(d,s){
  const {meta:m,deflect,forcePath,potential}=d
  const q=clamp(m.height-s.gap,0,deflect.at(-1))
  const [a,b,w]=between(deflect,q)
  const read=A=>A[a]+w*(A[b]-A[a])
  if(s.lift>0){
    const f=read(forcePath),U=read(potential)
    const prior=between(deflect,clamp(m.height-s.materialGap,0,deflect.at(-1)))
    const [lo,hi,r]=prior
    const stored=potential[lo]+r*(potential[hi]-potential[lo])
    s.work=Math.max(0,s.work-Math.max(0,stored-U)*(1.-m.drag*.82))
    s.force=f*(1-m.drag*Math.max(0,Math.sin(Math.PI*q/deflect.at(-1)))**.6)
  }
  s.helix={a,b,w,travel:q/deflect.at(-1),cover:Math.min(m.height,s.gap)}
  return s
}

// Reconstruct the shape at actual gap, then correct quantization along
// the wire using the exact end faces. Torsion is solved in material space.
export function centreLine(d){
  const {meta:m,tables:{curve:{scale,shape}},curve}=d
  const n=shape[1],length=n*3
  const p=new Float32Array(length)
  function update(s){
    const {a,b,w,cover,travel}=s.helix
    const base=a*length,end=b*length
    const C=(j,k)=>scale[k]*(curve[base+j]+w*(curve[end+j]-curve[base+j]))
    const h0=C(1,1),dy=cover-2*m.seat
    const dist=C(length-2,1)-h0,gain=dy/Math.max(.00001,dist)
    const vibration=s.oscillation
    let kick=0,yaw=0
    if(vibration){kick=vibration.ring;yaw=vibration.twist}
    else if(s.lift===0){
      // Decaying lateral response to tool separation. The very small
      // transverse component has a lower mode than axial spring surge.
      const t=s.t-m.depart
      if(t>0){
        kick=.376*Math.exp(-8.9*t)*Math.sin(51.*t)
        yaw=.188*Math.exp(-13.9*t)*Math.sin(117.9*t)
      }
    }
    kick*=1.-travel;yaw*=1.-travel
    for(let j=0,i=0;j<length;j+=3,i++){
      const u=i/(n-1),q=Math.sin(Math.PI*.5*u)
      const f=Math.sin(Math.PI*u)
      p[j]=C(j,0)+kick*q+yaw*f
      p[j+1]=m.seat+(C(j+1,1)-h0)*gain
      p[j+2]=C(j+2,2)+.371*kick*q-.682*yaw*f
    }
    return p
  }
  return {p,n,update}
}


// Free transverse ring following a hand-operated withdrawal. This small
// perturbation is separate from the axial solver. Keep it wholly above
// the anvil, and lock the plane ends on re-contact. The two underdamped
// terms use elapsed time from the sub-frame separation, not frame count.
export class Recoil {
  constructor(d){this.height=d.meta.height;this.cone=d.meta.cone;this.clear()}
  clear(){this.live=false;this.age=1;this.gain=0;this.value=null}
  advance(s,before,dt,manual){
    const gap=s.gap+s.lift,step=gap-before
    if(dt<=0)return false
    const old=this.live
    if(gap<this.height-.0001){this.clear();return old}
    if(manual&&before<this.height&&step>0){
      this.live=true
      this.age=dt*(gap-this.height)/step
      this.gain=clamp(step/dt/129,.019,1.44)
    }else if(old)this.age+=dt
    if(!this.live)return false
    if(this.age>.739){this.clear();return true}
    const t=this.age,rate=this.cone?1.171:1
    const a=this.gain*(this.cone?.873:1)
    this.value={ring:a*.376*Math.exp(-8.9*t)*Math.sin(51.*rate*t),
                twist:a*.188*Math.exp(-13.9*t)*Math.sin(117.9*rate*t)}
    return true
  }
}
