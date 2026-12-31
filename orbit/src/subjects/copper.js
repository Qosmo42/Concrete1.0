import {seat} from './nip.js'
import {carriage} from './roller.js'
import {macro} from './common.js'
import {T,group,physical,smooth,lerp} from '../../../src/core.js'
import {flatTool} from '../../../src/rig/machine.js'
import {tubeView} from '../../../src/materials/copper-wall.js'
function finish(maps,part){
  const outer=part===0,edge=part===2
  const mat=physical(outer?0xf6ab80:edge?0xfcd5a4:0xc16338,edge?.916:.938,outer?.279:edge?.308:.373,{clearcoat:outer?.093:.043,clearcoatRoughness:.255,side:T.DoubleSide})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.patina={value:maps.milledP}
    shader.vertexShader='attribute vec4 worked;varying vec4 forming;varying vec2 st;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nst=uv;forming=worked;')
    shader.fragmentShader='varying vec4 forming;varying vec2 st;uniform sampler2D patina;\n'+shader.fragmentShader
    .replace('#include <map_fragment>',`
      vec3 grain=texture2D(patina,st*vec2(.094,3.46)).rgb;
      vec3 stain=texture2D(patina,st*vec2(.44,.625)+vec2(.33,.21)).rgb;
      float age=smoothstep(.23,.815,stain.r*.7+grain.r*.46);
      float worn=clamp(forming.y*.91,0.,1.);
      float occ=${part===1?'(.084+.916*smoothstep(.01,11.,forming.w))*mix(.36,1.,exp(-7.*min(st.x,1.-st.x)))':'1.'};
      diffuseColor.rgb*=mix(vec3(.643,.431,.365),vec3(1.046,1.,.942),age)*occ;
    `)
    .replace('#include <roughnessmap_fragment>',`
      float roughnessFactor=roughness+.144*(grain.g-.5)+.129*(.52-stain.g)-.078*worn;
    `)
  }
  mat.customProgramCacheKey=()=> 'copper-finish-'+part
  return mat
}
export function makeCopper(stage,take){
  const {head,piece,m}=stage.rig
  const roll=group(piece),{meta}=take
  roll.rotation.y=meta.angle??-1.935
  const {A=16,S=26}=meta
  const body=group(roll)
  const drive=take.roller?carriage(stage,roll,meta,roll.rotation.y):null
  // The replaceable 0.18 mm face disk is centred on the flange edge.
  if(!drive)flatTool(head,m).position.y=.09
  const frame=(A+2)*S*8
  const scale=take.tables.shell.scale
  let ctrl=take.shell
  if(scale){
    ctrl=new Float32Array(take.shell.length)
    for(let j=0;j<ctrl.length;j++)ctrl[j]=take.shell[j]*scale[j&7]
  }
  const sample=i=>ctrl.subarray(i*frame,(i+1)*frame)
  const view=tubeView(body,{blank:{A,S,bias:1},packPose:()=>sample(0)},
    {outer:finish(stage.maps,0),bore:finish(stage.maps,1),rim:finish(stage.maps,2),profile(){},track(){}},()=>{})
  for(let i=0;i<take.tables.shell.shape[0];i++)view.capture({i},sample(i))
  const fit=seat(body,meta.R)
  let previous=-1
  function draw(s,x=0){
    if(s.i===previous)return
    view.draw(s)
    fit(s.materialGap??s.gap,x)
    previous=s.i
  }
  if(drive){
    let station=-meta.span
    const pos=take.roller,cs=Math.cos(meta.angle),sn=Math.sin(meta.angle)
    return {
      draw(s){
        const a=Math.floor(s.i),b=Math.min(2*a+2,pos.length-2),u=s.i-a
        station=lerp(pos[2*a],pos[b],u)
        drive(station,lerp(pos[2*a+1],pos[b+1],u))
        draw(s,station)
      },
      afterFrame(s,w){
        w.shadow.x=station*cs;w.shadow.z=-station*sn
      },
      height:meta.H,minWidth:.92,radius:123,headRadius:42,
      shot:macro({width:291,end:267,y:51,low:27,pitch:.155,final:.126,yaw:.066,turn:.101,near:38,range:[.412,4.88]})
    }
  }
  return {draw:s=>draw(s),height:67.2,minWidth:.91,radius:88,focus:3,headRadius:116,
    shot(s){
      // Sight through the open lip when the wide tool is down. A high
      // camera sees only the near edge of the platen at this point.
      const u=smooth(.47,3.24,s.t)
      const back=Math.max(smooth(3.42,4.22,s.t),smooth(.0,58.,s.lift||0)*u)
      const h=33.2-26.8*u+2.7*back
      return {eye:[-114*u+62*back,96.8-64.8*u+146*back,713],target:[-6.5,h,10.2],
        lens:109+10*u-14*back,focal:[-27.4,h,47.5+21*u-29*back]}
    }}
}
