import {contactMaps,contactLight,contactTable,softKey} from './contact.js'
import {bounce} from './bounce.js'
import {machineBed,turning} from './steel.js'
// Compatibility with the pressure rig. Additional optical passes work on linear
// radiance, before display encoding. All coordinates here are in mm.
import {T} from '../../../src/core.js'

export function finishBed(stage){
  stage.mineral={layer:{value:null},tint:{value:new T.Color()},mix:{value:new T.Vector2()}}
  // Blur a reflected streak by the distance *after* reflection. The
  // bottom seam may be fractions of a millimetre above the anvil while
  // the polished piston behind it is a hundred millimetres away.
  const mirror=stage.optics.mirror
  const depth=new T.DepthTexture(mirror.width,mirror.height,T.UnsignedIntType)
  depth.minFilter=depth.magFilter=T.NearestFilter
  depth.generateMipmaps=false
  mirror.depthTexture=depth
  stage.clearance=contactMaps(stage)
  turning(stage)
  const {rig}=stage
  let disk;rig.structure.traverse(o=>{if(o.material?.customProgramCacheKey?.()==='specimen-contact-v1')disk=o})
  if(!disk)throw new Error('Missing steel contact plane')
  const m=disk.material,primary=m.onBeforeCompile
  const cleared=stage.referencePlate={value:0}
  m.color.setRGB(.88,.86,.84)
  m.roughness=1.04;m.metalness=.984;m.bumpScale=.094
  m.onBeforeCompile=(s,renderer)=>{
    primary(s,renderer)
    machineBed(stage,m,s)
    s.uniforms.clearPlate=cleared
    s.uniforms.reflectedDistance={value:depth}
    s.uniforms.mirrorCamera={value:stage.camera.projectionMatrix}
    s.uniforms.shadowInk=stage.clearance.base
    s.fragmentShader='uniform float clearPlate; uniform sampler2D shadowInk; uniform highp sampler2D reflectedDistance; uniform mat4 mirrorCamera;\n'+contactTable+'\n'+s.fragmentShader
      .replace(/for\(int i=0;i<17;i\+\+\)\{[\s\S]*?(?=vec4 ray=specLens)/,'if(clearPlate>.5){centerH=400.;blocking=0.;}else blocking=footprint(plane);\n')
    s.fragmentShader=s.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n'+softKey)
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>','#include <opaque_fragment>\n gl_FragColor.a=.65625;')
    s.fragmentShader=s.fragmentShader.replace(
      /float blur=clamp\(roughnessFactor[\s\S]*?outgoingLight\*=max\([^;]*;/,
      `vec2 res=vec2(textureSize(reflected,0));
       vec2 uvWarp=vec2(dFdx(roughnessFactor),dFdy(roughnessFactor))*.012;
       float depthEye=2.*texture2D(reflectedDistance,tex).x-1.;
       float dist=mirrorCamera[3][2]/min(-.0001,depthEye+mirrorCamera[2][2]);
       float after=clamp(dist-ray.w,0.,176.);
       float footprintPx=.5*mirrorCamera[1][1]*res.y/max(dist,10.);
       float slope=roughnessFactor*roughnessFactor;
       float cone=footprintPx*slope*(1.05+.58*fres);
       float blur=clamp(log2(1.67+cone*after*1.95),.61,5.78);
       // A broad lobe is visible even on the ground face near the
       // contact. Keep its radius continuous at reflected silhouettes.
       float outer=max(blur,4.98+1.3*(roughnessFactor-.282));
       vec2 uv=tex+uvWarp*(.35+.65*smoothstep(0.,18.,after));
       vec3 ref=clearPlate>.5?vec3(0.):mix(
         textureLod(reflected,uv,blur).rgb,textureLod(reflected,uv,outer).rgb,.31);
       float coat=mirrorAmount*clamp(.541+fres*.48-roughnessFactor*.664,0.,1.);
       vec3 reflection=ref*max(.21+diffuseColor.rgb*1.848,vec3(.22))*vec3(1.062,1.027,1.);
       vec3 steel=outgoingLight*.615;
       float glare=dot(steel,vec3(.219,.686,.095));
       steel/=1.+.821*max(0.,glare-.292);
       float keyShadow=clearPlate>.5?.0:areaShade();
       steel*=vec3(1.073,1.057,1.038)-keyShadow*vec3(.303,.299,.276);
       float nearDie=1.-smoothstep(.02,78.,centerH);
       outgoingLight=mix(steel,reflection,coat*mix(.923,1.088,nearDie));
       // A thin receiver still returns light from the edges of the die
       // and the rough, freshly torn material. Keep detail at the seam.
       float trapped=smoothstep(.73,1.096,blocking);
       outgoingLight*=max(.117,1.-.971*blocking);
       outgoingLight+=trapped*vec3(.0099,.00817,.00667);`)
  }
  m.customProgramCacheKey=()=> 'brushed-table-6'
}

export function coatShadows(stage,subject){
  const {rig}=stage
  const shape=new T.Vector4(subject.headX||0,0,subject.headZ||0,subject.headRadius||116)
  const seen=new Set()
  rig.piece.traverse(o=>{
    if(!o.isMesh)return
    const mats=Array.isArray(o.material)?o.material:[o.material]
    for(const mat of mats){
      if(seen.has(mat)||rig.shared.has(mat)||!mat.isMeshStandardMaterial||mat.userData.noOcclusion)continue
      seen.add(mat)
      const before=mat.onBeforeCompile,program=mat.customProgramCacheKey()
      mat.onBeforeCompile=(s,r)=>{
        before.call(mat,s,r)
        s.uniforms.punch={value:shape}
        s.uniforms.steelShadow=stage.clearance.pad
        // Zero-area cut faces can be referenced by a secondary pass on
        // the exposed side of an opening. Keep the HDR mirror finite.
        s.vertexShader=s.vertexShader.replace('#include <normal_vertex>',`
          #ifndef FLAT_SHADED
            if(!(dot(transformedNormal,transformedNormal)>1.e-24))transformedNormal=vec3(0.,0.,1.);
          #endif
          #include <normal_vertex>
        `)
        s.vertexShader='varying vec3 pressPos;\n'+s.vertexShader.replace('#include <project_vertex>',`
          #include <project_vertex>
          vec4 mechanical=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            mechanical=instanceMatrix*mechanical;
          #endif
          pressPos=(modelMatrix*mechanical).xyz;
        `)
        s.fragmentShader='varying vec3 pressPos; uniform vec4 punch;uniform sampler2D steelShadow;\n'+contactLight+'\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
          {
          vec3 direction=(vec4(normal,0.)*viewMatrix).xyz;
          float up=direction.y;
          float above=shelter(pressPos,direction);
          float below=exp(-max(0.,pressPos.y)/9.);
          float shadow=above*clamp(.427+.54*up,.052,.917)+below*clamp(.293-.42*up,.038,.77);
          outgoingLight=mix(totalEmissiveRadiance,outgoingLight,clamp(1.-shadow,.073,1.));
          }
          #include <opaque_fragment>
        `)
      }
      mat.customProgramCacheKey=()=> 'pressocclusion/'+program
      mat.needsUpdate=true
    }
  })
  return shape
}

export function calibrate(stage){
  const {lens}=stage
  const shader=lens.quad.material
  shader.uniforms.dofScale={value:1}
  shader.uniforms.toneMappingExposure={value:1}
  shader.uniforms.noisePhase={value:0}
  shader.fragmentShader=`
    #include <tonemapping_pars_fragment>
    uniform float dofScale;
    uniform float noisePhase;
  `+shader.fragmentShader
   .replace('float a=grain(gl_FragCoord.xy)','float a=grain(gl_FragCoord.xy+noisePhase)')
   .replace('vec3 exposed(vec3 v)', 'vec3 original(vec3 v)')
   .replace('vec3 color=exposed(radiance*ao*shade);',`
     vec3 scene=max(vec3(0.),radiance*ao*shade*light-.0029);
     vec3 soft=AgXToneMapping(scene*1.24);
     soft=pow(soft,vec3(1.19))*1.125;
     float lum=dot(soft,vec3(.2126,.7152,.0722));
     soft=mix(vec3(lum),soft,1.12);
     vec3 color=mix(original(radiance*ao*shade),soft,.65);
   `)
   .replace(/float blur=aperture\*smoothstep[^;]*;/,`
     float blur=min(aperture,dof*dofScale);
   `)
   .replace('if(blur>.36&&center<clip.y*.95)','if(blur>.41&&center<clip.y*.994)')
   .replace('for(int i=0;i<16;i++) {','for(int i=0;i<27;i++) {')
   .replace('floor(dir*sqrt((float(i)+.5)/16.)*blur+.5)','dir*sqrt((float(i)+.5)/27.)*blur')
   .replace('depth<center-120.', 'depth<center-max(26.,abs(center-focus)*.29)')
   .replace('smoothstep(.37,.85,abs(depth-focus)/max(1.,abs(center-focus)))','smoothstep(.05,.72,abs(depth-focus)/max(1.,abs(center-focus)))')
   .replace('color*=vec3(.986,1.,1.014);','color*=vec3(1.,.987,.976);')
   .replace('-.5)*.013;', '-.5)*.018;')
  bounce(lens)
  shader.needsUpdate=true
  finishBed(stage)
}
