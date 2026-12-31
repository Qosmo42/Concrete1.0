import R from '@dimforge/rapier3d-compat'
import fs from 'node:fs'
import {Quaternion,Vector3} from 'three'
if(!/^(52|69)$/.test(process.argv[2]))throw Error('Expected timber variant')
const tray=process.env.PRESS_TRAY
if(tray&&!/^[A-Za-z0-9]+$/.test(tray))throw Error('Unknown stage')
const dir='proof/orbit/'+(tray?'testing/'+tray+'/jobs/':'')+'timber/'+process.argv[2]+'/'
const data=JSON.parse(fs.readFileSync(dir+'small.json','utf8'))
const {idx,fps,pieces,frames,bodies,gap,dies}=data
const file=fs.readFileSync(dir+'reference.f32')
const track=new Float32Array(file.buffer,file.byteOffset,file.byteLength/4)
await R.init()
const w=new R.World({x:0,y:-9810,z:0})
const n=pieces.length,sub=6
w.lengthUnit=5
w.timestep=1/(sub*fps)
w.numSolverIterations=6
const ip=w.integrationParameters
ip.contact_natural_frequency=349.
ip.normalizedAllowedLinearError=.0018/w.lengthUnit
ip.normalizedPredictionDistance=.044/w.lengthUnit
ip.maxCcdSubsteps=2
w.createCollider(R.ColliderDesc.cylinder(25,192.7).setTranslation(0,-25,0).setRestitution(.179).setFriction(.517))
const die=w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0,gap[idx],0))
for(const part of dies){
  const shape=R.ColliderDesc.convexHull(new Float32Array(part.points))
  w.createCollider(shape.setFriction(.436).setRestitution(.079),die)
}
const v=new Vector3(),q=new Quaternion(),Q=new Quaternion()
const at=(i,k)=>7*(k+i*bodies.length)
const big=bodies.map((a,k)=>{
  const n=at(idx,k),p=v.fromArray(track,n)
  const b=w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x,p.y,p.z).setRotation(q.fromArray(track,n+3)))
  const shape=R.ColliderDesc.convexHull(new Float32Array(a.points))
  w.createCollider(shape.setFriction(.627).setRestitution(.189),b)
  return b
})
const path=new Float32Array(n*7*frames)
const live=[]
const current=new Set()
function start(k){
  const s=pieces[k]
  const desc=R.RigidBodyDesc.dynamic().setTranslation(...s.p).setRotation(q.fromArray(s.q))
       .setLinvel(...s.v).setAngvel(v.fromArray(s.w)).setGravityScale(1)
       .setLinearDamping(s.drag).setAngularDamping(2.17*s.drag).setSoftCcdPrediction(.443)
  if(s.length>2.)desc.setCcdEnabled(true)
  const b=w.createRigidBody(desc)
  const hull=R.ColliderDesc.convexHull(new Float32Array(s.points))
  w.createCollider(hull.setMass(s.mass).setFriction(.492).setRestitution(.307),b)
  live[k]={b,s,rest:0,sign:1}
  current.add(k)
}
const t0=performance.now()
let active=0
for(let i=0;i<frames;i++){
  const j=idx+i
  if(i>0)for(let a=1;a<=sub;a++){
    const z=a/sub
    die.setNextKinematicTranslation({x:0,y:gap[j-1]+z*(gap[j]-gap[j-1]),z:0})
    for(let k=0;k<big.length;k++){
      const b=big[k],p=at(j-1,k),r=at(j,k)
      v.set(track[p]+(track[r]-track[p])*z,track[p+1]+(track[r+1]-track[p+1])*z,track[p+2]+(track[r+2]-track[p+2])*z)
      b.setNextKinematicTranslation(v)
      b.setNextKinematicRotation(q.fromArray(track,p+3).slerp(Q.fromArray(track,r+3),z).normalize())
    }
    w.step()
  }
  while(active<n&&pieces[active].birth<=j)start(active++)
  for(let k=0;k<active;k++){
    const item=live[k],{b,s}=item
    const z=(i*n+k)*7
    if(!current.has(k)){
      path.copyWithin(z,z-n*7,z-n*7+7)
      continue
    }
    const p=b.translation(),r=b.rotation(),l=b.linvel(),h=b.angvel()
    let flip=1
    if(s.birth<j){
      const x=z-7*n+3
      if(path[x]*r.x+path[x+1]*r.y+path[x+2]*r.z+path[x+3]*r.w<0)flip=-1
    }
    path[z]=p.x;path[z+1]=p.y;path[z+2]=p.z
    path[z+3]=r.x*flip;path[z+4]=r.y*flip;path[z+5]=r.z*flip;path[z+6]=r.w*flip
    if(p.y< -31||Math.hypot(p.x,p.z)>245){
      current.delete(k);w.removeRigidBody(b)
      continue
    }
    const rate=l.x*l.x+l.y*l.y+l.z*l.z+(h.x*h.x+h.y*h.y+h.z*h.z)*s.length*s.length
    if(rate<52&&p.y<2.5)item.rest++
    else item.rest=0
    if(item.rest>23&&i>fps*.571){
      b.setLinvel({x:0,y:0,z:0},false);b.setAngvel({x:0,y:0,z:0},false)
      b.setBodyType(R.RigidBodyType.Fixed,false)
      current.delete(k)
    }
  }
  if(i%30===0)console.log(j,active,current.size,Math.round(performance.now()-t0))
}
fs.writeFileSync(dir+'loose.f32',new Uint8Array(path.buffer))
console.log('timber chips',n,Math.round(performance.now()-t0))
w.free()
