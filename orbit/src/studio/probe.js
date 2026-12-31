import {T} from '../../../src/core.js'
// A local radiance probe for machined and polished surfaces. Capture the
// actual shop, posts, varnished machine and the emitting faces of the five
// photographic lights. Moving tools and close contacts are traced separately.
export function shopProbe(stage,at,side=512){
  const {r,scene,rig}=stage
  const sample=new T.WebGLCubeRenderTarget(side,{type:T.HalfFloatType,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,depthBuffer:true})
  const view=new T.CubeCamera(.47,8200,sample)
  view.position.set(...at)
  const cards=[]
  function card(w,h,origin,quaternion,energy,d,off=0){
    const o=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:energy,side:T.DoubleSide,toneMapped:false}))
    o.position.copy(origin);o.quaternion.copy(quaternion);o.translateZ(d);o.translateX(off)
    scene.add(o);cards.push(o)
  }
  const lights=scene.children.filter(x=>x.isRectAreaLight)
  for(const s of lights){
    const black=new T.Color(.011,.012,.013)
    card(s.width+8,s.height+8,s.position,s.quaternion,black,2)
    card(s.width,s.height,s.position,s.quaternion,s.color.clone().multiplyScalar(.724*s.intensity),0)
    for(let i=-1;i<=1;i++)card(s.width*.028,s.height*.98,s.position,s.quaternion,s.color.clone().multiplyScalar(.51*s.intensity),-.4,i*.211*s.width)
  }
  const visible=rig.structure.children.map(o=>o.visible)
  const {referencePlate,optics}=stage
  const previous=[r.shadowMap.needsUpdate,referencePlate.value,optics.controls.mirrorAmount.value,rig.head.visible,rig.piece.visible,scene.backgroundIntensity,scene.backgroundBlurriness,r.shadowMap.autoUpdate]
  try{
    // Never reflect a previous workpiece, shadow atlas, needle reading or
    // orbit-dependent column. Only the fixed shop belongs in this probe.
    rig.structure.children.forEach(o=>o.visible=true)
    rig.gauge(0,0)
    rig.head.visible=rig.piece.visible=false
    referencePlate.value=1;optics.controls.mirrorAmount.value=0
    r.shadowMap.needsUpdate=true
    scene.backgroundIntensity=.621;scene.backgroundBlurriness=.0
    r.shadowMap.autoUpdate=false
    // The bed shader reads the reflection depth even at zero gain. If a
    // quality change or resize just freed the reflection target, letting
    // CubeCamera read it first allocates the old depth size. Initialise the
    // paired colour/depth attachments together before the first sample.
    r.initRenderTarget(optics.mirror)
    view.update(r,scene)
  }finally{
    rig.structure.children.forEach((o,i)=>o.visible=visible[i])
    ;[r.shadowMap.needsUpdate,referencePlate.value,optics.controls.mirrorAmount.value,rig.head.visible,rig.piece.visible,scene.backgroundIntensity,scene.backgroundBlurriness,r.shadowMap.autoUpdate]=previous
    for(const o of cards){scene.remove(o);o.geometry.dispose();o.material.dispose()}
  }
  return sample
}
