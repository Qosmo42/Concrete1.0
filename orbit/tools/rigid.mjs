// Offline rigid debris dynamics. Rigid-body poses are baked in millimetres
// and seconds. Mass is in grams, making light shards numerically tractable.
// The fracture model supplies birth times, shapes and release velocities.
import fs from 'node:fs'
import {Vector3,Quaternion} from 'three'
import {seal} from './support.mjs'
import {divide} from './cleave.mjs'
import R from '@dimforge/rapier3d-compat'
const [id,seed]=process.argv.slice(2)
if(!/^[a-z0-9]+$/.test(id)||!/^\d+$/.test(seed))throw Error('Need object and seed')
const trayId=process.env.PRESS_TRAY
if(trayId&&!/^[a-zA-Z0-9]+$/.test(trayId))throw Error('Invalid output directory')
const dir=(trayId?'proof/orbit/testing/'+trayId+'/jobs/':'proof/orbit/')+id+'/'+seed+'/'
const exploratory=process.env.CAST_TRIAL==='1'&&id==='bowling'&&trayId?.startsWith('flareTest')
const path=exploratory?'proof/orbit/bowling/'+seed+'/rigid.json':dir+'rigid.json'
const recipe=JSON.parse(fs.readFileSync(path,'utf8'))
if(exploratory){
  const trial=JSON.parse(fs.readFileSync(dir+'trial.json','utf8'))
  Object.assign(recipe.options,{drag:trial.drag,tumble:trial.tumble,bedFriction:trial.floor,listen:false})
  if(trial.keep)recipe.options.resting.untilClear=true
  if(trial.die){
    const r=Math.max(trial.die+3,93)
    recipe.options.die=trial.die
    recipe.options.dies.forEach((d,k)=>{d.r=[trial.die,53,47,62,r,r+1.78,r+3,.73*r,.62*r][k]})
  }
  if(trial.dies)recipe.options.dies=trial.dies
  for(const o of recipe.spec){
    if(o.end===recipe.gap.length)o.end=trial.gap.length
    for(const k of ['v','spin'])if(o[k])o[k]=o[k].map((x,j)=>x*trial.gain+(k==='v'&&o.parent!=null?o.p[j]*(trial.spread||0):0))
  }
  recipe.gap=trial.gap
}
const {fps,gap,spec,options:opt}=recipe
await R.init()
const init=performance.now()
const nam=t=>Math.round((performance.now()-t)/100)/10
const w=new R.World({x:0,y:-(opt.g??9810),z:0})
const sub=opt.substeps??5
const dt=w.timestep=1/fps/sub
w.lengthUnit=opt.scale||25
w.numSolverIterations=opt.iterations||7
const ip=w.integrationParameters
ip.contact_natural_frequency=opt.hz||223
ip.normalizedAllowedLinearError=(opt.allowed??.009)/w.lengthUnit
ip.normalizedPredictionDistance=(opt.prediction??.137)/w.lengthUnit
ip.maxCcdSubsteps=opt.ccdSteps||3
ip.numInternalPgsIterations=opt.pgs||1
const v=a=>new Vector3().fromArray(a||[0,0,0])
const q=a=>new Quaternion().fromArray(a||[0,0,0,1]).normalize()
const rect=(x,y,z)=>R.ColliderDesc.cuboid(x/2,y/2,z/2)
function hull(points){
  const shape=R.ColliderDesc.convexHull(points)
  if(!opt.fullRig)return shape
  // QuickHull can reject a nearly coplanar sliver when the child's local
  // frame is far from its parent's origin. Centre it locally before any
  // rounding. Never drop an invalid leaf from a compound silently.
  function ok(s){
    const raw=s?.shape.intoRaw()
    if(raw)raw.free()
    return !!raw
  }
  if(ok(shape))return shape
  const origin=new Vector3(),p=new Vector3()
  for(let j=0;j<points.length;j+=3)origin.add(p.fromArray(points,j))
  origin.multiplyScalar(3/points.length)
  for(const precision of [0,1e6,1e5,1e4,1e3]){
    const coords=points.slice()
    for(let j=0;j<points.length;j+=3){
      p.fromArray(points,j).sub(origin)
      if(precision)p.multiplyScalar(precision).round().multiplyScalar(1/precision)
      p.toArray(coords,j)
    }
    const h=R.ColliderDesc.convexHull(coords)
    if(ok(h))return h.setTranslation(origin.x,origin.y,origin.z)
  }
  throw new Error('Unresolved convex boundary')
}
function shape(s){
  switch(s.type){
    case 'sphere':return R.ColliderDesc.ball(s.r)
    case 'disc':return R.ColliderDesc.cylinder(s.h/2,s.r)
    case 'box':return rect(...s.half.map(x=>x*2))
    case 'round':return R.ColliderDesc.roundCuboid(...s.half,s.r)
    case 'capsule':return R.ColliderDesc.capsule(s.h/2,s.r)
    case 'cone':return R.ColliderDesc.cone(s.h/2,s.r)
    case 'mesh':return R.ColliderDesc.trimesh(new Float32Array(s.points),new Uint32Array(s.faces))
    default:{
      const p=new Float32Array(s.points)
      if(p.length<12)throw Error('Not a three-dimensional polyhedron')
      const sh=s.round?R.ColliderDesc.roundConvexHull(p,s.round):hull(p)
      if(!sh)throw Error('Hull failure '+JSON.stringify(s).slice(0,280))
      return sh
    }
  }
}
const n=gap.length,B=spec.length
const capacity=opt.secondary?B+(opt.maxChildren||3*B):B
const cuts=[],pending=new Set()
const buffer=new Float32Array(n*capacity*7),members=[],shapes=new Map(),active=new Set(),at=[],off=[]
const valid=(x,y,z)=>Number.isFinite(x+y+z)
const fixed=new Map()
function solid(s,p,r,fr=.51,e=.11,kind=-1){
  const b=w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...p).setRotation(q(r)))
  if(opt.fullRig)s.setCollisionGroups(0x00010004)
  const c=w.createCollider(s.setFriction(fr).setRestitution(e),b)
  fixed.set(c.handle,kind)
  return b
}
const tray=solid(R.ColliderDesc.cylinder(19,opt.bed||193),[0,(opt.floor||0)-19,0],null,opt.bedFriction??.493,opt.bedBounce??.11)
if(opt.secondary||opt.fullRig){
  // Match the turned skirt below the contact disk. The large rounded
  // anvil is wider than the top disk, with a 2.3 mm round-over.
  solid(R.ColliderDesc.roundCylinder(15.7,192.7,2.3),[0,-18.3,0],null,opt.bedFriction??.493,opt.bedBounce??.11)
}
solid(R.ColliderDesc.cylinder(8,201),[0,-46,0],null,.51,.104,-4)
solid(R.ColliderDesc.cylinder(6,209),[0,-55,0],null,.51,.104,-4)
if(opt.fullRig){
  solid(rect(912,4.5,460),[0,-63.5,-12],null,.53,.085,-4)
  solid(rect(927,18,471),[0,-74,-12],null,.57,.079,-4)
  solid(rect(950,78,505),[0,-118,-19],null,.61,.087,-4)
}else solid(rect(932,31,467),[0,-76.75,-12],null,.53,.085,-4)
for(const x of [-269,269]){
  solid(R.ColliderDesc.cylinder(251,38),[x,248,-42],null,.49,.15,-3)
  solid(R.ColliderDesc.cylinder(28,56),[x,-33,-42],null,.49,.15,-3)
  if(opt.fullRig){
    const s=Math.sign(x)
    solid(R.ColliderDesc.cylinder(8.5,60),[x,-52.5,-42],null,.49,.15,-3)
    solid(rect(95,675,147),[x+64*s,273,-190],null,.57,.143,-3)
    solid(rect(116,676,13),[x+64*s,273,-118],null,.57,.117,-3)
    for(const z of [-169,169])solid(R.ColliderDesc.cylinder(5.68,12.7),[297*s,-55.32,z],null,.55,.115,-4)
    solid(rect(50,10,303),[381*s,-59,0],null,.5,.115,-4)
    solid(rect(27,10,250),[381*s,-55,0],null,.55,.115,-4)
  }
}
for(const item of opt.fixed||[])solid(shape(item),item.p,item.q,item.mu??.44,item.e??.16,item.label??-3)
const head=w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(opt.x||0,gap[0],opt.z||0))
for(const die of opt.dies||[{type:'disc',h:31,r:opt.die||116,offset:[0,15.5,0]}]){
  const d=shape(die).setFriction(die.mu??.462).setRestitution(die.e??.09).setTranslation(...(die.offset||[0,0,0])).setRotation(q(die.rot))
  if(opt.fullRig)d.setCollisionGroups(0x00010004)
  const c=w.createCollider(d,head)
  fixed.set(c.handle,-2)
}
// The folded ABS boundary moves laterally under the tool. A row of
// overlapping spherical contact patches follows the local 3D flow, so
// a freed sleeve neither passes through nor stretches with the stock.
const moving=[]
let pathOfContact
if(opt.carrier){
  const data=fs.readFileSync(dir+'carrier.f32')
  pathOfContact=new Float32Array(data.buffer,data.byteOffset,data.byteLength/4)
  if(pathOfContact.length!==3*n*opt.carrier.count)throw Error('Invalid moving boundary')
  for(let j=0;j<opt.carrier.count;j++){
    const c=R.RigidBodyDesc.kinematicPositionBased()
    c.setTranslation(pathOfContact[j*3],pathOfContact[j*3+1],pathOfContact[j*3+2])
    const guide=w.createRigidBody(c)
    const ball=R.ColliderDesc.ball(opt.carrier.radius).setFriction(.296).setRestitution(.122)
    if(opt.fullRig)ball.setCollisionGroups(0x00010004)
    const node=w.createCollider(ball,guide)
    fixed.set(node.handle,-5)
    moving.push(guide)
  }
}
function moveBoundary(i,f,snap){
  const n=moving.length*3,row=(i-1)*n
  for(let j=0;j<moving.length;j++){
    const k=row+j*3
    const u=1.-f,t=pathOfContact
    const v={x:t[k]*u+t[k+n]*f,y:t[k+1]*u+t[k+n+1]*f,z:t[k+2]*u+t[k+n+2]*f}
    if(snap)moving[j].setTranslation(v,false)
    else moving[j].setNextKinematicTranslation(v)
  }
}
const tracking=new Set()
const ruptures=[]
const queue=new R.EventQueue(true)
const reaction=new Float64Array(n),impacts=[]
let count=0,settled=0,maxSpeed=0,maxSpin=0,maxForce=0,invalid=0
// Contact impulse is integrated over all substeps. Keep the strongest free
// impact in a short interval, avoiding repeated noise under a static load.
const hits=new Map(),contacts=new Map()
// Optional, read-only collision pass for sound synthesis. The energy of
// a normal collision is set by approach velocity at the contact and by
// both translation and rotation, not just the impulse on the lighter body.
const survey=process.env.MEASURE==='1'
const listen=survey||opt.listen
const approaches=new Map()
let headVy=0
function microphones(dy){
  headVy=dy
  for(const o of active){
    const b=o.body
    if(!b||o.fixed){o.pre=null;continue}
    if(!o.pre){
      const J=b.principalInertia()
      o.pre={frame:new Quaternion().copy(b.principalInertiaLocalFrame()).normalize(),
        principals:[J.x,J.y,J.z].map(x=>x>1e-12?1/x:0),p:new Vector3(),
        u:new Vector3(),w:new Vector3(),rot:new Quaternion()}
    }
    const s=o.pre
    s.p.copy(b.worldCom());s.u.copy(b.linvel());s.w.copy(b.angvel())
    s.rot.copy(b.rotation()).multiply(s.frame).normalize().invert()
  }
}
function velocity(k,data,impulse){
  if(!data.p)return
  const n=v(data.n),p=v(data.p),rel=new Vector3()
  let denom=0
  for(const id of [data.i,data.j]){
    if(id<0){if(id===-2)rel.y-=headVy;continue}
    const o=members[id],s=o.pre
    if(!s)continue
    const arm=p.clone().sub(s.p)
    const h=new Vector3().crossVectors(arm,n).applyQuaternion(s.rot)
    const [ax,ay,az]=s.principals
    denom+=1/o.mass+h.x*h.x*ax+h.y*h.y*ay+h.z*h.z*az
    const vel=arm.crossVectors(s.w,arm).add(s.u)
    rel.addScaledVector(vel,id===data.i?1:-1)
  }
  if(!(denom>0))return
  const speed=-rel.dot(n)
  if(speed<(opt.minSoundSpeed??41))return
  const mass=1/denom
  const e=.5*mass*speed*speed*1e-9*Math.min(1,impulse*denom/speed)
  if(opt.shiftEnergy){
    // At a thin brittle contact the normal approach is more informative
    // than the magnitude of a sustained support reaction. Use equivalent
    // impact speed of the whole assembly, including off-centre loading.
    for(const id of [data.i,data.j]){
      if(id<0)continue
      const o=members[id]
      if(!o.s.children)continue
      const r=p.distanceTo(o.pre.p)
      const shock=Math.sqrt(2.e9*e/o.mass)*(.91+.397*Math.min(1,r/o.s.extent))
      o.shock=Math.max(o.shock||0,shock)
    }
  }
  if(e<(opt.minSoundEnergy??1.1e-8))return
  const i=data.i,j=data.j
  const key=Math.floor(k/fps*280)+'/'+Math.min(i,j)+'/'+Math.max(i,j)
  if((approaches.get(key)?.row[3]||0)>=e)return
  data.slide=rel.addScaledVector(n,speed).length();data.grams=mass
  approaches.set(key,{info:data,row:[k/fps,i,j,e,...data.p,speed]})
}
function footprint(a,b,i,j,when){
  let gap=Infinity,point,normal
  w.contactPair(w.getCollider(a),w.getCollider(b),(m,flip)=>{
    for(let k=0;k<m.numSolverContacts();k++){
      const d=m.solverContactDist(k)
      if(d>gap)continue
      point=new Vector3().copy(m.solverContactPoint(k))
      normal=new Vector3().copy(m.normal()).multiplyScalar(flip?1:-1)
      gap=d
    }
  })
  if(!point)return {when,i,j}
  function local(id,n){
    if(id<0)return null
    const body=members[id].body
    const rot=new Quaternion().copy(body.rotation()).normalize().invert()
    const arm=point.clone().sub(body.translation())
    const u=new Vector3().copy(body.linvel()).add(new Vector3().crossVectors(body.angvel(),arm))
    return {arm:arm.applyQuaternion(rot).toArray(),n:n.clone().applyQuaternion(rot).toArray(),q:rot.toArray(),u:u.toArray()}
  }
  return {when,i,j,gap,p:point.toArray(),n:normal.toArray(),a:local(i,normal),b:local(j,normal.clone().negate())}
}
const seatedAt=gap.indexOf(Math.min(...gap))
let atRest=0
// Once the ram is well clear of the pile, damp the unresolved grit and
// solve islands of resting contacts as static. Require both a low surface
// speed and a small displacement over the full dwell. Free flight under
// gravity cannot pass the multi-frame rest test.
function equilibrate(k){
  const age=(k-opt.settle)/fps
  if(!(age>=0))return
  const ramp=Math.min(1,age/.316)
  const cast=opt.resting
  ip.contact_natural_frequency=opt.hz*(1.-ramp)+(cast?.natural??247)*ramp
  for(const o of active){
    if(o.fixed||!o.body)continue
    const b=o.body,d=b.translation()
    if(d.y>(cast?gap[k]-4:38)||d.y< (cast?-85:-63))continue
    const v=b.linvel(),w=b.angvel(),span=cast?o.s.extent*.735:Math.min(o.s.extent,8.5)
    const s2=v.x*v.x+v.y*v.y+v.z*v.z+(w.x*w.x+w.y*w.y+w.z*w.z)*span*span
    const speed=Math.sqrt(s2)
    const grit=ramp/(1+s2/(144*144))
    b.setLinearDamping((o.s.drag??opt.drag)+grit*(cast?.drag??12.5))
    b.setAngularDamping((o.s.tumble??opt.tumble)+grit*(cast?.tumble??31.))
    if(speed>26+43*ramp){o.rest=null;continue}
    if(cast){
      if(cast.untilClear&&k<seatedAt&&Math.hypot(d.x-(opt.x??0),d.z-(opt.z??0))<o.s.extent+Math.max(opt.die+5,97))continue
      // Reject a slowly rolling piece as well as a translating piece. Never
      // pin a shard to another if it still has a substantial angular path.
      if(!o.rest){o.rest={p:d,k,rot:new Quaternion().copy(b.rotation())};continue}
      const p=o.rest.p
      const angle=o.rest.rot.angleTo(b.rotation())
      const range=(d.x-p.x)**2+(d.y-p.y)**2+(d.z-p.z)**2+(span*angle)**2
      if(range>cast.limit*cast.limit){o.rest=null;continue}
      if(k-o.rest.k<fps*.091)continue
      if(d.y+o.s.extent*1.015>gap[k]-1.51&&gap[k]>Math.min(...gap)+1.1){o.rest=null;continue}
    }else{
    if(!o.rest){o.rest={p:d,k};continue}
    const p=o.rest.p,walk=(d.x-p.x)**2+(d.z-p.z)**2
    if(walk>.021+.095*ramp||Math.abs(p.y-d.y)>.071+.039*ramp){o.rest={p:d,k};continue}
    if(k-o.rest.k<fps*.064)continue
    }
    b.setLinvel({x:0,y:0,z:0},false);b.setAngvel({x:0,y:0,z:0},false)
    b.setBodyType(R.RigidBodyType.Fixed,false)
    o.fixed=true;atRest++
  }
}
function impact(k,f){
  const a=f.collider1(),b=f.collider2(),i=shapes.get(a)??fixed.get(a),j=shapes.get(b)??fixed.get(b)
  if(i==null||j==null)return
  const mag=f.totalForceMagnitude()
  if(!Number.isFinite(mag)||mag<1e-3)return
  if(opt.bonded){
    for(const idx of [i,j])if(idx>=0){
      const x=members[idx]
      if(x.body&&x.s.children){
        const dv=mag*dt/x.mass
        if(!opt.shiftEnergy)x.shock=Math.max(dv,x.shock||0)
        if(i===-2||j===-2)x.head=(x.head||0)+dv
      }
    }
  }
  if(i===-2||j===-2){
    reaction[Math.ceil(k)]+=Math.abs(f.totalForce().y)*1e-6/sub
    maxForce=Math.max(mag*1e-6,maxForce)
  }
  const id=i>=0?i:j,other=i>=0?j:i
  if(id<0)return
  if(listen)velocity(k,i===id?footprint(a,b,i,j,k/fps):footprint(b,a,j,i,k/fps),mag*dt)
  const d=members[id]
  if(!d?.body||d.fixed)return
  const m=d.mass
  const impulse=mag*dt
  if(impulse<(opt.minDv||58)*m)return
  const vi=Math.min(impulse/m,Math.max(1,d.nearSpeed||1)*2.15)
  if(vi<(opt.minDv||58))return
  const energy=.5*m*vi*vi*1e-9
  const key=id+Math.floor(k*100/fps)*capacity
  if(energy<(hits.get(key)?.[3]||1e-10))return
  const p=d.body.translation()
  const row=[k/fps,id,other,energy,p.x,p.y,p.z,vi]
  hits.set(key,row)
  if((opt.fullRig||opt.footprint)&&!opt.omitOld)contacts.set(key,{row,info:i===id?footprint(a,b,i,j,k/fps):footprint(b,a,j,i,k/fps)})
}
for(let i=0;i<B;i++){
  const s=spec[i],start=s.first??0,end=s.end??n
  const o=members[i]={i,s,start,end,fixed:!!s.fixed}
  if(s.passive)continue
  if(!at[start])at[start]=[]
  at[start].push(o)
  if(!off[end])off[end]=[]
  off[end].push(o)
}
function spawn(o){
  const {s,i}=o
  const dyn=!s.fixed
  let p=v(s.p),rot=q(s.q),vel=v(s.v),spin=v(s.spin)
  if(s.parent!=null){
    const prev=members[s.parent]
    if(!prev?.body){o.missing=true;return}
    const r=new Quaternion().copy(prev.body.rotation())
    const x=new Vector3().copy(prev.body.translation())
    const offset=p.applyQuaternion(r)
    p=x.add(offset)
    rot.premultiply(r)
    const angular=new Vector3().copy(prev.body.angvel())
    vel.applyQuaternion(r).add(prev.body.linvel()).add(new Vector3().crossVectors(angular,offset))
    spin.applyQuaternion(r).add(angular)
  }
  let desc=dyn?R.RigidBodyDesc.dynamic():s.trace?R.RigidBodyDesc.kinematicPositionBased():R.RigidBodyDesc.fixed()
  desc.setTranslation(...p.toArray()).setRotation(rot)
  // A compound of hulls around a drilled or layered object can have
  // appreciably different inertia from the actual casting. Use the
  // integrated solid when supplied and let its contact hulls be massless.
  if(s.inertia)desc.setAdditionalMassProperties(s.mass,v(),v(s.inertia),q(s.frame))
  if(dyn){
    desc.setCanSleep(false).setLinvel(...vel.toArray()).setAngvel(spin)
      .setLinearDamping(s.drag??opt.drag??.39).setAngularDamping(s.tumble??opt.tumble??1.39)
      .setCcdEnabled(s.ccd??opt.ccd??true).setSoftCcdPrediction(s.soft??opt.soft??.82)
    if(s.sleep)desc.setSleeping(true)
  }
  const body=o.body=w.createRigidBody(desc)
  if(opt.secondary&&s.points&&!o.full){
    o.full=Float64Array.from(s.points,x=>x/(s.shrink||1))
  }
  o.colliders=[]
  for(const part of s.parts||[s]){
    const d=shape(part).setDensity(s.inertia?0:(s.density||opt.density||2600)*1e-6).setRestitution(s.e??opt.e??.274).setFriction(s.mu??opt.mu??.48)
    if(part.offset)d.setTranslation(...part.offset)
    if(part.rot)d.setRotation(q(part.rot))
    if(s.groups)d.setCollisionGroups(s.groups)
    if(opt.fullRig){
      // Adjacent rough fracture faces are complementary on release. The
      // piece/piece proxies have a fitted separation, but an uncut support
      // envelope is required for contacts with all turned machine parts.
      d.setCollisionGroups(0x00020002)
      const surface=hull(new Float32Array(part.envelope))
      if(!surface)throw Error('Press support hull failure '+i)
      surface.setDensity(0).setFriction(s.mu??.5).setRestitution(s.e??.17)
        .setCollisionGroups(0x00040001).setContactSkin(opt.skin??.035)
      surface.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(opt.limit??27)
      const c=w.createCollider(surface,body)
      shapes.set(c.handle,i);o.colliders.push(c.handle)
    }
    if(dyn)d.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(opt.limit??27)
    const c=w.createCollider(d,body)
    shapes.set(c.handle,i)
    o.colliders.push(c.handle)
  }
  if(s.inertia)body.recomputeMassPropertiesFromColliders()
  o.mass=body.mass()
  if(s.inertia&&Math.abs(o.mass-s.mass)>s.mass*.0001)throw Error('Mass mismatch '+i+' '+o.mass+'/'+s.mass)
  if(dyn&&!(o.mass>1.e-11))throw Error('zero mass at '+i)
  o.nearSpeed=vel.length();o.quat=rot;o.frozen=0
  active.add(o);if(s.trace)tracking.add(o)
}
function remove(o){
  if(!o.body)return
  for(const handle of o.colliders)shapes.delete(handle)
  w.removeRigidBody(o.body);o.body=null;active.delete(o);tracking.delete(o)
}
import {cylinderSupport} from './platen.mjs'
// Resolve the analytical unilateral support on the exact rendered hull.
// A narrow convex contact can otherwise settle on just one feature of the
// collision proxy. A vertex on the round-over is excluded from the plane.
let projected=0,largestCorrection=0,tooTall=0
const sealConfig={x:opt.x||0,z:opt.z||0,die:opt.die||116,bed:opt.bed||193,floor:opt.floor||0,tall:opt.tallDie}
const correction={max:0,count:0,residual:0}
function supports(h,prev,tick){
  if(opt.seal){
    for(const o of active)seal(o,h,prev,dt,sealConfig,correction)
    return
  }
  const floor=opt.floor||0,bed=(opt.bed||193),die=(opt.die||116)
  for(const o of active){
    const {s,body:b}=o
    if(o.fixed||!s.points||s.skipPlane||b.isSleeping())continue
    const p=b.translation(),extent=s.extent||16
    if(opt.secondary&&p.y<extent){
      const radial=Math.hypot(p.x,p.z)
      if(radial+extent>191.7&&radial-extent<195.5&&p.y+extent>-38.51){
        // The radius of the visible part is a little larger than the
        // impulse hull. When rolling off, project radially on the bevel.
        const {x,y,z,w}=b.rotation(),v=o.full
        let push=0
        for(let k=0;k<v.length;k+=3){
          const X=v[k],Y=v[k+1],Z=v[k+2]
          const Yw=p.y+2*(x*y+w*z)*X+(1-2*(x*x+z*z))*Y+2*(y*z-w*x)*Z
          if(Yw>-.018||Yw< -38.52)continue
          const Xw=p.x+(1-2*(y*y+z*z))*X+2*(x*y-w*z)*Y+2*(x*z+w*y)*Z
          const Zw=p.z+2*(x*z-w*y)*X+2*(y*z+w*x)*Y+(1-2*(x*x+y*y))*Z
          const r=Yw>-.3?193.05:Yw>-2.6?Math.max(193.05,192.7+Math.sqrt(5.29-(Yw+2.6)**2)):Yw> -35.3?195.19:194.04
          push=Math.max(push,r-Math.sqrt(Xw*Xw+Zw*Zw))
        }
        if(push>0&&radial>193-extent){
          const delta=Math.min(.38,push+.008)/radial
          p.x+=p.x*delta;p.z+=p.z*delta
          b.setTranslation(p,false)
        }
      }
    }
    if(p.y<floor-extent||p.y>floor+extent+.16&&p.y<h-extent-.16)continue
    const bx=p.x,bz=p.z,hx=bx-(opt.x||0),hz=bz-(opt.z||0)
    let hitsBase=bx*bx+bz*bz<(bed+extent)**2
    let hitsTool=hx*hx+hz*hz<(die+extent)**2&&p.y>h-extent-.26&&!opt.dies
    if(!hitsBase&&!hitsTool)continue
    const onDisk=bx*bx+bz*bz<(bed-extent)**2
    if(!onDisk&&p.y<floor-1.2)hitsBase=false
    const onDie=hx*hx+hz*hz<(die-extent)**2
    const {x,y,z,w}=b.rotation(),v=s.points,scale=1/(s.shrink||1)
    const a=2*(x*y+w*z)*scale,c=2*(y*z-w*x)*scale,d=(1-2*(x*x+z*z))*scale
    let lo=-1e5,hi=1e5
    for(let j=0;j<v.length;j+=3){
      const X=v[j],Y=v[j+1],Z=v[j+2]
      const dy=X*a+Y*d+Z*c
      let dx=0,dz=0
      if((!onDisk&&hitsBase)||(!onDie&&hitsTool)){
        dx=((1-2*(y*y+z*z))*X+2*(x*y-w*z)*Y+2*(x*z+w*y)*Z)*scale
        dz=(2*(x*z-w*y)*X+2*(y*z+w*x)*Y+(1-2*(y*y+x*x))*Z)*scale
      }
      if(hitsBase&&(onDisk||(bx+dx)**2+(bz+dz)**2<bed*bed))lo=Math.max(lo,floor-dy)
      if(hitsTool&&(onDie||(hx+dx)**2+(hz+dz)**2<die*die))hi=Math.min(hi,h-dy)
    }
    let onRim=false
    if(opt.rimSupport&&hitsTool&&!onDie&&s.surface){
      const minimum=h-Math.max(lo,p.y)-.003
      const top=cylinderSupport(s.surface,hx,hz,b.rotation(),die,minimum)
      if(top>minimum&&h-top<hi-.002){
        hi=h-top;onRim=true
      }
    }
    if(lo>hi+.005){
      tooTall++
      // A sliver at the rim has a free radial direction even when a
      // vertical projection would crush it between opposing surfaces.
      if(opt.secondary&&!onRim&&(!onDie||!onDisk)){
        o.wedged=false
        seal(o,h,prev,dt,sealConfig,correction)
        if(!o.wedged)continue
      }
      if(opt.secondary&&o.s.surface){
        if(!pending.has(o))o.exceeded=tick
        pending.add(o)
      }
    }
    const target=lo>hi?(lo+hi)*.5:Math.max(lo,Math.min(hi,p.y))
    const dy=target-p.y
    if(Math.abs(dy)<.0015)continue
    projected++;largestCorrection=Math.max(largestCorrection,Math.abs(dy))
    b.setTranslation({x:p.x,y:target,z:p.z},false)
    const u=b.linvel()
    if(dy>0&&u.y<0){
      const slip=Math.hypot(u.x,u.z)
      const retain=1-Math.min(.77,-u.y*(s.mu??opt.mu??.48)/Math.max(slip,.002))
      b.setLinvel({x:u.x*retain,y:0,z:u.z*retain},false)
    }
    if(dy<0&&u.y>(h-prev)/dt)b.setLinvel({x:u.x,y:(h-prev)/dt,z:u.z},false)
  }
}
function poses(k){
  for(const o of active){
    const b=o.body,s=o.s
    if(!b)continue
    const p=b.translation(),r=b.rotation()
    if(!valid(p.x,p.y,p.z)||!Number.isFinite(r.w))throw Error('Nonfinite fragment '+o.i+' at '+k)
    if(p.y< -262||p.y>452||Math.max(Math.abs(p.x),Math.abs(p.z))>512){
      o.expired=k;remove(o);settled++;continue
    }
    if(o.quat.x*r.x+o.quat.y*r.y+o.quat.z*r.z+o.quat.w*r.w<0){r.x*=-1;r.y*=-1;r.z*=-1;r.w*=-1}
    o.quat.copy(r)
    const j=(k*capacity+o.i)*7
    buffer[j]=p.x;buffer[j+1]=p.y;buffer[j+2]=p.z
    buffer[j+3]=r.x;buffer[j+4]=r.y;buffer[j+5]=r.z;buffer[j+6]=r.w
    if(o.fixed||b.isSleeping())continue
    const {x,y,z}=b.linvel(),a=b.angvel()
    const speed=Math.sqrt(x*x+y*y+z*z),spin=Math.sqrt(a.x*a.x+a.y*a.y+a.z*a.z)
    maxSpeed=Math.max(maxSpeed,speed);maxSpin=Math.max(maxSpin,spin)
    o.nearSpeed=speed+spin*(s.extent??2)
    if(!Number.isFinite(speed+spin))throw Error('Nonfinite speed')
    if(s.air&&speed>1)b.setLinvel({x:x/(1+s.air*speed),y:y/(1+s.air*speed),z:z/(1+s.air*speed)},true)
    if(speed<1.65&&spin<.73&&p.y<gap[k]+.6)o.frozen++
    else o.frozen=0
    // Bodies remain in the solver while their neighbours are in motion.
  }
}
function breakage(k){
  for(const o of pending){
    if(!o.body||members.length+2>capacity)continue
    const parts=divide(o,k)
    if(!parts)continue
    const origin=o.body.translation()
    for(const s of parts){
      const i=members.length
      const d={i,s,start:k,end:o.end,fixed:false}
      members.push(d)
      spawn(d)
      // The child has inherited the pose of an overloaded parent. Give
      // both sides a feasible contact on the actual separation frame.
      seal(d,gap[k],gap[k-1],dt,sealConfig,correction)
      if(o.end<n)off[o.end].push(d)
      cuts.push({index:i,parent:o.i,pos:[origin.x,origin.y,origin.z],onset:o.exceeded,packet:s})
    }
    o.expired=k;remove(o)
  }
  pending.clear()
}
function fracture(k){
  const released=[]
  for(const o of active){
    const {s}=o
    if(!s.children||k<=o.start)continue
    const shock=o.shock||0
    o.energy=.821*(o.energy||0)+shock*shock
    o.shock=0
    const strike=Math.sqrt(o.energy)
    if(!o.wedged&&(k<s.arm||strike<s.resist&&!(o.underLoad&&k>=s.limit)&&(o.head||0)<s.resist*2.18))continue
    released.push(o)
  }
  for(const o of released){
    const p=o.body.translation()
    ruptures.push({k,index:o.i,pos:[p.x,p.y,p.z],shock:Math.sqrt(o.energy),head:o.head||0,pinched:!!o.wedged})
    for(const j of o.s.children){
      const child=members[j]
      child.start=k
      spawn(child)
    }
    o.expired=k;remove(o)
  }
}
function born(k){
  // Child capture precedes deletion, so initial velocity includes the
  // parent's linear and angular velocity at the separation time.
  if(at[k])for(const a of at[k])spawn(a)
  if(off[k])for(const a of off[k])remove(a)
}
born(0);poses(0)
for(let i=1;i<n;i++){
  if(active.size===0){
    head.setTranslation({x:opt.x||0,y:gap[i],z:opt.z||0},false)
    if(moving.length)moveBoundary(i,1,true)
  }else for(let l=1;l<=sub;l++){
    const f=l/sub,h=gap[i-1]*(1-f)+gap[i]*f
    head.setNextKinematicTranslation({x:opt.x||0,y:h,z:opt.z||0})
    for(const o of tracking){
      const s=o.s,y=s.trace[i-1]*(1-f)+s.trace[i]*f
      o.body.setNextKinematicTranslation({x:s.p[0],y,z:s.p[2]})
    }
    if(moving.length)moveBoundary(i,f,false)
    if(listen)microphones((gap[i]-gap[i-1])*fps)
    w.step(queue);queue.drainContactForceEvents(event=>impact(i-1+f,event))
    if(opt.support!==false)supports(h,h-(gap[i]-gap[i-1])/sub,i-1+f)
    count++
  }
  if(opt.bonded)fracture(i)
  if(pending.size)breakage(i)
  born(i)
  if(opt.settle)equilibrate(i)
  poses(i)
  if(i%60===0)console.log(id,seed,i,n,'bodies',active.size,'hits',hits.size,'N',Math.round(reaction[i]),'elapsed',nam(init))
}
const stats={seed,correction,projected,largestCorrection,tooTall,bodies:members.length,secondary:cuts.length/2,retired:settled,atRest,maxSpeed,maxSpin,maxForce,steps:count,seconds:nam(init)}
console.log(stats)
const width=members.length*7
const final=new Float32Array(n*width)
for(let j=0;j<n;j++)final.set(buffer.subarray(j*capacity*7,j*capacity*7+width),j*width)
if(survey){
  if(!fs.readFileSync(dir+'motion.f32').equals(Buffer.from(final.buffer)))throw Error('Acoustic pass changed the solution')
}else{
  fs.writeFileSync(dir+'motion.f32',Buffer.from(final.buffer))
  if(contacts.size)fs.writeFileSync(dir+'manifold.json',JSON.stringify([...contacts.values()].sort((a,b)=>a.row[0]-b.row[0])))
  fs.writeFileSync(dir+'cuts.json',JSON.stringify(cuts))
  fs.writeFileSync(dir+'contacts.json',JSON.stringify({stats,ruptures,impacts:[...hits.values()].sort((a,b)=>a[0]-b[0]),reaction:[...reaction],end:members.map(o=>o.missing?0:o.expired??o.end)}))
}
if(listen){
  console.log(approaches.size,'acoustic arrivals')
  fs.writeFileSync(dir+'approach.json',JSON.stringify([...approaches.values()].sort((a,b)=>a.row[0]-b.row[0])))
}
queue.free();w.free()
