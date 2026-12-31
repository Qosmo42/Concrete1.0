import {installSurface,closing} from './closing.js'
import {Dolly,liveStudio} from './live.js'
import {Indicator} from './indicator.js'
import {stillFilm} from './film.js'
import {autofocus} from './focus.js'
import {calibrate,coatShadows} from './optics.js'
import {T,v3,clamp,smooth,clearGroup} from '../../../src/core.js'
import {Stage} from '../../../src/rig/stage.js'
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js'
import {sample} from '../source.js'
import {suspension} from '../recovery.js'
import panels from './lamps.json'
// Minimum horizontal field on a phone, in units of the full gate. Allow
// long pieces to stand tall, then widen as they spread across the bed.
// Absolute time (not the pan or the live clock) keeps frame scrubbing stable.
const frameWidth={
  can:[.569,.815],copper:[.954,1.03],flask:[.594,.754],helmet:[.905,.98],
  forge:[.664,.941],coins:[.628,.906],'coins-36':[.862,1.061],studs:[.852,.896],
  marbles:[.843,.994,.104,.595],bowling:[.744,1.018,.119,.53],
  bricks:[.434,.969,.151,.82],'bricks-39':[.485,.955,.151,.82],
  claybrick:[.902,1.05],chips:[.605,.986,.296,.913],bearing:[.754,.872],
  crayons:[.863,.963],'crayons-81':[.823,.977],cups:[.85,.998],'cups-68':[.881,1.068],
  gummy:[.67,.774],coil:[.554,.642],'coil-48':[.758,.866],
  dragee:[.927,1.017],timber:[.907,1.093],napkins:[.814,.887],
}
const zero=v3()
function softbox(scene,pos,look,width,height,brightness,hue){
  const m=new T.RectAreaLight(hue,brightness,width,height)
  m.position.fromArray(pos)
  m.lookAt(...look);scene.add(m)
  return m
}
function lighting(workshop){
  RectAreaLightUniformsLib.init()
  const {stage}=workshop,{scene,light,rig,maps}=stage
  scene.environmentIntensity=.57
  scene.environmentRotation.y=-.92
  scene.backgroundRotation.y=-.92
  scene.backgroundBlurriness=.035
  scene.backgroundIntensity=.108
  light.ambient.intensity=.05
  light.key.intensity=1.23
  light.key.position.set(-325,490,342)
  light.key.shadow.normalBias=.28;light.key.shadow.bias=-.00014
  light.key.shadow.radius=5.5
  const c=light.key.shadow.camera
  c.left=c.bottom=-191;c.right=c.top=191;c.updateProjectionMatrix()
  light.fill.intensity=.09
  light.edge.intensity=.47
  workshop.panels=panels.map(([p,t,w,h,j,c])=>softbox(scene,p,t,w,h,j,parseInt(c,16)))
  const {m}=rig
  m.lathe.roughness=1.025;m.black.roughness=1.24;m.chrome.roughness=.47
  m.stripe.metalness=.48;m.stripe.roughness=1.14
  const u=stage.lens.uniforms
  u.edgeShade.value=.25;u.light.value=.89;u.occlusion.value=1.14
}
export class Workshop{
  static async create(canvas){
    const stage=await Stage.create(canvas)
    return new Workshop(stage)
  }
  constructor(stage){
    this.stage=stage
    this.canvas=stage.r.domElement
    this.f={};this.tool=true;this.finish=true
    this.pose={yaw:0,tilt:0,zoom:1,x:0,y:0}
    this.aim=new T.Vector3()
    this.tmp=new T.Vector3()
    this.forward=v3()
    this.focal=v3()
    this.quality=1
    lighting(this);calibrate(stage);autofocus(stage.lens);installSurface(stage)
    this.film=stillFilm(stage.lens)
    this.dolly=new Dolly(this)
    this.room=liveStudio(this)
    this.resize()
  }
  home(){this.dolly.clear();Object.assign(this.pose,{yaw:0,tilt:0,zoom:1,x:0,y:0});this.tool=true}
  resize(){
    const {clientWidth:w,clientHeight:h}=this.canvas
    if(w<1||h<1)return
    const stage=this.stage
    stage.quality=this.quality
    this.film?.reset(true)
    const ratio=Math.min(Math.max(devicePixelRatio,[.85,1.,1.35][this.quality]),2.4,Math.sqrt([1280000,2650000,5850000][this.quality]/(w*h)))
    stage.resize(w,h,ratio)
    stage.lens.uniforms.aperture.value=[7,12.65,14][this.quality]
    stage.lens.uniforms.occlusion.value=[.86,1.16,1.23][this.quality]
    stage.optics.mirror.setSize(Math.floor(w*ratio*.72),Math.floor(h*ratio*.72))
  }
  load(take,make){
    this.dispose()
    this.take=take;this.home()
    this.dial=new Indicator(take)
    this.stage.rig.gauge.range(this.reference?0:this.dial.limit)
    this.subject=make(this.stage,take)
    this.shadow=coatShadows(this.stage,this.subject)
    this.closure=closing(this.stage,take,this.subject)
    this.time=0
    this.render(0)
  }
  dispose(){
    this.closure?.dispose()
    this.subject?.dispose?.()
    const {rig}=this.stage
    for(const node of [rig.head,rig.piece]){
      for(const child of [...node.children])clearGroup(child,rig.shared)
      node.position.set(0,0,0);node.rotation.set(0,0,0);node.visible=true
    }
    this.take=null;this.subject=null
  }
  frame(s){
    const {stage,subject,pose}=this,{camera,rig}=stage,{eye,target,lens,focal}=subject.shot(s)
    const anchor=this.aim.fromArray(target)
    if(s.finishStroke?.drop>.001&&subject.centerOnSeat!==false){
      const push=Math.min(s.finishStroke.drop*.39,Math.max(0,target[1]-s.finishStroke.bed-2.))
      for(const point of [eye,target,focal])if(point)point[1]-=push
      anchor.fromArray(target)
    }
    const diff=this.tmp.fromArray(eye).sub(anchor)
    const drift=!this.reference&&this.dolly
    const distance=diff.length(),yaw=Math.atan2(diff.x,diff.z)+pose.yaw+(drift?.yaw||0)
    const angle=Math.asin(diff.y/distance)+pose.tilt
    const pitch=clamp(angle+(drift?.tilt||0)*(1.-smooth(.42,.58,angle)),subject.minPitch??.028,1.51)
    this.yaw=yaw;this.pitch=pitch
    const cp=Math.cos(pitch),sp=Math.sin(pitch),sy=Math.sin(yaw),cy=Math.cos(yaw)
    // The orbit is relative to the moving dolly. Adjust focal length, not the
    // eye distance, so the probe cannot enter the subject at high zoom.
    const native=Math.max(subject.minWidth||.568,camera.aspect/(16/9))
    const narrow=this.reference?0:1.-smooth(.82,1.56,camera.aspect)
    let field=native
    if(narrow>0){
      const [a,b,start=.235,finish=.956]=frameWidth[this.take.key]||frameWidth[this.take.meta.id]||[native,native]
      const u=smooth(start,finish,s.t/this.closure.law.bottom)
      field+=narrow*Math.max(0,a+(b-a)*u-native)
    }
    const gate=36*field
    // Reserve a grippable edge of the ram at rest in a landscape
    // viewport. Blend into the inspection lens through the unloaded run.
    let adapter=1
    if(!this.reference&&s.t<.71){
      const level=.5*gate*distance/lens/camera.aspect
      const h=this.take.clock[1]-target[1]
      const arc=(subject.headX||0)-target[0]
      const near=arc*sy-target[2]*cy
      const ratio=(h*cp-near*sp)*distance/Math.max(.4*distance,distance-h*sp-near*cp)
      // A small specimen can be many times shorter than the unloaded
      // clearance. Solve the projected screen position after BOTH the
      // upward aim shift and the wider field, including the near edge of
      // the shoe. Keep a usable strip visible even on a wide display.
      const height=ratio/level
      const base=Math.min(.29,Math.max(0,height-.773))
      const strip=clamp(54/Math.max(1,this.canvas.clientHeight),.068,.127)
      const edge=1-2*strip
      const fit=(height-edge)/(.51+edge*.73)
      const offset=Math.max(base,fit)*(1-smooth(.023,.71,s.t))
      adapter=1+.73*offset
      anchor.y+=.51*offset*level
    }
    const mm=lens*pose.zoom*(drift?.breath||1)/adapter
    camera.fov=2*Math.atan(gate/(2*camera.aspect*mm))*180/Math.PI
    const span=gate*distance/mm
    this.span=span
    stage.lens.uniforms.dofScale.value=(mm*mm/distance)/(2*2.65*(distance*10-mm))*(1/stage.lens.uniforms.pixel.value.x)/gate
    // Centre the subject in the area to the left of the travel handle.
    const right=this.clean?0:span*.037*narrow
    anchor.x+=(pose.x+right)*cy-pose.y*sp*sy
    anchor.z-=(pose.x+right)*sy+pose.y*sp*cy
    anchor.y+=pose.y*cp
    if(s.live&&this.motion===2)anchor.y+=.00146*span*s.live.sway
    this.forward.set(cp*sy,sp,cp*cy)
    camera.position.copy(anchor).addScaledVector(this.forward,distance)
    camera.near=Math.max(15,distance-527);camera.far=7700
    camera.lookAt(anchor);camera.updateProjectionMatrix();camera.updateMatrixWorld()
    const f=zero.fromArray(focal||target).distanceTo(this.tmp.fromArray(eye))
    this.distance=f+(distance-f)*smooth(.036,1.34,Math.abs(pose.tilt))
    const user=Math.abs(pose.yaw)*.46+Math.abs(pose.tilt)+.026*Math.hypot(pose.x,pose.y)
    stage.lens.uniforms.rack.value=Math.max(smooth(1.,1.53,pose.zoom),.93*smooth(.02,.314,user))
    stage.lens.uniforms.dofScale.value/=1.+.542*smooth(1.23,3.06,pose.zoom)
    const effectiveTool=this.tool&&pitch<1.02&&!(pitch>.83&&s.gap+3>=subject.height)
    rig.head.visible=effectiveTool
    // Keep the two columns and dial from cutting through the object while circling.
    for(const child of rig.structure.children){
      if(child.isGroup&&(child.position.y===-61||child.position.x===-187)){
        const x=child.position.x,z=child.position.z,delta=Math.abs(x*cy-z*sy)
        const reach=child.position.x===-187?65:93
        child.visible=x*sy+z*cy<0||delta>reach+subject.radius||pitch>.947
      }
    }
  }
  render(t,lift=0,age=lift,fluid=null,flight=null,bottom=0,bed=null,oscillation=null,live=null){
    if(!this.subject)return
    const {stage,subject,take}=this,{rig}=stage
    this.film?.reset()
    this.time=clamp(t,0,take.meta.seconds)
    const s=sample(take,this.time,this.f)
    suspension(take,s,lift,age,fluid)
    s.live=this.motion&&!this.reference?live:null
    s.loose=live?.loose||null
    if(oscillation)s.oscillation=oscillation
    flight?.pose(take,s,bottom)
    rig.head.position.y=s.gap
    // Small viscoelastic unloading after a hand stop. The original
    // history remains visible on the trace as the reference trajectory.
    if(s.live?.relaxation&&s.lift<=0&&!s.held)s.force*=1.-s.live.relaxation
    const g=this.dial.read(s,!!this.latched||s.live?.hold>.0001)
    rig.gauge.range(this.reference?0:g.limit)
    if(this.reference)rig.gauge(s.force/200000,g.mark/200000)
    else{
      // Oil pulsation and linkage vibration move the physical pointer,
      // never the digital load trace or its peak register.
      const q=s.live
      const movement=q&&s.force>0?.0012*q.rattle+.0059*q.sway:0
      rig.gauge(clamp(g.needle/g.limit+movement,0,g.mark/g.limit),g.mark/g.limit)
    }
    bed?.pose(s,bottom)
    // Loose fragments need the actual boundary before the surface pass.
    // Moving the ram back must not re-expand a pile of trapped grains.
    const {law}=this.closure
    s.seating=law.state(this.time,s.gap,s.lift,this.finish&&!this.reference)
    s.shoe=s.seating.face
    s.crushed=Math.min(s.shoe,this.time>=law.bottom?this.finish&&!this.reference?law.limit:law.stock:s.materialGap)
    subject.draw(s)
    this.closure.apply(s,this.time,this.finish&&!this.reference)
    this.shadow.y=s.gap
    // Free debris can have its own later time. In fixed view only the
    // operator's stroke should move the inspection camera.
    this.frame(this.motion!==2&&s.t!==this.time?{...s,t:this.time}:s)
    this.room(s.live)
    subject.afterFrame?.(s,this)
    if(!rig.head.visible)this.shadow.y=100000
    this.photograph(true)
    this.lastMotion=performance.now()
  }
  refine(force=false){
    const limit=force?25:[0,9,25][this.quality]
    if(!this.subject||!this.film||this.film.count>=limit||
       (!force&&(performance.now()-this.lastMotion<227||document.hidden)))return false
    this.film.expose(this.stage.camera,()=>this.photograph(false))
    return true
  }
  photograph(changed){
    const {stage,subject}=this,{r,camera,scene,rig,optics,lens}=stage
    r.info.reset()
    // The mirror and the main view must see the same frame of the shadow
    // atlas. Otherwise jumping back changes the reflection on the anvil.
    const update=r.shadowMap.autoUpdate
    r.shadowMap.autoUpdate=false
    r.shadowMap.needsUpdate=changed
    try{
      if(changed){
        const gate=stage.forming.plStop.value,prior=gate.w
        gate.w=0
        try{stage.clearance.render(subject,this.shadow)}finally{gate.w=prior}
      }
      if(subject.indirect){
        subject.indirect(true)
        try{optics.render(r,scene,camera,this.aim,rig,true)}
        finally{subject.indirect(false)}
      }else optics.render(r,scene,camera,this.aim,rig,true)
      if(subject.plate)subject.plate(this.distance)
      else lens.draw(scene,camera,this.distance)
    }finally{r.shadowMap.autoUpdate=update}
  }
}
