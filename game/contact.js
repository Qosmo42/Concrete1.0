// Screen-space contact shadows. Keep the loaded GLB free of application-specific extensions.
// One depth resolve, a half-size gather and a depth-aware reconstruction.
// On older GPUs or the fast preset the original direct pass remains available.
function contactRendering(T,renderer,scene,camera) {
 let dest=null,shade=null,width=0,height=0;
 const orth=new T.OrthographicCamera(-1,1,1,-1,0,1),stage=new T.Scene();
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial());
 quad.frustumCulled=false;stage.add(quad);
 const dims=new T.Vector2();
 const u={tDepth:{value:null},tColor:{value:null},tAO:{value:null},size:{value:new T.Vector2()},
   clipRange:{value:new T.Vector2()},camUV:{value:new T.Vector2()},intensity:{value:1}};
 function shader(code){
  return new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,toneMapped:false,
   vertexShader:'varying vec2 fUV; void main(){ fUV=uv; gl_Position=vec4(position.xy,0.,1.); }',
   fragmentShader:`varying vec2 fUV;
    uniform sampler2D tDepth,tColor,tAO;
    uniform vec2 size,clipRange,camUV;
    uniform float intensity;
    float zD(vec2 uv){
     // The depth target has no mipmaps. A fixed level also works inside the per-pixel sampling loop.
     float t=textureLod(tDepth,uv,0.).x;
     return clipRange.x/(1.-t*(1.-clipRange.x/clipRange.y));
    }
    vec3 pt(vec2 uv){
     float d=zD(uv);return vec3((2.*uv-1.)*camUV,-1.)*d;
    }
    `+code
  });
 }
 const gather=shader(`
   vec3 orthogonal(vec3 x,vec2 ip,vec2 p){
    vec3 a=pt(p+ip)-x,b=x-pt(p-ip);
    return abs(a.z)<abs(b.z)?a:b;
   }
   void main(){
    vec2 p=(floor(fUV*size)+.5)/size;
    vec3 x=pt(p);float Z=-x.z;
    if(Z>110.){gl_FragColor=vec4(1.,0.,0.,1.);return;}
    vec2 t=1./size;
    vec3 dx=orthogonal(x,vec2(t.x,0.),p);
    vec3 dy=orthogonal(x,vec2(0.,t.y),p);
    vec3 n=normalize(cross(dx,dy));
    float radius=clamp(.49+.034*Z,.505,1.976);
    float px=clamp(radius*size.y*.5/camUV.y/Z,3.,173.);
    float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float phase=6.283185*noise;
    vec2 a=vec2(cos(phase),sin(phase));
    float occ=0.;
    for(int j=0;j<16;j++){
     float k=(float(j)+.86)/16.;
     vec2 r=a*(1.52+px*k*k);
     vec3 q=pt(p+t*floor(r+.5))-x;
     float d2=dot(q,q);
     float w=max(1.-d2/(radius*radius),0.);
     float delta=max(0.,(dot(n,q)-.008-.00054*Z)*inversesqrt(max(d2,.00001))-.041);
     occ+=w*delta;
     a=mat2(-.73737,.67549,-.67549,-.73737)*a;
    }
    float ao=clamp(1.-occ*(intensity/16.)*(1.-smoothstep(54.,105.,Z)),.336,1.);
    gl_FragColor=vec4(ao,0.,0.,1.);
   }
 `);
 const finish=shader(`
   void main(){
    vec4 c=texture2D(tColor,fUV);
    float Z=zD(fUV);
    if(Z<110.) {
     vec2 grid=ceil(size*.5);
     vec2 pq=(floor(fUV*grid)+.5)/grid;
     float total=0.,sum=0.;
     for(int j=-1;j<=1;j++){
      for(int i=-1;i<=1;i++){
       vec2 v=pq+vec2(float(i),float(j))/grid;
       vec2 dv=(v-fUV)*grid;
       float d=abs(zD((floor(v*size)+.5)/size)-Z);
       float g=exp(-1.28*dot(dv,dv)-d/(.018+.0037*Z));
       total+=g;sum+=textureLod(tAO,v,0.).r*g;
      }
     }
     float ao=(sum+.003)/(total+.003);
     c.rgb*=mix(vec3(.08,.10,.14),vec3(1.),ao);
    }
    gl_FragColor=c;
    #include <colorspace_fragment>
   }
 `);
 function createTargets(){
  renderer.getDrawingBufferSize(dims);
  const w=dims.x,h=dims.y;
  if(w===width&&h===height)return;
  if(dest){dest.dispose();shade.dispose()}
  width=w;height=h;
  const depth=new T.DepthTexture(w,h,T.UnsignedIntType);
  depth.minFilter=depth.magFilter=T.NearestFilter;
  dest=new T.WebGLRenderTarget(w,h,{samples:Math.min(4,renderer.capabilities.maxSamples),depthBuffer:true,depthTexture:depth,colorSpace:T.SRGBColorSpace});
  shade=new T.WebGLRenderTarget(Math.ceil(w/2),Math.ceil(h/2),{depthBuffer:false});
  u.size.value.set(w,h);u.tDepth.value=depth;u.tColor.value=dest.texture;u.tAO.value=shade.texture;
 }
 return function draw(enabled,indoor=false){
  if(!enabled||!renderer.capabilities.isWebGL2||camera.position.y>115||!width&&renderer.capabilities.maxTextures<12){
   renderer.render(scene,camera);return;
  }
  createTargets();
  u.clipRange.value.set(camera.near,camera.far);
  u.camUV.value.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5]);
  u.intensity.value=indoor?1.89:1.66;
  renderer.setRenderTarget(dest);renderer.render(scene,camera);
  quad.material=gather;renderer.setRenderTarget(shade);renderer.render(stage,orth);
  quad.material=finish;renderer.setRenderTarget(null);renderer.render(stage,orth);
 };
}
function teachingGlass(material) {
 if(material.userData.isWindow)return;
 material.userData.isWindow=true;
 material.onBeforeCompile=function(code){
  code.fragmentShader=code.fragmentShader.replace('#include <opaque_fragment>',`
    // Window panels follow a common direction, with front faces pointing inside.
    float cosine=abs(dot(normal,normalize(vViewPosition)));
    float fresnel=pow(1.-cosine,3.);
    if(!gl_FrontFacing){
     float horizon=clamp(.47+inverseTransformDirection(normalize(vViewPosition),viewMatrix).y*1.62,0.,1.);
     vec3 skyTint=mix(vec3(.071,.216,.39),vec3(.146,.22,.264),horizon);
     outgoingLight=mix(.75*outgoingLight,skyTint,.69);
     diffuseColor.a=clamp(.691+.27*fresnel,.54,.973);
    }else{diffuseColor.a=.141+.21*fresnel;}
    #include <opaque_fragment>
  `);
 };
}
