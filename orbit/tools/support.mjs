// Position-level nonpenetration for the full visible support. The reduced
// three-dimensional collision hulls drive the impulses. When opposing
// contacts pinch an elongated piece a vertical correction alone cannot
// satisfy both constraints. Project the angular constraint as well.
import {Vector3,Quaternion} from 'three'
const axis=new Vector3(),fix=new Quaternion(),d=new Vector3(),arm=new Vector3(),rot=new Quaternion(),q0=new Quaternion()
function bounds(v,p,q,gap,env){
  const {x,y,z,w}=q
  const xx=1-2*(y*y+z*z),xy=2*(x*y-w*z),xz=2*(x*z+w*y)
  const yx=2*(x*y+w*z),yy=1-2*(x*x+z*z),yz=2*(y*z-w*x)
  const zx=2*(x*z-w*y),zy=2*(y*z+w*x),zz=1-2*(y*y+x*x)
  const bx=p.x,bz=p.z,hx=bx-env.x,hz=bz-env.z
  let lo=-1e8,hi=1e8,lx=0,lz=0,ux=0,uz=0
  let pushBase=0,pushHead=0
  let ex=0,ez=0,fx=0,fz=0
  const br=env.bed*env.bed,tr=env.die*env.die
  for(let i=0;i<v.length;i+=3){
    const a=v[i],b=v[i+1],c=v[i+2]
    const ty=yx*a+yy*b+yz*c
    if(ty>env.floor-lo&&ty<gap-hi&&ty+p.y>=env.floor&&ty+p.y<=gap)continue
    const tx=xx*a+xy*b+xz*c,tz=zx*a+zy*b+zz*c
    const r=(tx+bx)**2+(tz+bz)**2
    const h=(tx+hx)**2+(tz+hz)**2
    if(r<br&&ty+p.y>env.floor-38.06){
      if(env.floor-ty>lo){lo=env.floor-ty;lx=tx;lz=tz}
      if(ty+p.y<env.floor-.001&&r>(env.bed-24)**2){
        const t=env.bed-Math.sqrt(r)
        if(t>pushBase){pushBase=t;ex=tx+bx;ez=tz+bz}
      }
    }
    if(h<tr&&(env.tall||ty+p.y<=gap+39.)){
      if(gap-ty<hi){hi=gap-ty;ux=tx;uz=tz}
      if(ty+p.y>gap+.001&&h>(env.die-24)**2){
        const t=env.die-Math.sqrt(h)
        if(t>pushHead){pushHead=t;fx=tx+hx;fz=tz+hz}
      }
    }
  }
  return {lo,hi,lx,lz,ux,uz,pushBase,pushHead,ex,ez,fx,fz}
}
function shift(p,x,z,a){
  const k=(a+.014)/Math.max(.01,Math.hypot(x,z))
  p.x+=x*k;p.z+=z*k
}
export function seal(o,gap,prev,dt,env,stats){
  const b=o.body,s=o.s,points=o.full||s.points
  if(!b||o.fixed||!points||s.skipPlane||b.isSleeping())return
  const p=b.translation(),extent=s.extent
  if(p.y>extent+env.floor+.01&&p.y<gap-extent-.01)return
  const start={x:p.x,y:p.y,z:p.z}
  q0.copy(b.rotation());rot.copy(q0)
  let r=bounds(points,p,rot,gap,env),spin=false
  if(o.s.children)o.underLoad=(r.hi-p.y<.17)
  if(p.y>r.lo-.00033&&p.y<r.hi+.00033)return
  let best=Math.max(0,r.lo-r.hi),tries=0
  // At the rounded perimeter a point may slide out from under the tool
  // or run down the outside of the table. Never teleport it over a rim.
  for(;tries<11;tries++){
    const excess=r.lo-r.hi
    if(r.pushBase>0&&r.lo>p.y+.008&&r.pushBase<Math.min(4.6,(r.lo-p.y)*.87)){
      shift(p,r.ex,r.ez,r.pushBase)
      r=bounds(points,p,rot,gap,env)
      continue
    }
    if(r.pushHead>0&&r.hi<p.y-.008&&r.pushHead<Math.min(5.4,(p.y-r.hi)*1.2+Math.max(0,excess)*.33)){
      shift(p,r.fx,r.fz,r.pushHead)
      r=bounds(points,p,rot,gap,env)
      continue
    }
    if(excess<.002)break
    let dx=r.ux-r.lx,dz=r.uz-r.lz
    let width=Math.sqrt(dx*dx+dz*dz)
    if(width<.007){
      dx=.47;dz=.53;width=Math.hypot(dx,dz)
    }
    axis.set(dz/width,0,-dx/width)
    const angle=Math.min(.035,(Math.sqrt(width*width+2*excess*Math.max(2,gap))-width)/Math.max(2,gap)+.000014)
    d.set(dx,0,dz)
    fix.setFromAxisAngle(axis,angle)
    const next=fix.multiply(rot)
    const trial=bounds(points,p,next,gap,env)
    if(trial.lo-trial.hi>excess-.0005){
      if(r.pushHead>0&&r.pushHead<2.7){
        shift(p,r.fx,r.fz,r.pushHead)
        r=bounds(points,p,rot,gap,env)
        continue
      }
      break
    }
    spin=true;rot.copy(next);r=trial
  }
  if(spin){
    b.setRotation(rot,false)
    // Remove only the component causing renewed penetration.
    const w=b.angvel()
    const a=w.x*axis.x+w.z*axis.z
    if(a<0)b.setAngvel({x:w.x-axis.x*a*.96,y:w.y,z:w.z-axis.z*a*.96},false)
  }
  if(r.lo>r.hi+.01){stats.residual++;o.wedged=true}
  if(o.s.children&&r.hi-p.y<.17)o.underLoad=true
  p.y=r.lo>r.hi?(r.lo+r.hi)*.5:Math.min(r.hi,Math.max(p.y,r.lo))
  const delta=d.set(p.x-start.x,p.y-start.y,p.z-start.z)
  if(delta.length()>.00001){
    b.setTranslation(p,false)
    stats.max=Math.max(stats.max,delta.length())
    stats.count++
    const u=b.linvel()
    if(delta.y>.0007&&u.y<0)u.y=0
    if(delta.y<-.0007&&u.y>(gap-prev)/dt)u.y=(gap-prev)/dt
    if(Math.abs(delta.x)+Math.abs(delta.z)>.0001){
      const a=Math.min(0,(delta.x*u.x+delta.z*u.z)/(delta.x**2+delta.z**2))
      u.x-=delta.x*a;u.z-=delta.z*a
    }
    b.setLinvel(u,false)
  }
}
