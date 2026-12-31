import {T} from '../core.js';

const fragmentShader=`
uniform sampler2D picture;
uniform sampler2D distanceMap;
uniform vec2 pixel;
uniform vec2 clip;
uniform float focus;
uniform float aperture;
uniform float zoomRange;
uniform float light;
uniform float edgeShade;
uniform float occlusion;
uniform float halo;
uniform vec4 plume;
uniform mat4 worldView;
varying vec2 uv0;
float rangeAt(vec2 p) {
  float depth=texture2D(distanceMap,p).x;
  return (clip.x*clip.y)/(clip.y-(clip.y-clip.x)*depth);
}
vec3 at(vec2 p,float d) {return vec3((p*2.-1.)*d*zoomRange*vec2(pixel.y/pixel.x,1.),-d);}
float grain(vec2 coord) {
  return fract(52.98215*fract(dot(coord,vec2(.06711056,.00583715))));
}
const float PHI=2.39996323;
float obscured(vec2 p,float focusDepth,float a){
  vec3 o=at(p,focusDepth);
  vec2 dx=vec2(pixel.x,0.);
  vec2 dy=vec2(0.,pixel.y);
  vec3 r=at(p+dx,rangeAt(p+dx))-o,l=o-at(p-dx,rangeAt(p-dx));
  vec3 t=at(p+dy,rangeAt(p+dy))-o,b=o-at(p-dy,rangeAt(p-dy));
  vec3 normal=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
  float shadow=0.;
  float radius=clamp(22./(2.*zoomRange*focusDepth*pixel.y),14.,136.);
  vec2 stepDir=vec2(cos(a),sin(a));
  mat2 spiral=mat2(-.7373689,.6754903,-.6754903,-.7373689);
  for(int i=0;i<14;i++) {
    float f=(float(i)+.75)/14.;
    vec2 off=stepDir*(1.5+f*f*radius)*pixel;
    vec3 q=at(p+off,rangeAt(p+off))-o;
    float dist2=max(.005,dot(q,q));
    float attenuation=max(0.,1.-dist2/1024.);
    shadow+=max(0.,dot(q,normal)*inversesqrt(dist2)-.11)*attenuation;
    stepDir=spiral*stepDir;
  }
  return clamp(1.-shadow*.112*occlusion,.34,1.);
}
vec3 exposed(vec3 v) {
  // Shoulder and toe for the high contrast of chrome against a dark shop.
  v=max(vec3(0.),v*light-.003);
  float y=dot(v,vec3(.2126,.7152,.0722));
  vec3 mapped=v*(1.81*v+.17)/(v*(1.82*v+.67)+.211);
  vec3 shoulder=v/(.86+y);
  return clamp(mix(mapped,shoulder,.09),0.,1.);
}
// Integrate the angular deflection of distant rays through hot boundary
// air. A column rises over a free end, and turns outwards under the die.
// The field is evaluated in millimetres, so zoom and replays are stable.
float noiseAir(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  float n=dot(i,vec3(1.,57.,113.));
  vec4 b=vec4(0.,1.,57.,58.)+n;
  vec4 k=mix(fract(sin(b)*4231.5),fract(sin(b+113.)*4231.5),f.z);
  return mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y);
}
vec2 bendAir(vec2 p){
  vec3 eye=worldView[3].xyz;
  vec3 ray=mat3(worldView)*at(p,1.);
  float d=rangeAt(p);
  vec3 nearAir=eye+ray*focus;
  float radius=plume.x,h=plume.y,cap=plume.z,t=plume.w;
  float proximity=max(abs(nearAir.y-h*.5-12.)-h*.5,length(nearAir.xz)-radius);
  if(proximity>87.||d<focus-82.)return p;
  vec3 tangent=worldView[0].xyz,vert=worldView[1].xyz;
  vec2 shift=vec2(0.);
  for(int k=0;k<8;k++){
    float a=focus-64.+17.*float(k);
    float fraction=clamp((d-a)/max(d,1.),0.,1.);
    if(fraction<=0.)break;
    vec3 u=eye+ray*a;
    float y=u.y-12.,r=length(u.xz);
    float gap=cap-h-12.;
    float above=smoothstep(h-1.,h+5.,y)*smoothstep(1.,13.,gap);
    float skirt=smoothstep(0.,.14*h,y)*(1.-smoothstep(cap-12.,cap-5.,y));
    float plumeR=max(.0,r-radius);
    float field=mix(exp(-abs(r-radius)*.131),exp(-plumeR*.082-(y-h)*.021),above)*skirt;
    if(field<.023)continue;
    vec3 moving=u*vec3(.127,.072,.127)-vec3(t*1.14,t*15.7,t*.23);
    vec3 z=moving+vec3(2.71,1.5,3.0)*noiseAir(moving*.49);
    vec2 ripple=vec2(noiseAir(z),noiseAir(z*1.79+7.14))-.5;
    vec3 radial=vec3(u.x,0.,u.z)/max(1.,r);
    vec2 bend=vec2(dot(tangent,radial),dot(vert,radial))*.065;
    shift+=field*(ripple+bend)*fraction;
  }
  return p+.00157*shift*vec2(pixel.x/pixel.y,1.)*halo;
}
void main(){
  vec2 p=halo>.001?bendAir(uv0):uv0;
  float center=rangeAt(p);
  float a=grain(gl_FragCoord.xy)*6.28318;
  float dof=abs(center-focus)/max(.1,center)*focus;
  float blur=aperture*smoothstep(65.,635.,dof)*clamp(.001*float(1./pixel.y),.62,1.52);
  float ao=1.;
  if(occlusion>.01&&center<focus+460.)ao=obscured(p,center,a);
  vec3 radiance=texture2D(picture,p).rgb;
  if(blur>.36&&center<clip.y*.95){
    float weight=1.;
    mat2 golden=mat2(-.7373689,.6754903,-.6754903,-.7373689);
    vec2 dir=vec2(cos(a),sin(a));
    for(int i=0;i<16;i++) {
      vec2 q=p+floor(dir*sqrt((float(i)+.5)/16.)*blur+.5)*pixel;
      float depth=rangeAt(q);
      float mixWeight=(depth<center-120. ? 0. : 1.)*smoothstep(.37,.85,abs(depth-focus)/max(1.,abs(center-focus)));
      vec3 sampleColor=texture2D(picture,q).rgb;
      float w=mixWeight*(1.+min(1.1,max(sampleColor.r,max(sampleColor.g,sampleColor.b))*.33));
      radiance+=sampleColor*w;weight+=w;
      dir=golden*dir;
    }
    radiance/=weight;
  }
  if(halo>.001){
    vec3 bloom=vec3(0.);
    vec2 dir=vec2(cos(a),sin(a));
    mat2 ring=mat2(-.7373689,.6754903,-.6754903,-.7373689);
    for(int i=0;i<25;i++){
      float r=(float(i)+.5)/25.;
      vec3 neighbor=texture2D(picture,p+dir*pixel*min(148.,.19/pixel.y)*r*r).rgb;
      float k=max(0.,neighbor.r-1.26-neighbor.b*1.21);
      bloom+=min(7.,k)*vec3(1.,.113,.005)*(1.-r*.59);
      dir=ring*dir;
    }
    radiance+=halo*bloom*.013;
  }
  vec2 v=p-.5;
  float shade=1.-edgeShade*smoothstep(.04,.49,dot(v,v));
  vec3 color=exposed(radiance*ao*shade);
  color*=vec3(.986,1.,1.014);
  color+=vec3(.0018,.0027,.0036)*(1.-smoothstep(0.,.16,dot(color,vec3(.333))));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(a/6.28318-.5)*.013;
}
`;

export class Lens {
  constructor(renderer){
    this.renderer=renderer;
    this.uniforms={picture:{value:null},distanceMap:{value:null},clip:{value:new T.Vector2()},pixel:{value:new T.Vector2()},focus:{value:680},aperture:{value:10},zoomRange:{value:.24},light:{value:.99},edgeShade:{value:.63},occlusion:{value:.91},plume:{value:new T.Vector4()},worldView:{value:new T.Matrix4()},halo:{value:0}};
    this.camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
    const shader=new T.ShaderMaterial({uniforms:this.uniforms,depthTest:false,depthWrite:false,
      vertexShader:'varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader});
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),shader);
    this.quad.frustumCulled=false;
    this.setup(1,1,2);
  }
  setup(w,h,samples){
    if(this.samples!==samples){
      this.buffer?.dispose();
      const half=this.renderer.extensions.has('EXT_color_buffer_float');
      this.buffer=new T.WebGLRenderTarget(w,h,{samples,type:half?T.HalfFloatType:T.UnsignedByteType,depthTexture:new T.DepthTexture(w,h,T.UnsignedIntType)});
      this.samples=samples;
    }
    this.buffer.setSize(w,h);
    this.uniforms.pixel.value.set(1/w,1/h);
    this.uniforms.picture.value=this.buffer.texture;
    this.uniforms.distanceMap.value=this.buffer.depthTexture;
  }
  draw(scene,camera,distance){
    this.uniforms.focus.value=distance;
    this.uniforms.worldView.value.copy(camera.matrixWorld);
    this.uniforms.clip.value.set(camera.near,camera.far);
    this.uniforms.zoomRange.value=Math.tan(camera.fov*Math.PI/360);
    const r=this.renderer;
    r.setRenderTarget(this.buffer);r.render(scene,camera);
    r.setRenderTarget(null);r.render(this.quad,this.camera);
  }
}
