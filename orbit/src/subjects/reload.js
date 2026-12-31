import {clamp} from '../../../src/core.js'
import {rigidBodies} from './fragments.js'

// A free shard can turn on edge as the die withdraws. Fit the shard
// under the returning tool using a rigid swing about a horizontal axis.
// The set of verticals that fit need not be convex. At the lower stop
// we know a feasible normal from the *same piece*, or its first pose
// after cleaving. Only the normal is borrowed. The current position,
// in-plane rotation, material, visibility and fracture topology persist.
export function reloading(data,shape,pose=rigidBodies(data)){
  const {bodies,vertices}=shape
  const saved=new Float32Array(pose.matrices.length)
  const m=pose.matrices
  let seat=0,original=-1,applied=null,reference=null
  function prepare(){
    let frame=0
    const c=data.clock
    for(let i=4;i<c.length;i+=4)if(c[i+1]<c[frame*4+1])frame=i/4
    seat=c[frame*4+1]
    const base=rigidBodies(data)
    base.sample(frame,Float64Array.from(base.active,(_,j)=>Math.max(frame,data.life[2*j])))
    reference=base.matrices
  }
  const slopes=new Float64Array(21)
  function constrain(gap){
    if(!reference)prepare()
    const r=data.meta.die,p=vertices
    for(let j=0;j<bodies.length;j+=3){
      const id=bodies[j]
      if(!pose.active[id])continue
      const k=id*12,x=m[k+3],h=m[k+7],z=m[k+11],d=Math.hypot(x,z)
      if(shape.support){
        const bound=shape.support[j+2]*.001+.0002
        if((h+bound<gap&&h>bound&&2*bound<=seat)||d>r+bound)continue
      }
      const a=bodies[j+1]*3
      const b=a+bodies[j+2]*3
      const X=m[k+4],Y=m[k+5],Z=m[k+6]
      const nx=x/Math.max(1e-7,d),nz=z/Math.max(1e-7,d)
      const rx=m[k]*nx+m[k+8]*nz,ry=m[k+1]*nx+m[k+9]*nz,rz=m[k+2]*nx+m[k+10]*nz
      let low=Infinity,high=-Infinity,push=0,maxPush=0
      for(let q=a;q<b;q+=3){
        const u=p[q],v=p[q+1],w=p[q+2],y=X*u+Y*v+Z*w
        low=Math.min(low,y);high=Math.max(high,y)
        if(h+y>=seat-.00016)maxPush=Math.max(maxPush,r+.0002-d-rx*u-ry*v-rz*w)
      }
      const level=Math.max(h,.00014-low)
      m[k+7]=level
      if(maxPush<=0)continue
      const clearance=gap-.00028
      const span=high-low
      if(span<=seat+.00017){
        m[k+7]=Math.max(.00005-low,Math.min(level,gap-.00005-high))
        continue
      }
      const x0=reference[k+4],y0=reference[k+5],z0=reference[k+6]
      const cosine=clamp(X*x0+Y*y0+Z*z0,-1,1)
      const dx=x0-cosine*X,dy=y0-cosine*Y,dz=z0-cosine*Z
      const length=Math.hypot(dx,dy,dz),theta=Math.atan2(length,cosine)
      const ux=(m[k]*dx+m[k+1]*dy+m[k+2]*dz)/(length||1)
      const uz=(m[k+8]*dx+m[k+9]*dy+m[k+10]*dz)/(length||1)
      const width=t=>{
        const A=Math.cos(t),B=Math.sin(t)/(length||1)
        const l=A*X+B*dx,n=A*Y+B*dy,o=A*Z+B*dz
        low=Infinity;high=-Infinity
        for(let q=a;q<b;q+=3){
          const v=l*p[q]+n*p[q+1]+o*p[q+2]
          low=Math.min(low,v);high=Math.max(high,v)
        }
        return high-low
      }
      const end=width(theta)
      if(end>seat+.00017||length<1.e-8){
        // A shard born outside the die escapes radially. Plan the edge
        // once at the lowest gap. Avoid switching edges halfway through
        // a stroke as individual vertices pass the rim.
        for(let q=a;q<b;q+=3){
          const u=p[q],v=p[q+1],w=p[q+2]
          const y=level+X*u+Y*v+Z*w
          if(y<seat-.00013)continue
          const over=r+.00016-d-rx*u-ry*v-rz*w
          if(over<=0)continue
          push=Math.max(push,over-1.27*Math.max(0,gap-y-.00014))
        }
        const amount=push
        m[k+3]+=amount*nx;m[k+11]+=amount*nz
        continue
      }
      // The width between parallel support planes can go *up* before
      // it goes down. Find a continuous majorant so the body starts
      // tipping before passing such a ridge, never popping through it.
      // Over an interval each support pair is sinusoidal. Its chord is
      // at most 1-cos(dt/2) low, or we use the exact endpoint support
      // derivative against the chord. Keep a finite angular speed.
      const n=20,step=theta/n
      const loss=1.-Math.cos(step),inv=step/Math.sin(step)
      let next=end
      slopes[n]=end
      for(let i=n-1;i>=0;i--){
        const here=i?width(step*i):span
        const tangent=next+(here-next+next*loss)*inv
        slopes[i]=Math.max(here,tangent,slopes[i+1]+step*1.79)
        next=here
      }
      if(clearance>=slopes[0]){
        width(0)
        m[k+7]=Math.max(.00005-low,Math.min(level,gap-.00005-high))
        continue
      }
      let i=0
      while(i+1<n&&slopes[i+1]>clearance)i++
      const t=step*(i+clamp((slopes[i]-clearance)/(slopes[i]-slopes[i+1])))
      width(t)
      const A=Math.cos(t),B=Math.sin(t)
      for(let j=0;j<3;j++){
        const xx=m[k+j],yy=m[k+j+4],zz=m[k+j+8]
        const side=ux*xx+uz*zz,delta=(A-1)*side-B*yy
        m[k+j]=xx+ux*delta;m[k+j+4]=A*yy+B*side;m[k+j+8]=zz+uz*delta
      }
      m[k+7]=Math.max(.00005-low,Math.min(level,gap-.00005-high))
    }
  }
  return {...pose,sample(f,cursors,gap=null){
    if(!cursors&&f===original&&gap===applied)return
    if(cursors||original!==f){
      pose.sample(f,cursors)
      if(gap!=null)saved.set(m)
      original=cursors?-1:f
    }else if(applied==null)saved.set(m)
    else m.set(saved)
    if(gap!=null)constrain(gap)
    applied=gap
  }}
}
