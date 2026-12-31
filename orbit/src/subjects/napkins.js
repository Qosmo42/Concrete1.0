import {T,group,mesh,box,lathe,torus,lerp,combine,clamp,smooth,TAU} from '../../../src/core.js'
import {socketTool,bevel,pin} from '../../../src/rig/machine.js'
import {macro} from './common.js'
import {layers} from './napkin-grid.js'
import {cotton} from './damask.js'
import {groundSteel} from './shoe.js'
function press(stage,meta){
  const {head,m}=stage.rig,root=group(head,meta.cx)
  const {die:r,fillet:c,bar}=meta
  const face=groundSteel(stage)
  if(bar){
    box(root,2*r,91,155,face,0,45.5,0,c,12)
    box(root,2*r+6.9,17,157,m.black,0,84,0,1.978,4)
    box(root,2*r+7.8,1.01,157.71,m.zinc,0,88.47,0,.367,3)
    for(let j=-1;j<=1;j+=2){
      const rack=group(root,0,0,j*78.5)
      if(j<0)rack.rotation.y=Math.PI
      pin(rack,m,3.316,0,82.5,0,'z')
      const stopper=group(root,j*(r+3.45),0,0)
      if(j<0)stopper.rotation.y=Math.PI
      for(let i=-1;i<=1;i++)pin(stopper,m,3.61,0,82,i*52,'x')
    }
    socketTool(head,m,92.371,32,27,87)
  }else{
    const profile=[[0,0]]
    for(let k=0;k<=32;k++){
      const angle=TAU*k/128
      profile.push([r-c+c*Math.sin(angle),c-c*Math.cos(angle)])
    }
    profile.push([r,64.61],[r-.16,64.99],[0,64.99])
    lathe(root,profile,face,0,0,0,156)
    torus(root,r,.333,m.black,59.62)
    torus(root,r,.137,m.silver,58.61)
    bevel(root,r+4.8,12,m.black,0,69.3,0,.73)
    for(let i=0;i<12;i++){
      const socket=group(root,0,69.1,0)
      socket.rotation.y=TAU*(i+.21)/12
      pin(socket,m,2.493,0,0,r+4.653,'z')
    }
    socketTool(head,m,75.1,27,32,89)
  }
  combine(root)
}

export function makeNapkins(stage,data){
  const {meta}=data
  press(stage,meta)
  const fold=layers(data)
  const body=mesh(stage.rig.piece,fold.geometry,cotton(stage,meta))
  body.frustumCulled=false
  const width=meta.bar?271:310
  const bottom=meta.events.find(e=>e.kind==='bottom').t
  const release=meta.events.find(e=>e.kind==='release').t
  const settings={width,end:258,y:meta.height*.493,low:meta.bar?34:36,pitch:meta.bar?.161:.273,
    final:meta.bar?.175:.21,yaw:meta.bar?-.254:.42,turn:meta.bar?.051:.346,
    distance:708,near:55,range:[.531,bottom]}
  const down=macro(settings)
  const up=macro({...settings,width:settings.end,end:meta.bar?319:353,y:settings.low,low:meta.height*.361,pitch:settings.final,final:meta.bar?.537:.673,
    yaw:settings.turn,turn:meta.bar?.357:.689,near:55,range:[release,release+1.292]})
  function shot(s){
    const point=s.t<release?down(s):up(s)
    const z=smooth(release,release+.981,s.t)
    point.focal[0]=lerp(point.focal[0],meta.cx,z)
    point.focal[1]=lerp(point.focal[1],meta.height*.54,z)
    point.focal[2]=lerp(point.focal[2],11,z)
    return point
  }
  return {height:meta.height,headX:meta.cx,headRadius:meta.bar?43:meta.die,radius:90,shot,minWidth:.773,
    draw(s){fold.update(s)}}
}
