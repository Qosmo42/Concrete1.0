import {T,clamp} from '../../../src/core.js'
import {volume} from '../subjects/matter.js'

// Integrate extinction in world space up to the first opaque surface. No
// billboard follows the orbit. Sampling starts at the near side of an
// expanding ellipsoid, so tool and debris can occlude the powder partially.
const lib=`
  uniform highp sampler3D dustPattern;
  uniform vec4 emission;
  uniform vec2 plumeCenter;
  uniform vec4 cloudScale;
  uniform vec3 mineralColor;
  vec3 suspendedDust(vec2 uv,float limit,vec3 image,float phase){
    if(emission.x<.001)return image;
    vec3 eye=worldView[3].xyz;
    vec3 ray=mat3(worldView)*at(uv,1.);
    vec3 center=vec3(plumeCenter.x,emission.z,plumeCenter.y);
    vec3 bounds=cloudScale.xyz;
    vec3 p=(eye-center)/bounds,dir=ray/bounds;
    float a=dot(dir,dir),b=dot(dir,p),c=dot(p,p)-1.;
    float delta=b*b-a*c;
    if(delta<.0)return image;
    float h=sqrt(delta);
    float front=max(clip.x,(-b-h)/a);
    float back=min(limit,(-b+h)/a);
    if(front>=back)return image;
    float stepSize=(back-front)/15.;
    float optical=.0;
    float t=emission.y;
    float rise=.0;
    for(int i=0;i<15;i++){
      float q=front+(float(i)+.5+.724*phase)*stepSize;
      vec3 atPoint=eye+q*ray;
      vec3 v=(atPoint-center)/bounds;
      if(atPoint.y<.01||atPoint.y>emission.w+7.)continue;
      float d=dot(v,v);
      float rim=length(v.xz);
      float skirt=smoothstep(.06,.48,rim);
      float cloud=(1.-smoothstep(.146,.98,d))*(.359+.641*skirt);
      if(cloud<.001)continue;
      vec3 flow=v*(.142+.079*cloudScale.w)+vec3(.116,.382,.237);
      flow.y-=t*.067;flow.x-=.032*t;
      vec4 wind=textureLod(dustPattern,flow*.52,.0);
      vec4 curls=textureLod(dustPattern,flow+(wind.xyz-.5)*.05,.0);
      float raw=.55*wind.x+.29*curls.y+.16*wind.w;
      float falloff=smoothstep(.14,.983,raw);
      float scale=cloud*falloff*(.42+.824*curls.x);
      scale*=smoothstep(.0,7.,atPoint.y);
      optical+=scale;
      rise+=scale*clamp(atPoint.y/bounds.y,.0,1.35);
    }
    float coverage=1.-exp(-optical*length(ray)*stepSize*emission.x);
    vec3 tint=mineralColor*(.76+.34*rise/max(.0001,optical));
    return mix(image,tint,coverage);
  }
`
export function powder(stage,albedo){
  const {lens}=stage,shader=lens.quad.material
  const u=shader.uniforms
  if(!u.emission){
    u.plumeCenter={value:new T.Vector2()}
    Object.assign(u,{dustPattern:{value:volume(stage)},mineralColor:{value:new T.Color()},emission:{value:new T.Vector4(0,0,0,0)},cloudScale:{value:new T.Vector4()}})
    shader.fragmentShader=shader.fragmentShader.replace('void main(){',lib+'\nvoid main(){')
      .replace('vec2 v=p-.5;',`
        radiance=suspendedDust(p,center,radiance,fract(a*1.1997)-.5);
        vec2 v=p-.5;
      `)
    shader.needsUpdate=true
  }
  u.mineralColor.value.set(albedo)
  return {
    at(t,gap,dx,dy,dz,H,density,length=.54,x=0,z=0){
      if(t<0||t>length*5.){u.emission.value.x=0;return}
      const rise=1-Math.exp(-t*7./length)
      const spread=1-Math.exp(-t*2./length)
      const haze=density*rise*Math.exp(-t/length)
      u.emission.value.set(haze,t,Math.max(4.,H+growth(t,length)),gap)
      u.plumeCenter.value.set(x,z)
      u.cloudScale.value.set(dx*(1.+.68*spread),dy*(.82+.521*spread),dz*(1.+1.27*spread),spread)
    },
    dispose(){u.emission.value.x=0}
  }
}
function growth(t,d){return 4.12*Math.sin(3.*clamp(t/d))-.512*t*t}
