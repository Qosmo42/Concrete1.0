// Working faces of this fixture. Heights in the steel solver's world frame.
// The two linear bands on the edge follow bevel() in rig/machine.
const {sqrt,floor}=Math, tilt=1/Math.sqrt(2)
const studs=[[0,1],[tilt,tilt],[1,0],[tilt,-tilt],[0,-1],[-tilt,-tilt],[-1,0],[-tilt,tilt]]
function bevel(r,R,b){
  const d=(R-r)/b
  return d>=1?0:d>.23?b*.54*(1-d)/.77:b*(1.-2*d)
}
export function seat(x,z,r=sqrt(x*x+z*z)){
  if(r<=48)return 12-bevel(r,48,.62)
  if(r<=60){
    if(r>50.49&&r<57.51){
      const axis=studs[floor(Math.atan2(x,z)*(4/Math.PI)+8.5)%8]
      const u=x-54*axis[0],v=z-54*axis[1],a=2.97
      const s=(u*u+v*v)/(a*a)
      if(s<1.18**2){
        if(s<.47**2)return 7+.995*a
        if(s<.86**2)return 7+.955*a
        if(s<=1)return 7+.88*a
        if(s<1.1**2)return 7+.305*a
        return 7+.17*a
      }
    }
    return 7-bevel(r,60,1.5)
  }
  return r<192.8?0:-62
}
export function roof(r,R,gap){
  return r<=R?gap+bevel(r,R,.95):Infinity
}


// Collision detection uses the same bent skin and serrations as the drawing.
// The support vector is measured from the centre of mass, in world mm.
import {v3} from '../../src/core.js'
const {abs,max,min,sin,cos}=Math
const tangent1=.54/.77,d1=1/sqrt(1+tangent1**2),d2=1/sqrt(5)
function footprint(f){
  let points=f.collision
  if(points)return points
  const t=.5*f.thick
  points=f.collision=[v3(0,0,t+.035)]
  for(const [x,y] of f.outline){
    const grain=sin(x*41+y*7.2)*.42+cos(17*x-y*15.)*.31
    for(const h of [-t,t])points.push(v3(f.sx*x,f.sy*y,h+grain*.059))
  }
  return points
}
const arm=v3()
export function fixture(R){
  function platen(f,gap,lever,n){
    const {p,q}=f.free
    let penetration=0
    function disk(x,z,r,edge,b,alt,sign){
      if(alt>=penetration||r-edge>=penetration)return
      let delta=alt,up=1,out=0
      if(r-edge>alt){delta=r-edge;up=0;out=1}
      if(b>0){
        const d=(alt+tangent1*(r-edge+b))*d1
        if(d>delta){delta=d;up=d1;out=tangent1*d1}
        const v=(alt+2*(r-edge)+b)*d2
        if(v>delta){delta=v;up=d2;out=2*d2}
      }
      if(delta<penetration){
        penetration=delta
        lever.copy(arm)
        const e=out/max(.0001,r)
        n.set(x*e,sign*up,z*e)
      }
    }
    if(p.y>12+f.radius*2.6&&p.y<gap-f.radius*2.6)return 0
    for(const point of footprint(f)){
      arm.copy(point).applyQuaternion(q)
      const y=p.y+arm.y
      if(y>12&&y<gap)continue
      const x=p.x+arm.x,z=p.z+arm.z,r=sqrt(x*x+z*z)
      if(y>gap)disk(x,z,r,R,.95,gap-y,-1)
      if(y>=12)continue
      disk(x,z,r,48,.62,y-12,1)
      disk(x,z,r,60,1.5,y-7,1)
      disk(x,z,r,192.8,0,y,1)
      disk(x,z,r,790,0,y+62,1)
      if(r>50.48&&r<57.52&&y<9.96){
        const [sx,sz]=studs[floor(Math.atan2(x,z)*(4/Math.PI)+8.5)%8]
        const a=2.97,u=x-sx*54,v=z-sz*54,h=sqrt(u*u+v*v)
        disk(u,v,h,a*1.18,0,y-7-a*.17,1)
        disk(u,v,h,a*1.1,0,y-7-a*.305,1)
        disk(u,v,h,a,0,y-7-a*.88,1)
        disk(u,v,h,a*.86,0,y-7-a*.955,1)
        disk(u,v,h,a*.47,0,y-7-a*.995,1)
      }
    }
    return penetration
  }
  // Choose a supported resting place. A flake that is already off a
  // ledge should slide out and down, never teleport back up to its top.
  function land(f){
    const {p,q}=f.free
    const h=v3(),n=v3()
    for(let j=0;j<13;j++){
      const depth=platen(f,1e6,h,n)
      if(depth>=0)break
      p.addScaledVector(n,.002-depth)
    }
    let clearance=Infinity
    for(const point of footprint(f)){
      arm.copy(point).applyQuaternion(q)
      clearance=min(clearance,p.y+arm.y-seat(p.x+arm.x,p.z+arm.z))
    }
    p.y+=.003-clearance
    f.free.floor=p.y-f.thick*.5
  }
  // A slerp between two supported attitudes can turn a corner into the
  // floor. Project that rigid pose only; the saved impulses stay immutable.
  const lever=v3(),normal=v3()
  function support(f,p,q,gap){
    f.free={p,q}
    for(let k=0;k<11;k++){
      const d=platen(f,gap,lever,normal)
      if(d>=0)break
      p.addScaledVector(normal,.0003-d)
    }
  }
  return {platen,surface:p=>seat(p.x,p.z),land,support}
}
