import {T,lerp} from '../../../src/core.js'
import {finish} from './matter.js'

// Contact history on the original die, so an expanding annulus leaves
// different wear on the centre, the rim and the lower die.
export function tooling(data){
  const tab=data.transfer
  const a=new Float32Array(2*128*4)
  const tex=new T.DataTexture(a,128,2,T.RGBAFormat,T.FloatType)
  tex.magFilter=tex.minFilter=T.NearestFilter
  const gain=[1/32,1/19,1/680,1/19]
  let frame=-1,update=-1
  const delay={value:new T.Vector2(0,0)}
  const heat={value:new T.Vector4()}
  const area={value:tex}
  function tick(s,glow){
    delay.value.set(s.gap,glow.gap.value)
    heat.value.copy(glow.body.value)
    const thermal=s.detached?.thermal
    const stamp=thermal?.version??-1
    if(!tab||s.i===frame&&stamp===update)return
    update=stamp
    frame=s.i
    const i=Math.floor(frame)
    const j=Math.min(i+1,data.tables.transfer.shape[0]-1)
    const w=frame-i,n=a.length
    for(let k=0;k<n;k++)
      a[k]=lerp(tab[n*i+k],tab[n*j+k],w)*gain[k%4]
    if(thermal?.time)for(let side=0;side<2;side++)for(let j=0;j<128;j++)
      a[(side*128+j)*4]+=thermal.atTool(side,.38*j)
    tex.needsUpdate=true
  }
  return {tick,heat,area,delay,dispose(){tex.dispose()}}
}

export function hotDie(stage,head,profile){
  const {m}=stage.rig
  return finish(stage,'hot-die-lap-1-'+head,{
    metal:.951,rough:.297,
    uniforms:{rub:profile.area,thermalBody:profile.heat,clearance:profile.delay,baseTexture:{value:m.lathe.map},cutTexture:{value:m.lathe.roughnessMap}},
    varyings:'varying vec3 blankP,blankN;',
    vertex:'blankP=(modelMatrix*vec4(position,1.)).xyz;blankN=mat3(modelMatrix)*normal;',
    library:`
      uniform vec4 thermalBody;
      uniform vec2 clearance;
      uniform highp sampler2D rub;
      uniform sampler2D baseTexture,cutTexture;
      vec4 pickup(float r){
        float t=clamp(r/.38,.0,126.9999);
        ivec2 i=ivec2(int(t),${head?1:0});
        return mix(texelFetch(rub,i,0),texelFetch(rub,i+ivec2(1,0),0),fract(t));
      }
    `,
    paint:`
      vec3 p=blankP;
      p.y-=${head?'clearance.x':'0.'};
      vec3 axis=normalize(blankN);
      float outer=length(p.xz);
      float into=${head?'1.-smoothstep(.13,.91,p.y)':'smoothstep(11.14,11.88,p.y)'};
      float levelFace=smoothstep(.45,.969,abs(axis.y));
      float edge=mix(p.y,outer,levelFace);
      vec2 a=p.xz*mat2(.783,.622,-.622,.783);
      vec2 grainUV=a/117.+vec2(.1764,.651);
      vec3 patina=texture2D(baseTexture,grainUV).rgb;
      vec3 scratches=texture2D(cutTexture,grainUV).rgb;
      vec2 left=p.zy/103.+vec2(.634,.229),right=p.xy/103.+vec2(.447,.794);
      float crossAxis=axis.z*axis.z;
      vec3 lateral=mix(texture2D(baseTexture,left).rgb,texture2D(baseTexture,right).rgb,crossAxis);
      vec3 stroke=mix(texture2D(cutTexture,left).rgb,texture2D(cutTexture,right).rgb,crossAxis);
      patina=mix(lateral,patina,levelFace);
      scratches=mix(stroke,scratches,levelFace);
      vec4 tool=pickup(outer);
      vec4 fines=grit(vec3(p.xz*.256,edge*6.317));
      vec4 feed=grit(vec3(p.xz*.116,edge*2.698));
      vec4 film=matter(vec3(p.xz,edge)*.141);
      vec4 pad=matter(vec3(p.xz,edge*1.452)*.053);
      float smear=grit(vec3(a*vec2(.379,3.21),p.y*.337)).x;
      float thread=sin(24.11*edge+.4*film.g+.067*fines.z)*(1.-smoothstep(.83,4.93,fwidth(24.11*edge)));
      float lap=(feed.r-.5)*.51+(fines.g-.5)*.72+(smear-.5)*.3+.149*thread;
      float seat=into*smoothstep(32.,123.,tool.y);
      float skid=into*smoothstep(.012,.86,tool.z);
      float gradient=into*smoothstep(225.,506.,tool.x);
      float scoring=seat*smoothstep(.661,.822,smear*.491+film.r*.24+feed.a*.432);
      float stain=smoothstep(.461,.836,.56*pad.b+.317*film.a+.271*feed.z);
      float ash=seat*smoothstep(.562,.846,.274*film.r+.494*feed.b+.341*pad.r+.261*fines.z-.161*skid);
      float edgeTint=smoothstep(.42,.84,.73*gradient+.26*pad.r+.072*film.z);
      vec3 sheet=vec3(.299,.308,.321)+.462*(patina-vec3(.31));
      sheet+=vec3(.103*lap+.047*(film.x-.5)-.052*stain);
      float lip=1.-smoothstep(.0,2.73,p.y);
      sheet*=vec3(1.)-vec3(.231,.299,.32)*lip*(.781+.681*feed.x);
      sheet*=vec3(1.)-vec3(.16,.23,.27)*edgeTint;
      sheet=mix(sheet,vec3(.192,.166,.151),seat*(.07+.4*gradient));
      sheet=mix(sheet,vec3(.048,.045,.042),ash*.693);
      diffuseColor.rgb*=max(vec3(.023),sheet+vec3(.053*scoring));
      surfaceRough=.237+.43*(scratches.g-.32)+.084*lap+.061*stain+.144*ash+.036*edgeTint-.06*skid;
      metalAmount=.927-.213*stain-.307*ash;
      float relief=.011*lap-.025*scoring+.022*ash+.017*(scratches.r-.5)-.012*seat;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,relief);',
    post:`
      vec3 R=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float distanceToWall=max(.0,outer-thermalBody.x);
      float gap=${head?'clearance.y':'.0'};
      float d=length(vec2(distanceToWall,gap));
      float angle=.272+.728*max(.0,-dot(R.xz,normalize(p.xz+vec2(1.e-7))));
      float s=clamp(-dot(p.xz,R.xz)/max(.002,dot(R.xz,R.xz)),0.,226.);
      float height=${head?'-R.y':'R.y'}*s-gap;
      float radius=length(p.xz+s*R.xz);
      float blur=1.42+s*(.19+roughnessFactor*.69);
      float reach=(1.-smoothstep(thermalBody.x-blur,thermalBody.x+blur,radius))*
        smoothstep(-blur,blur,height)*(1.-smoothstep(thermalBody.y-blur,thermalBody.y+blur,height));
      float source=thermalBody.z*exp(-d*.037);
      // Finite glowing wall. The near lip blocks the far side of the
      // reflection. Break up the reflected strip with its local machining.
      float scatter=clamp(.93+lap*.47+(scratches.x-.32)*.413,.41,1.48);
      float glint=exp(-abs(p.y-${head?'0.':'12.'})*.24);
      float size=clamp(thermalBody.y*.061,.49,1.);
      float energy=(.091*stain+.83)*(into*(.134+.91*reach*angle)+.055*glint);
      outgoingLight+=vec3(1.,.147,.016)*scatter*source*energy*size;
    `
  })
}
