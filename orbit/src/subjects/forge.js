import {T,smooth,clamp,lerp,group,torus,combine,sin,cos,TAU,mesh,v3} from '../../../src/core.js'
import {bevel,flatTool,pin,socketTool} from '../../../src/rig/machine.js'
import {billetSurface} from '../../../src/materials/incandescence.js'
import {macro} from './common.js'
import {hotCoat} from './scale-light.js'
import {tooling,hotDie} from './hot-dies.js'
import {fixture} from '../../geometry/anvil-gap.js'

function block(stage,profile,bore,tool=44.1){
  const {head,piece,m}=stage.rig
  const bed=group(piece)
  bed.userData.fixture=true
  bevel(bed,60,7,m.black,0,3.5,0,1.5)
  bevel(bed,48,5,hotDie(stage,false,profile),0,9.5,0,.62)
  torus(bed,47.81,.2,m.black,10.3)
  for(let i=0;i<8;i++)pin(bed,m,2.97,54*sin(TAU*i/8),7,54*cos(TAU*i/8))
  combine(bed)
  const g=group(head)
  bevel(g,tool,11,hotDie(stage,true,profile),0,5.5,0,.95)
  torus(g,tool-.2,.297,m.seam,4.4)
  if(tool<44){
    torus(g,tool-.047,.083,m.chrome,5.63)
    socketTool(g,m,10.96,tool-9.91,bore?91.3:62.71,91)
  }else flatTool(g,m,59,9).position.y=10.86
}
export function unpack(d){
  const strips=[],states=[]
  const len=d.tables.strip.shape[1],span=d.tables.oxide.shape[1]
  for(let i=0;i<d.tables.strip.shape[0];i++){
    const buf=d.strip.subarray(i*len,(i+1)*len)
    strips.push({h:buf[0],inner:d.bore?.subarray(i*294,(i+1)*294),rings:buf.subarray(1,491),caps:buf.subarray(491,567),heat:buf.subarray(567,635)})
    states.push(d.oxide.subarray(i*span,(i+1)*span))
  }
  const patches=JSON.parse(new TextDecoder().decode(d.patches))
  patches.forEach(f=>{if(f.packet)f.poses=d.poses.subarray(...f.packet)})
  const support=d.meta.stock?fixture(d.meta.tool).support:null
  return {strips,states,patches,support,seed:d.meta.seed,stock:d.meta.stock,fps:d.meta.sampleHz||120,pace:d.meta.pace||1}
}
// A small shutter footprint in world space for fast moving, luminous scale.
// The length is derived from recorded velocities. No streaks at rest.
function shutter(stage,mill){
  const flying=[]
  mill.patches.forEach((p,i)=>{if(p.packet)flying.push([p,2*i])})
  const buffer=new T.BufferGeometry()
  const a=new T.BufferAttribute(new Float32Array(flying.length*6),3)
  const c=new T.BufferAttribute(new Float32Array(flying.length*6),3)
  buffer.setAttribute('position',a);buffer.setAttribute('color',c)
  const line=new T.LineSegments(buffer,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  stage.rig.piece.add(line);line.frustumCulled=false
  const now=v3(),last=v3(),far=v3()
  return s=>{
    const index=Math.min(Math.floor(s.i),mill.states.length-1),state=mill.states[index]
    let n=0
    for(const [f,k] of flying){
      const ready=s.detached?.part[k>>1]??-1
      const clock=ready>=0?ready*mill.fps:s.i
      const t=(clock-f.birth)*mill.pace
      if(t<.07||t>f.poses.length/7-1.01)continue
      const thermal=s.detached?.thermal
      const degrees=state[k]/32
      const temp=thermal?.time?thermal.flake(f,k>>1,degrees,clock,s.i):degrees
      const heat=clamp((temp-727)/358)
      if(heat<.112)continue
      const i=Math.floor(t),w=t-i,p=f.poses
      last.fromArray(p,i*7);far.fromArray(p,(i+1)*7)
      now.copy(last).lerp(far,w);far.sub(last)
      const speed=far.length()*mill.pace
      if(speed<1.4)continue
      const e=heat**3*clamp(speed*.18)*2.8
      a.setXYZ(n,now.x,now.y,now.z);c.setXYZ(n++,e,e*.184,e*.013)
      now.addScaledVector(far,-.326*mill.pace)
      a.setXYZ(n,now.x,now.y,now.z);c.setXYZ(n++,0,0,0)
    }
    buffer.setDrawRange(0,n);a.needsUpdate=true;c.needsUpdate=true
  }
}
function oxidation(piece){
  const used=new Set()
  piece.traverse(node=>{
    const m=node.material
    if(!m||Array.isArray(m)||used.has(m)||!m.isMeshStandardMaterial)return
    const key=m.customProgramCacheKey()
    if(!['magnetite','steel'].includes(key))return
    used.add(m)
    const before=m.onBeforeCompile
    m.onBeforeCompile=(s,r)=>{
      before(s,r)
      s.fragmentShader=s.fragmentShader
       .replace('141.*rough+98.*oxidation','79.*rough+55.*oxidation')
       .replace('wearUv*.67','wearUv*.38')
       .replace('float cooling=mix(3.,85.,crust)+182.*tarnish;',key==='magnetite'?
          'float cooling=mix(19.,99.,crust)+133.*tarnish+158.*smoothstep(-.018,.052,stain+.33*cloud);':
          'float cooling=mix(3.,50.,crust)+112.*tarnish;')
       .replace('vec3(6.86,.882,.027)','vec3(8.31,1.021,.0312)')
    }
    m.customProgramCacheKey=()=>key+'-anneal-1'
  })
}
export function makeForge(stage,data){
  const {rig,lens}=stage
  const glow={body:{value:new T.Vector4()},gap:{value:0}}
  const transfer=tooling(data)
  block(stage,transfer,data.meta.stock?.bore,data.meta.tool)
  const mill=unpack(data)
  const surface=billetSurface(rig.piece,mill,glow,mill.stock?role=>hotCoat(stage,mill.stock,role):null)
  const exposure=shutter(stage,mill)
  if(!mill.stock)oxidation(rig.piece)
  const bore=mill.stock?.bore||0,h=mill.stock?.height||69.4
  const end=data.meta.events.find(e=>e.kind==='release').t
  const view=bore?{width:98,end:85,y:22,low:16.5,near:14.3,yaw:-.467,turn:-.232,pitch:.135,final:.101}:
    {width:178,end:142,y:h*.5+12,low:25,near:17.9,yaw:-.235,turn:-.359,pitch:.192,final:.146}
  const closing=macro({...view,range:[.51,end-.116],distance:675})
  const rising=macro({width:view.end,end:bore?99:149,y:view.low,low:bore?16:24,near:view.near,
      yaw:view.turn,turn:bore?-.461:-.412,pitch:view.final,final:bore?.68:.497,range:[end+.118,end+(bore?.716:1.34)],distance:675})
  const first=macro({...view,width:99,end:view.width,y:23,low:view.y,near:13,yaw:-.542,turn:view.yaw,pitch:.498,final:view.pitch,range:[-.071,.648],distance:675})
  const shot=s=>bore&&s.t<.648?first(s):s.t<end?closing(s):rising(s)
  const original=lens.uniforms.light.value
  lens.uniforms.light.value=.648
  return {shot,radius:62,height:h+12,headRadius:data.meta.tool||44.1,minWidth:bore?.483:.597,
    draw(s){
      const a=Math.floor(s.i),b=Math.min(a+1,mill.strips.length-1)
      const widest=lerp(data.hot[a*3],data.hot[3*b],s.i-a)
      surface({...s,widest});glow.gap.value=Math.max(0,s.gap-glow.body.value.y-12)
      s.temperature=glow.temperature
      const age=s.detached?.thermal?.time||0
      const air=smooth(.001,.036,glow.body.value.z)
      lens.uniforms.halo.value=.78*(.04+.96*air)
      lens.uniforms.plume.value.set(widest,glow.body.value.y,s.gap,s.t+age)
      transfer.tick(s,glow)
      exposure(s)
    },
    dispose(){
      transfer.dispose()
      lens.uniforms.halo.value=0;lens.uniforms.light.value=original
    }}
}
