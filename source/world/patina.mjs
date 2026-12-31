import { noiseGLSL } from './noise.mjs'

const varying = `
varying vec3 vRest;
varying vec3 vStone;
varying vec3 vFacing;
`

const field = `
vec4 strata(vec3 p,vec3 n){
  vec3 m=n*n;
  m*=m;
  m/=max(.0001,dot(m,vec3(1.)));
  return grit(p.xy)*m.z+grit(p.zy)*m.x+grit(p.xz)*m.y;
}
vec3 raisedNormal(vec3 eye,vec3 n,vec2 bump){
  vec3 r=dFdx(eye),v=dFdy(eye);
  vec3 a=cross(v,n),b=cross(n,r);
  float inv=dot(r,a);
  vec3 g=sign(inv)*(bump.x*a+bump.y*b);
  vec3 changed=abs(inv)*n-g;
  return dot(changed,changed)>.0000000000001?normalize(changed):n;
}
`

const worn = `
vec4 raw=strata(vRest*1.86,vFacing);
vec4 felt=strata(vRest*6.8+raw.r*.085,vFacing);
vec3 rest=vRest;
float furrow=grit(vec2(rest.y*1.84+rest.z*.27,rest.x*19.+rest.z*21.)).g;
float flake=smoothstep(.63,.84,raw.g*.44+felt.g*.37+furrow*.19);
float wear=clamp(.4*raw.r+.48*felt.g+.12*raw.a,0.,1.);
float cuts=smoothstep(.765,.9,furrow)*.85;
float tarnish=smoothstep(.449,.694,.32*raw.r+.41*raw.g+.27*felt.r);
diffuseColor.rgb*=.57+.59*wear+.39*flake+.19*cuts;
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.8,.45,.22),tarnish*.46);
float roughDelta=.29*tarnish+.18*(raw.g-.5)+.12*(felt.g-.5)-.15*cuts;
float heightField=(.31*raw.g+.21*felt.g+.09*felt.a-.2*cuts+.2*flake)*.0015;
`

const flagstone = `
vec3 location=vRest;
vec4 broad=strata(location*.229,vFacing);
vec4 stone=strata(location*.83+broad.g*.042,vFacing);
vec4 holes=strata(location*2.71+broad.r*.063,vFacing);
float veined=1.-smoothstep(.002,.042,broad.b+.018*(holes.g-.5));
float vein=veined*(.35+.65*smoothstep(.2,.54,stone.r));
float gritValue=.34*broad.r+.32*broad.g+.26*stone.g+.08*holes.a;
float fleck=smoothstep(.67,.94,holes.g);
float pore=smoothstep(.695,.929,1.-holes.g)*.67;
float mineral=smoothstep(.44,.67,broad.r*.45+.37*stone.r+.18*stone.g);
float lichen=smoothstep(.555,.729,.52*stone.g+.29*holes.r+.19*broad.g)*(.25+mineral*.75);
vec3 olive=vec3(.071,.079,.04);
float wet=smoothstep(.431,.631,.45*broad.r+.29*stone.r+.26*broad.g)*step(.9,vFacing.y);
float damage=vein*(1.-wet*.71);
float shade=.446+gritValue*1.37+.35*fleck-.48*pore;
diffuseColor.rgb*=mix(vec3(.66,.786,.936),vec3(1.26,1.02,.78),mineral)*shade;
diffuseColor.rgb=mix(diffuseColor.rgb,olive,lichen*.37);
diffuseColor.rgb*=(1.-.69*damage)*(1.-.41*wet);
float roughDelta=-.51*wet+.25*(gritValue-.41)-.13*fleck;
float heightField=(.73*broad.r+.56*broad.g+.36*stone.r+.25*stone.g+.095*holes.g+.02*holes.a-damage*.22-.095*pore)*.025*(1.-.79*wet);
`

const marble = `
vec2 flagUV=vRest.xz*.65+vRest.y*vec2(.337,.164);
vec3 chips=texture2D(uStone,flagUV).rgb;
float rockContrast=dot(chips,vec3(.25,.59,.16));
diffuseColor.rgb*=.509+1.88*chips;
heightField+=.017*(rockContrast-.27)*(1.-.67*wet);
roughDelta+=.29*(rockContrast-.29);
`

const luster = `
vec3 facingW=normalize(normal);
float fresnelW=pow(max(0.,1.-max(0.,dot(facingW,normalize(vViewPosition)))),2.47);
float keyW=max(0.,dot(facingW,normalize(vec3(-.73,.87,-.27))));
float blueW=max(0.,dot(facingW,normalize(vec3(.76,.36,-.28))));
float turnW=max(0.,dot(facingW,normalize(vec3(.27,.92,.4))));
vec3 coatW=(vec3(1.,.525,.233)*pow(keyW,3.)+vec3(.524,.77,1.)*pow(blueW,3.))*(fresnelW*.95+.12);
outgoingLight=outgoingLight*1.17+diffuseColor.rgb*(.297+.174*turnW)+coatW*(.32+metalnessFactor*.43)*(.41+1.12*wear);
`
const shadow = `
uniform sampler2D uStone;
uniform vec3 leftA,rightA,leftB,rightB,waist,impact;
float contactShadow(vec2 p,vec3 a,vec3 b){
  vec2 t=b.xz-a.xz;
  float f=clamp(dot(p-a.xz,t)/max(.00001,dot(t,t)),-.1,1.);
  vec3 v=mix(a,b,f);
  vec2 d=p-v.xz;
  float h=max(.0,v.y);
  return (exp(-dot(d,d)/pow(.072+h*.44,2.))+.51*exp(-dot(d,d)/pow(.184+h*.61,2.)))*exp(-h*8.);
}
`
const shade = `
float floorMask=(1.-smoothstep(.05,.33,vStone.y));
vec2 g=vStone.xz;
float ao=contactShadow(g,leftA,leftB)+contactShadow(g,rightA,rightB);
ao+=1.09*exp(-dot(g-impact.xz,g-impact.xz)/.029)*exp(-9.*max(0.,impact.y));
vec2 aog=(g-waist.xz)*vec2(1.32,1.92);
ao+=.61*exp(-dot(aog,aog))*exp(-1.5*max(0.,waist.y-.58));
float radius=length(g-vec2(.05,-.21));
float mask=1.-smoothstep(.67,4.11,radius);
float window=cos((g.x+g.y*.67)*3.37+broad.r*.61);
float shadowPage=.72+.28*smoothstep(.1,.32,window);
float dapple=.25+.75*smoothstep(.018,.892,mask+(.15*stone.r-.1));
outgoingLight*=exp(-ao*floorMask*1.26)*dapple*mix(shadowPage,1.,mask*.83);
`

export function weather(material, uniforms, mode = 'metal') {
  const stone = mode === 'stone',
    deck = mode === 'floor'
  const block = deck ? flagstone + marble : stone ? flagstone : worn
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
    #include <project_vertex>
    vRest=position;
    vFacing=normal;
    vStone=(modelMatrix*vec4(transformed,1.)).xyz;`,
      )
    shader.fragmentShader =
      varying +
      noiseGLSL +
      field +
      (deck ? shadow : '') +
      shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + block)
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+roughDelta,.129,.94);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      normal=raisedNormal(-vViewPosition,normal,vec2(dFdx(heightField),dFdy(heightField)));`,
        )
        .replace(
          '#include <opaque_fragment>',
          (deck ? shade : mode === 'armor' ? luster : '') + '\n#include <opaque_fragment>',
        )
  }
  material.customProgramCacheKey = () => mode
  material.needsUpdate = true
  return material
}

export function ageArmor(rig, u) {
  if (rig.skin !== 'warden' || rig.patina === u) return
  for (const [k, mat] of Object.entries(rig.mats)) {
    if (['core', 'string', 'glass'].includes(k)) continue
    weather(mat, u, 'armor')
    if (k === 'silk' || k === 'weave') mat.emissive.setHex(0x8f0901).multiplyScalar(0.82)
    if (k === 'silk' || k === 'weave') mat.emissiveIntensity = 0.46
  }
  rig.patina = u
}
