import {T,group,mesh,cyl,torus,pbr,physical,lathe,clamp,smooth,lerp,random,drawMap,repeatMap,TAU} from '../../../src/core.js'
import {bevel,socketTool} from '../../../src/rig/machine.js'
export function ram(stage,radius=82,offset=0,depth=18,root=stage.rig.head,rod=24){
  const {m}=stage.rig
  const die=group(root,offset,0,0),stem=clamp(radius*.69,25,47)
  bevel(die,radius,depth,m.lathe,0,depth*.5,0,1.24,192)
  torus(die,radius-.035,.167,m.black,depth*.71)
  torus(die,radius-.055,.094,m.chrome,depth*.71-1.017)
  socketTool(die,m,depth,stem,rod,Math.max(radius+3,93))
  return die
}
// Keep the camera aperture, axes and physical size consistent among objects.
// Frame width and center height change only under load, never during a cut.
export function macro({width=260,end=width,y=46,low=24,pitch=.193,final=pitch,x=0,yaw=-.165,near=29,distance=737,range=[.53,3.59],pan=x,turn=yaw}={}){
  return s=>{
    const t=smooth(range[0],range[1],s.t)
    const h=lerp(y,low,t),p=lerp(pitch,final,t),a=lerp(yaw,turn,t),cx=lerp(x,pan,t)
    const b=Math.cos(p),c=Math.cos(a),d=Math.sin(a),g=Math.sin(p)
    const lens=36*distance/lerp(width,end,t)
    return {eye:[cx+distance*b*d,h+distance*g,distance*b*c],target:[cx,h,0],lens,
      focal:[cx+near*d,h,near*c]}
  }
}
export function turned(maps,color=0xeae9e7,roughness=.27,turns=3,bump=.012){
  const mb=repeatMap(maps.milledP,1.25,turns,false)
  return physical(color,.958,roughness,{bumpMap:mb,bumpScale:bump,clearcoat:.09,clearcoatRoughness:roughness*1.05})
}
export function stroke(c,points,color,width=1,close=false){
  c.lineWidth=width;c.strokeStyle=color
  c.beginPath();for(const p of points)c.lineTo(...p)
  if(close)c.closePath();c.stroke()
}
export function label(c,text,x,y,size,color,weight=680,align='center',family='Arial,sans-serif'){
  c.font=weight+' '+size+'px '+family;c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.fillText(text,x,y)
}
// Replace hard discontinuities in diffuse and roughness at high-curvature
// areas by mixing the locally exposed metal into the original finish.
export function decorated(maps,map,key,params,paint){
  const m=physical(0xffffff,.94,.28,{side:T.DoubleSide,map,...params})
  m.onBeforeCompile=s=>{
    s.uniforms.patina={value:maps.milledP}
    s.vertexShader='attribute float crimp; varying float strain;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstrain=crimp;')
    s.fragmentShader='varying float strain; uniform sampler2D patina;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 st=vMapUv;
        vec4 ink=texture2D(map,st);
        float groove=texture2D(patina,st*vec2(.33,5.75)).x;
        float fine=texture2D(patina,st*vec2(2.58,2.15)).x;
        float stain=texture2D(patina,st*vec2(.87,.434)).x;
        float crease=clamp(strain*8.,0.,1.);
        float bite=smoothstep(.775,.927,fine+.19*stain+.11*groove)*crease;
        float rLevel=.27,mLevel=.96;
        ${paint}
      `)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=rLevel;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=mLevel;')
  }
  m.customProgramCacheKey=()=>key
  return m
}
