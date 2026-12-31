import {T,group,box,mesh,cyl,lathe,combine,torus,pathTube,TAU,PI,v3} from '../../../src/core.js'
import {pin,bevel,crown} from '../../../src/rig/machine.js'
import {groundSteel} from './shoe.js'

// Axis coordinates are the native tube coordinates. The carriage follows
// the lead screw, while the angle of the free roller is an independent state.
export function carriage(stage,root,{span,R},angle){
  const {head,m}=stage.rig
  const mm=groundSteel(stage)
  const ledge=group(root)
  ledge.userData.fixture=true
  for(const side of [-1,1]){
    const guide=group(ledge,side*121.42,0,0)
    box(guide,17,5.46,118,m.barrel,0,2.73,0,.53)
    box(guide,2.13,4.69,116,mm,-7.41*side,2.89,0,.23)
    for(let j=-2;j<=2;j++){
      const z=25*j,x=.41*side
      cyl(guide,3.76,.1,m.seam,x,5.48,z)
      bevel(guide,3.27,.34,m.zinc,x,5.57,z,.13,32)
      cyl(guide,1.89,.18,m.blackBolt,x,5.79,z,6)
    }
  }
  combine(ledge)
  const traverse=group(head);traverse.rotation.y=angle
  const fixed=group(traverse)
  box(fixed,280,15,118,m.black,0,103,0,2.03)
  for(const side of [-1,1]){
    box(fixed,266,9,18,m.blackBolt,0,91,54*side,1.47)
    box(fixed,258,5,12,mm,0,86,54*side,.319)
    box(fixed,18,25,139,m.blue,139*side,94,0,1.3)
    cyl(fixed,7.32,24,m.bronze,137*side,91,67,48).rotation.z=PI*.5
    for(let k=-3;k<=3;k++)pin(fixed,m,2.35,k*40,103,59*side,'z').rotation.x=side*PI*.5
  }
  crown(traverse,m,109,99)
  const motor=group(fixed,151,91,67)
  box(motor,5.7,32,32,m.zinc,0,0,0,1.64)
  box(motor,38,30,30,m.black,21,0,0,3.1)
  for(const q of [-1,1]){
    for(const p of [-1,1])pin(motor,m,1.74,3,13.5*q,13.5*p,'x')
    for(let k=-5;k<=5;k++){
      box(motor,34,2.62,1.32,m.blackBolt,22,q*15.4,2.36*k,.35)
      box(motor,34,1.32,2.62,m.blackBolt,22,k*2.36,q*15.4,.35)
    }
  }
  box(motor,6.4,32,32,m.zinc,44,0,0,2.2)
  bevel(motor,13,9,m.blackBolt,51,0,0,1.2,48).rotation.z=PI*.5
  cyl(motor,6.15,10,m.zinc,26,17,-4,6)
  pathTube(motor,[[26,17,-4],[23,42,-7],[8,58,-7],[-53,71,-19],[-112,76,-42]],3.81,m.rubber)
  for(let j=0;j<4;j++)cyl(motor,4.6,1.4,m.blackBolt,26,23+j*2.27,-4)
  combine(fixed)
  const feed=group(traverse,0,91,67),length=261,pitch=6.1
  cyl(feed,3.8,length,m.blackBolt,0,0,0,52).rotation.z=PI*.5
  const curve=new class extends T.Curve{
    getPoint(u,p=v3()){
      const theta=TAU*length*u/pitch
      return p.set(length*(u-.5),4.04*Math.cos(theta),4.04*Math.sin(theta))
    }
  }
  mesh(feed,new T.TubeGeometry(curve,2412,.836,8,false),mm)
  combine(feed)
  const truck=group(traverse)
  box(truck,63,8.5,157,m.black,0,78.5,0,1.4)
  for(const side of [-1,1]){
    box(truck,58,18,17,m.blackBolt,0,86,55*side,1.22)
    box(truck,57,8,21,mm,0,80.5,69*side,.76)
    for(const q of [-1,1])pin(truck,m,2.4,q*21,80.5,side*79.51,'z').rotation.x=side*PI*.5
    const support=group(truck,0,R,side*68)
    cyl(support,19.15,15,m.barrel,0,0,0,104).rotation.x=PI*.5
    box(support,38.3,36.7,14.97,m.barrel,0,18.22,0,1.62)
    box(support,49,8.6,19,m.black,0,34,0,1.14)
    const b=group(support,0,0,7.38*side);b.rotation.x=side*PI*.5
    bevel(b,15.82,1.73,mm,0,.49,0,.28,88)
    bevel(b,13.21,1.12,m.bronze,0,1.47,0,.23,88)
    torus(b,11.94,.21,m.seam,2.01)
    bevel(b,10.56,1.91,m.blackBolt,0,2.32,0,.36,88)
    pin(b,m,6.43,0,3.24,0)
    for(let j=0;j<4;j++) {
      const a=(j+.5)*PI*.5
      cyl(b,1.49,.25,m.seam,17.33*Math.cos(a),.16,17.33*Math.sin(a),6)
    }
  }
  box(truck,26,18,16,m.black,0,92,67,1.58)
  cyl(truck,8.46,32,m.bronze,0,91,67,60).rotation.z=PI*.5
  for(const d of [-1,1])pin(truck,m,2.58,8*d,91,75,'z')
  combine(truck)
  const rim=group(truck,0,R),wheel=group(rim);wheel.rotation.x=PI*.5
  lathe(wheel,[[0,-58],[R-1.05,-58],[R-.42,-57.81],[R-.07,-57.42],[R,-57.01],[R,57.01],[R-.07,57.42],[R-.42,57.81],[R-1.05,58],[0,58]],mm,0,0,0,288)
  cyl(wheel,13.9,129,m.zinc)
  for(const side of [-1,1]){
    const disc=group(wheel,0,58*side)
    if(side<0)disc.rotation.x=PI
    torus(disc,33.79,.325,m.black)
    torus(disc,31.45,.134,m.zinc)
    torus(disc,21.35,.264,m.seam)
    torus(disc,22.14,.139,m.silver)
    for(let i=0;i<12;i++){
      const phi=TAU*i/12
      cyl(disc,1.862,.25,m.blackBolt,26.81*Math.cos(phi),.04,26.81*Math.sin(phi),28)
      torus(disc,1.79,.158,m.zinc,.06,26.81*Math.cos(phi),26.81*Math.sin(phi),24,6)
    }
    const dash=group(disc);dash.rotation.y=TAU/24
    box(dash,11.27,.15,2.59,m.yellow,28.73,.047,0,.064)
    box(dash,4.14,.15,1.09,m.yellow,32.31,.05,2.71,.064)
  }
  combine(rim)
  return (x,spin)=>{
    truck.position.x=x;rim.rotation.z=spin
    // Bring the true tangent of the faceted roller onto the datum.
    const pitchAngle=TAU/288,phase=spin-pitchAngle*Math.round(spin/pitchAngle)
    rim.position.y=R*Math.cos(phase)
    feed.rotation.x=-TAU*(x+span)/pitch
  }
}
