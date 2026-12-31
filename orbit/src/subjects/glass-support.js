import {rigidBodies} from './fragments.js'

// Keep the contact constraint live between two recorded solver ticks.
// This is especially important for chips tumbling on one of their corners.
// Solve the minimum rigid translation first. At the rim use a separating
// plane in (radial,height) coordinates. A vertical clamp alone would put
// the escaped pieces back on top of the bed.
export function glassPoses(take,surface){
  const state=rigidBodies(take)
  const {clock:c,meta:{die}}=take
  const {bodies,vertices,points,support}=surface
  const {active,matrices:m}=state
  const p=new Float32Array(points.length*3)
  let room=0
  for(let j=0;j<points.length;j++){
    const i=points[j]*3
    p[3*j]=vertices[i];p[3*j+1]=vertices[i+1];p[3*j+2]=vertices[i+2]
  }
  for(let j=0;j<support.length;j+=3)room=Math.max(room,support[j+1]-support[j])
  const x=new Float32Array(room),y=new Float32Array(room)
  const vertical=new Float32Array(33),lateral=new Float32Array(33)
  for(let j=0;j<=32;j++){
    lateral[j]=Math.sin(Math.PI*j/64)
    vertical[j]=j===32?0:Math.cos(Math.PI*j/64)
  }
  function rim(k,a,b,radius,level,gap,upper,bound){
    const ux=m[k+3]/radius,uz=m[k+11]/radius,sign=upper?-1:1
    const rx=m[k]*ux+m[k+8]*uz,ry=m[k+1]*ux+m[k+9]*uz,rz=m[k+2]*ux+m[k+10]*uz
    const side=radius-level-.00012
    const bias=Math.min(0,bound)
    let verts=0
    for(let j=a;j<b;j+=3){
      const X=p[j],Y=p[j+1],Z=p[j+2]
      x[verts]=rx*X+ry*Y+rz*Z+side
      y[verts++]=sign*(m[k+4]*X+m[k+5]*Y+m[k+6]*Z+m[k+7]-gap)+bias-.00012
    }
    let best=Infinity,radial=0,shift=bias
    for(let h=0;h<=32;h++){
      const nx=lateral[h],ny=vertical[h]
      let d=-1e8
      for(let j=0;j<verts;j++){
        d=Math.max(d,-x[j]*nx-y[j]*ny)
        if(d*d>best&&d>0)break
      }
      if(d<=0){radial=0;shift=bias;break}
      if(d*d>best)continue
      let dy=d*ny,dx=d*nx
      if(dy>bound-bias){
        if(h===0)continue
        dy=bound-bias;dx=(d-ny*dy)/nx
      }
      const cost=dx*dx+dy*dy
      if(cost<best){best=cost;radial=dx;shift=dy+bias}
    }
    if(upper&&radial>.43){
      // The whole inclined face may lie to the side of the disk. A
      // tangent through the centre is too conservative for a long flake.
      // Refine the normal using actual contact points close to the rim.
      let penetration=-1e6,overhang=0
      for(let j=a;j<b;j+=3){
        const X=p[j],Y=p[j+1],Z=p[j+2]
        const h=m[k+4]*X+m[k+5]*Y+m[k+6]*Z+m[k+7]-gap
        if(h<0)continue
        const r=Math.hypot(m[k]*X+m[k+1]*Y+m[k+2]*Z+m[k+3],m[k+8]*X+m[k+9]*Y+m[k+10]*Z+m[k+11])
        if(r<level){penetration=Math.max(penetration,h);overhang=Math.max(overhang,level-r)}
      }
      radial=overhang<.55&&penetration>.035?overhang+.001:0
      shift=radial?bias:Math.max(bias,Math.min(Math.max(0,penetration),bound+.018))
    }
    m[k+3]+=ux*radial
    m[k+7]+=sign*shift
    m[k+11]+=uz*radial
  }
  let prev=-1
  const bed=193
  function sample(f,cursors=null){
    if(!cursors&&f===prev)return
    prev=cursors?-1:f
    state.sample(f,cursors)
    const lo=Math.floor(f)*4+1,hi=Math.min(lo+4,c.length-3)
    const gap=c[lo]+(f-Math.floor(f))*(c[hi]-c[lo])
    for(let j=0;j<bodies.length;j+=3){
      const id=bodies[j]
      if(!active[id])continue
      const k=12*id,h=m[k+7],rr=m[k+3]*m[k+3]+m[k+11]*m[k+11]
      const e=support[j+2]*.001+.00017
      const tool=rr<(die+e)**2&&h+e>gap&&h-e<gap+17
      const table=rr<(bed+e)**2&&h-e<0&&h+e> -37
      if(!table&&!tool)continue
      const a=support[j]*3,b=support[j+1]*3
      let low=Infinity,high=-Infinity
      const q=m[k+4],r=m[k+5],s=m[k+6]
      for(let t=a;t<b;t+=3){
        const v=q*p[t]+r*p[t+1]+s*p[t+2]
        low=Math.min(low,v);high=Math.max(high,v)
      }
      const floor=.0001-h-low,roof=tool?gap-h-high-.0001:1e6
      if(floor<=0&&roof>=0)continue
      if(floor>0&&rr>(bed-e)**2)rim(k,a,b,Math.sqrt(rr),bed,0,false,roof)
      else if(roof<0&&rr>(die-e)**2)rim(k,a,b,Math.sqrt(rr),die,gap,true,-floor)
      else m[k+7]+=floor>roof?(floor+roof)*.5:Math.max(floor,Math.min(0,roof))
    }
  }
  return {...state,sample}
}
