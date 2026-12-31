import {exposureChannels} from './shard-exposure.js'
import {shopProbe} from '../studio/probe.js'
import {coating,tracks,pigment,pearlCoat} from './polyester.js'
import {T,drawMap,clamp,TAU} from '../../../src/core.js'
import {fragments} from './fragments.js'
import {splinters} from './splinters.js'
import {powder} from '../studio/powder.js'
import {interfaces,finish} from './matter.js'
import {ram,macro,label} from './common.js'

function imprint(num){
  const stamp=drawMap(1800,1600,(c,w,h)=>{
    c.fillStyle='black';c.fillRect(0,0,w,h)
    c.translate(w/2,h/2)
    c.strokeStyle='#ffffff'
    c.lineCap='round';c.lineJoin='round'
    c.save();c.rotate(-.236)
    // Hand drawn, filled debossing, cast into the polyester.
    const band=(x,y,a,b,r,start,end,t)=>{
      c.beginPath();c.ellipse(x,y,a,b,r,start,end)
      c.lineWidth=t;c.stroke()
    }
    band(0,-52,613,268,-.34,2.51,5.36,13)
    band(0,-52,627,293,-.34,2.46,4.82,6)
    band(0,-52,602,242,-.34,-.47,2.12,9)
    c.save();c.transform(1,0,-.19,1,0,0)
    label(c,'AXIAL',15,-81,328,'white',900,'center','Arial Black, Arial,sans-serif')
    label(c,'P   O   L   Y    •    S   E   R   I   E   S',-2,91,48,'white',685)
    c.restore()
    for(const i of [0,1]){
      const x=-288+i*606,y=-446
      c.beginPath();c.arc(x,y,i?19:26,0,TAU);c.fillStyle='white';c.fill()
    }
    c.restore()
    band(440,394,116,116,0,0,TAU,11)
    band(440,394,135,135,0,0,TAU,4)
    label(c,String(num),440,394,128,'white',870)
    label(c,num===14?'P14  ·  0 8 6  2 7 3 1':'T13  ·  6 3 1  9 0 0 7',385,635,49,'white',600)
  },false,false)
  stamp.anisotropy=16
  return stamp
}
function resin(stage,data){
  const {meta:m}=data
  const map=imprint(m.wide?14:13)
  const change={value:-2}
  const holes=m.holes.map(({a,r})=>new T.Vector4(...a,r))
  const probe=shopProbe(stage,[0,m.radius,0])
  const marks=tracks(m.seed)
  const cast=coating(m)
  const ram=new T.Vector3(m.offset,500,m.die)
  const material=finish(stage,'bowling-shell-5-'+m.seed,{
    rough:.173,metal:.081,options:{clearcoat:.27,clearcoatRoughness:.18,ior:1.526},
    attributes:'attribute vec3 rest;attribute float region;attribute vec4 crease;attribute vec2 slit;attribute vec2 covered;',
    varyings:'varying vec3 ref;varying vec4 seam;flat varying float surfaceID;varying vec2 opening;varying vec2 trapped;',
    vertex:'ref=rest;seam=crease;surfaceID=region;opening=slit;trapped=covered;',
    uniforms:{stamp:{value:map},jacket:{value:m.wide?1:0},tick:change,drills:{value:holes},
      ...cast.uniforms,backgroundLab:{value:probe.texture},scuff:{value:marks},
      groundMark:{value:stage.maps.anvilP},ramFace:{value:ram}},
    library:'uniform sampler2D stamp;uniform float jacket;uniform float tick;uniform vec4 drills[3];\n'+cast.library,
    paint:pigment,normals:'normal=perturbHeight(-vViewPosition,normal,depth);',post:pearlCoat
  })
  const before=material.onBeforeCompile
  material.onBeforeCompile=(s,r)=>{
    before(s,r)
    const hook='#include <lights_physical_fragment>'
    s.fragmentShader=s.fragmentShader.replace(hook,hook+'\nmaterial.clearcoat*=outer?1.-.72*printGold:.014;')
  }
  return {material,ram,change,dispose(){map.dispose();marks.dispose();probe.dispose()}}
}
function partData(data){
  const {meta,region}=data
  const seam=interfaces(data,10)
  const channels=new Float32Array(2*region.length)
  const times=new Float32Array(256).fill(-1)
  for(const {id,t}of meta.splits)times[id]=t
  for(let i=0;i<region.length;i++){
    const edge=seam[4*i+3]
    channels[2*i]=edge>240?4:times[edge]
    channels[2*i+1]=times[region[i]]
  }
  return {rest:3,region:1,crease:[seam,4],slit:[channels,2]}
}
export function makeBowling(stage,data){
  const {meta,rest}=data,{piece}=stage.rig
  ram(stage,meta.die,meta.offset,23.5,stage.rig.head,meta.rod)
  const varnish=resin(stage,data)
  const parts=fragments(piece,data,varnish.material,partData(data))
  const light=exposureChannels(data)
  parts.g.setAttribute('covered',light.attr)
  const plume=powder(stage,0xb9afa1)
  const speck=splinters(piece,data,(tone,rnd,size,kind)=>{
    const colors=meta.wide?[0x284674,0xb1a394,0x704833]:[0x990f15,0xac9c85,0x4e4b54]
    const c=new T.Color(colors[tone])
    if(kind===3)c.lerp(new T.Color(0xcabdac),.652)
    else if(tone===0)c.lerp(new T.Color(meta.wide?0xadd3f7:0xe67735),rnd(.04,.52))
    return c.multiplyScalar(rnd(.62,1.23))
  })
  const shot=macro({width:488,end:meta.rod?567:553,y:115,low:meta.rod?50:65,
    pitch:.134,final:meta.rod?(meta.wide?.383:.456):.292,yaw:-.14,
    turn:!meta.rod?-.14:meta.wide?-.236:.414,pan:meta.rod&&!meta.wide?13.6:0,
    near:78,distance:968,range:[meta.start-.058,meta.start+(meta.rod?2.1:1.44)]})
  return {shot,radius:181,height:meta.height,minWidth:.614,headRadius:meta.die,headX:meta.offset,
    draw(s){
      const time=s.t-meta.start
      varnish.change.value=time
      parts.draw(s.i);light.update(s.i);speck(s.t,s.gap)
      plume.at(time,s.gap,152,104,124,91,.00173,.178)
      if(time<0){
        // Match the contact patch at onset to the flattened split geometry.
        const p=parts.p,cap=Math.min(meta.radius,.5*s.gap)
        const n=parts.normal
        for(let i=0;i<p.length;i+=3){
          const y=rest[i+1]*meta.radius
          const d=Math.abs(y)-cap
          const w=Math.min(1.9,Math.max(.00001,meta.radius-cap)*.91)
          p[i+1]=cap+y-Math.sign(y)*(d< -w?0:d>w?d:(d+w)*(d+w)/(4*w))
          if(data.region[i/3]===1&&Math.abs(y)>meta.cap-2){
            const f=clamp((w-d)/(2*w))
            const x=rest[i]*f,z=rest[i+2]*f,yy=rest[i+1],k=1/Math.sqrt(x*x+z*z+yy*yy)
            n[i]=x*k;n[i+1]=yy*k;n[i+2]=z*k
          }
        }
        parts.g.attributes.position.needsUpdate=parts.g.attributes.normal.needsUpdate=true
      }
    },afterFrame(s){varnish.ram.y=stage.rig.head.visible?s.gap:1e4},
    dispose(){plume.dispose();varnish.dispose()}}
}
