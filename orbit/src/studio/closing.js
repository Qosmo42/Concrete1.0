import {T} from '../../../src/core.js'
import {travel} from '../physics/closure.js'

// Only the small, measured seating strain is superimposed on the pre-solved
// mesh. Position, normals, shadow and reflection all use the same transform.
// Solids, detached parts and already solved stacks bypass it entirely.
const forming=`
uniform vec4 plTool;   // xz axis, face radius, bed height
uniform vec4 plFlow;   // loaded strain, lateral strain, chamfer, outside reach
uniform vec4 plStop;   // clearance, last loaded height, profile, enabled
uniform vec4 plFlex;   // elastic ringing, slow creep, roof, motor ripple
vec3 plForm(vec3 world,out vec3 jac){
  jac=vec3(0.,1.,0.);
  vec2 d=world.xz-plTool.xy;
  float r=length(d), h=world.y-plTool.w;
  float R=plTool.z, q=plFlow.x;
  if(h<=0.||r>R+plFlow.w)return world;
  vec2 axis=d/max(.0001,r);
  float wall=R-plFlow.z;
  float width=plFlow.z+plFlow.w;
  float u=clamp((r-wall)/width,0.,1.);
  float coverage=1.-u*u*(3.-2.*u);
  float v=clamp(h/max(.001,plFlex.z),0.,1.);
  float y=clamp(h/max(plStop.y,.12),0.,1.);
  float pull=0.;
  if(plFlex.z>.005&&r>.01){
    float window=4.*v*(1.-v)*smoothstep(.0,.316*R,r);
    float mode=axis.x*axis.x-axis.y*axis.y+.39*axis.x*axis.y;
    pull=(plFlex.x*mode+plFlex.y+plFlex.w)*window;
  }
  // Flow has compact support at the die. A disconnected island beyond
  // its boundary cannot grow, shrink or translate with the machine.
  float push=(pull+plFlow.y*r*(.58+.39*y+.19*y*(1.-y)))*coverage;
  world.xz+=axis*push;
  if(q<=0.)return world;
  float dh=1.-q*coverage;
  float slope=h*q*6.*u*(1.-u)/width;
  float raised=h*dh;
  float edge=r+push-wall;
  if(edge<plFlow.z){
    float bevel=edge<0.?0.:edge<.77*plFlow.z?.701299*edge:2.*edge-plFlow.z;
    float limit=plStop.x+bevel;
    if(raised>limit){
      raised=limit;
      dh=.014;
      slope=edge<0.?0.:edge<.77*plFlow.z?.701299:2.;
    }
  }
  world.y=plTool.w+raised;
  jac=vec3(axis.x*slope,dh,axis.y*slope);
  return world;
}`
function patch(mat,uniforms,foot=false){
  const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.onBeforeCompile=function(s,r){
    prior.call(this,s,r)
    const pos='#include <project_vertex>'
    if(!s.vertexShader.includes(pos))return
    const normal=s.vertexShader.includes('#include <normal_vertex>')?`
        #ifndef FLAT_SHADED
        vec3 plN=(vec4(vNormal,0.)*viewMatrix).xyz;
        vec3 plNew=vec3(plN.x*plJac.y-plN.y*plJac.x,plN.y,plN.z*plJac.y-plN.y*plJac.z);
        if(dot(plNew,plNew)>1.e-14)vNormal=normalize(mat3(viewMatrix)*plNew);
        #endif
    `:''
    Object.assign(s.uniforms,uniforms)
    s.vertexShader=(foot?'attribute float plStock;\n':'')+forming+'\n'+s.vertexShader.replace(pos,`
      if(${foot?'plStock>.5&&':''}plStop.w>.5&&(plFlow.x>0.||plFlex.z>.005)){
        mat4 plModel=modelMatrix;
        #ifdef USE_INSTANCING
          plModel*=instanceMatrix;
        #endif
        vec3 plOld=(plModel*vec4(transformed,1.)).xyz;
        vec3 plJac;
        vec3 plWorld=plForm(plOld,plJac);
        #ifdef USE_INSTANCING
          if(abs(determinant(mat3(plModel)))>1.e-16)
        #endif
        transformed+=inverse(mat3(plModel))*(plWorld-plOld);
        ${normal}
      }
      #include <project_vertex>
    `)
  }
  mat.customProgramCacheKey=()=>key+'/load-limit-1'
  mat.needsUpdate=true
}

// An override material renders the contact footprint of the whole piece.
// The pressure shoe has a separate, static underside in its local frame.
export function installSurface(stage){
  const uniforms={}
  for(const name of ['plTool','plFlow','plStop','plFlex'])uniforms[name]={value:new T.Vector4()}
  stage.forming=uniforms
  patch(stage.optics.flat,uniforms,true)
}
export function closing(stage,data,subject){
  const law=travel(data)
  const {meta:m}=data,{id}=m
  const {piece}=stage.rig
  const uniforms=stage.forming
  const active=law.extra>1.e-7&&id!=='gummy'&&id!=='chips'
  const seen=new Set()
  const shadows=[],fixed=new Set()
  stage.rig.head.traverse(o=>{
    if(o.material)for(const mat of [o.material].flat())fixed.add(mat)
  })
  if(active)piece.traverse(o=>{
    if(!o.isMesh||o.userData.rigidDebris)return
    for(let p=o;p&&p!==piece;p=p.parent)if(p.userData.fixture)return
    const g=o.geometry,n=g.attributes.position?.count
    if(n&&!g.attributes.plStock)g.setAttribute('plStock',new T.BufferAttribute(new Uint8Array(n).fill(1),1))
    const mats=Array.isArray(o.material)?o.material:[o.material]
    for(const mat of mats){
      if(!mat||stage.rig.shared.has(mat)||fixed.has(mat)||seen.has(mat))continue
      seen.add(mat)
      patch(mat,uniforms)
    }
    if(o.castShadow&&!o.customDepthMaterial){
      const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:mats[0].side})
      o.customDepthMaterial=depth
      patch(depth,uniforms)
      shadows.push(depth)
    }
  })
  const {plStop,plTool,plFlow,plFlex}=uniforms
  const radius=subject.headRadius||m.die||1
  const axisX=subject.headX||0,axisZ=subject.headZ||0
  const shell=['can','flask','helmet'].includes(id)
  const edge=id==='cups'||id==='can'?1.24:.87
  const outside=shell?2.55:id==='cups'?1.08:0

  function apply(s,t,enabled){
    const p=s.seating||law.state(t,s.gap,s.lift,enabled)
    plTool.value.set(axisX,axisZ,radius,p.bed)
    const live=s.live
    if(live&&active&&(Math.abs(live.ring)+live.slump+Math.abs(live.rattle)>.0007))
      plFlex.value.set(live.ring,live.slump,Math.max(0,s.gap-p.bed),live.rattle*.0093)
    else plFlex.value.set(0,0,0,0)
    plFlow.value.set(p.set,p.flow*p.spread,edge,outside)
    plStop.value.set(p.clearance,p.stock-p.bed,0,enabled&&active?1:0)
    s.nativeGap=s.gap
    s.finishStroke=p
    s.gap=p.face
    s.clearance=p.clearance
    stage.rig.head.position.y=p.face
    if(subject.close)subject.close(s,p,enabled)
  }
  // An overhead view changes visibility only. It must not lift the load,
  // reform the material or regenerate the position of any discarded chip.
  return {law,apply,dispose(){
    for(const m of shadows)m.dispose()
    plStop.value.w=0
  }}
}
