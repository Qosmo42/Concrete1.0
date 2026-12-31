import {T,ringLabel,TAU} from '../../../src/core.js'
import {finish} from '../subjects/matter.js'
// First pigment, mixture and a local time curve in three adjacent UV regions.
export const waxGLSL=`
  vec4 rubWax(sampler2D field,vec2 uv,float age){
    vec2 q=vec2(uv.x/3.,uv.y);
    vec4 a=texture2D(field,q);
    vec4 b=texture2D(field,q+vec2(1./3.,0.));
    vec4 stamp=texture2D(field,q+vec2(2./3.,0.));
    float birth=smoothstep(stamp.x,stamp.y+.012,age);
    float age2=smoothstep(max(stamp.x,stamp.y-.019),stamp.z+.028,age);
    vec3 pigment=mix(a.rgb*a.rgb,b.rgb*b.rgb,clamp(.61*birth+.39*age2,0.,1.));
    float depth=a.a*mix(.68*birth,1.,age2);
    return vec4(pigment,depth);
  }
`
function texture(data,key){
  const [h,w]=data.tables[key].shape
  const tex=new T.DataTexture(data[key],w,h,T.RGBAFormat,T.UnsignedByteType)
  tex.generateMipmaps=true;tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.anisotropy=4;tex.needsUpdate=true
  return tex
}
export function pigmentTransfer(stage,data,rotor){
  if(!data.bed)return {tick(){},dispose(){}}
  const film=texture(data,'bed'),uptake={value:0}
  const rim=data.rim&&rotor?texture(data,'rim'):null
  if(rim){
    const skin=finish(stage,'rotary-wax',{
      rough:.351,options:{transparent:true,depthWrite:false,opacity:.924,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1},
      uniforms:{sleeve:{value:rim},waxAge:uptake},
      varyings:'varying vec3 headUV;',vertex:'headUV=position;',
      library:'uniform sampler2D sleeve;uniform float waxAge;'+waxGLSL,
      paint:`
        vec2 uv=vec2(.5+.15915494309*atan(headUV.x,headUV.z),headUV.y/21.63+.5);
        vec4 deposit=rubWax(sleeve,uv,waxAge);
        vec4 q=grit(headUV*vec3(1.34,7.21,1.35));
        float ridges=grit(headUV*vec3(.761,14.678,.753)).r;
        float film=clamp((.091+1.451*q.b+.32*ridges)*deposit.a,0.,1.);
        if(film<.023)discard;
        diffuseColor.a*=film*.852;
        diffuseColor.rgb*=deposit.rgb*(.862+.29*q.r);
        surfaceRough=.262+.173*ridges+.113*q.b;
      `,
      normals:'normal=perturbHeight(-vViewPosition,normal,film*(.046*ridges+.031*q.b));'
    })
    const o=ringLabel(rotor,data.meta.die+.056,10.815,21.63,skin,TAU,0,384)
    o.castShadow=false
  }
  stage.mineral.layer.value=film
  const end=data.clock[data.clock.length-4]
  return {
    tick(t){
      uptake.value=t/end
      stage.mineral.mix.value.set(-2,uptake.value)
    },
    dispose(){
      stage.mineral.layer.value=null;stage.mineral.mix.value.set(0,0)
      film.dispose();rim?.dispose()
    }
  }
}
