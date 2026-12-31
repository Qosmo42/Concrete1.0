import {T} from '../../../src/core.js'
// Gather incident radiance in millimetres, in camera space before the
// photographic response. The opaque alpha channel distinguishes the steel
// tooling from matte specimens and the separately reflected lower table.
const transfer=`
vec3 incoming=vec3(.0),orientation=vec3(.0,.0,1.);
vec3 nudge(vec3 light){
  float y=dot(light,vec3(.2126,.7152,.0722));
  return light/(1.+max(.0,y-.65)*.72);
}
float obscured(vec2 p,float focusDepth,float a){
  vec3 o=at(p,focusDepth);
  vec2 dx=vec2(pixel.x,0.);
  vec2 dy=vec2(0.,pixel.y);
  vec3 r=at(p+dx,rangeAt(p+dx))-o,l=o-at(p-dx,rangeAt(p-dx));
  vec3 t=at(p+dy,rangeAt(p+dy))-o,b=o-at(p-dy,rangeAt(p-dy));
  vec3 normal=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
  orientation=normal;
  vec3 ray=normalize(o),exitRay=reflect(ray,normal);
  vec4 current=texture2D(picture,p);
  float receiver=1.-smoothstep(.055,.205,abs(current.a-.3125));
  float floorMat=1.-smoothstep(.041,.164,abs(current.a-.65625));
  float radius=clamp((21.+19.*receiver)/(2.*zoomRange*focusDepth*pixel.y),12.,181.);
  vec2 stepDir=vec2(cos(a),sin(a));
  mat2 spiral=mat2(-.7373689,.6754903,-.6754903,-.7373689);
  float shadow=0.;
  vec3 bleed=vec3(.0),rad=vec3(.0);
  float transmitted=0.,metalWeight=0.;
  for(int i=0;i<44;i++){
    float f=(float(i)+.29)/44.;
    vec2 uv=p+stepDir*(1.016+f*f*radius)*pixel;
    vec3 q=at(uv,rangeAt(uv))-o;
    float inv=inversesqrt(max(.0004,dot(q,q)));
    vec3 d=q*inv;
    float incidence=dot(d,normal);
    float cosine=max(.0,(incidence-.077));
    float mm=1./inv;
    float fade=1.-smoothstep(7.,36.,mm);
    float margin=smoothstep(.0,.025,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
    float ao=cosine*margin*fade;
    shadow+=ao;
    if(cosine>.001&&mm<54.){
      vec4 other=texture2D(picture,uv);
      vec3 c=nudge(other.rgb);
      float area=margin*cosine*(1.-smoothstep(13.,54.,mm));
      float tint=smoothstep(.016,.052,max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)));
      float sterile=1.-smoothstep(.13,.31,abs(other.a-.3125));
      float alignment=clamp(dot(exitRay,d),.0,1.);
      float lobes=alignment*alignment;
      lobes*=lobes;
      float weight=area*(.43+.87*tint)*(1.-.62*sterile);
      float front=max(dot(-ray,d),.0);
      weight*=.53+.47*front;
      transmitted+=weight;
      bleed+=c*weight;
      float spec=margin*(lobes*lobes+.34*lobes)*smoothstep(.002,.239,cosine)*(1.-smoothstep(26.,57.,mm));
      metalWeight+=spec;
      rad+=spec*c;
    }
    stepDir=spiral*stepDir;
  }
  float diffuse=max(.0,1.-receiver-floorMat);
  bleed*=.5454;rad*=.5454;
  metalWeight*=.5454;transmitted*=.5454;
  float ambient=clamp(1.-shadow*.04676*occlusion,.25,1.);
  vec3 reflectance=current.rgb/(current.rgb+.215);
  incoming=bleed*(.014*reflectance*diffuse+.0063*floorMat+.087*receiver)/(1.+.077*transmitted);
  incoming+=receiver*(rad-current.rgb*metalWeight*.64)*.343/(1.2+.823*metalWeight);
  return ambient;
}
`
const filter=`
uniform sampler2D spillLight;
uniform sampler2D spillInfo;
uniform vec2 spillSize;
vec3 incoming=vec3(0.);
float obscured(vec2 p,float depth,float phase){
  vec3 o=at(p,depth);
  vec2 dx=vec2(pixel.x,0.);
  vec2 dy=vec2(0.,pixel.y);
  vec3 r=at(p+dx,rangeAt(p+dx))-o,l=o-at(p-dx,rangeAt(p-dx));
  vec3 t=at(p+dy,rangeAt(p+dy))-o,b=o-at(p-dy,rangeAt(p-dy));
  vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
  vec2 cell=floor(p*spillSize);
  float slope=1./max(.15,n.z);
  float tolerance=.29+2.55*slope*zoomRange*depth*pixel.y;
  vec4 accum=vec4(.0);
  float weight=.023;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){
    if(i*i+j*j>5)continue;
    vec2 uv=(cell+vec2(float(i),float(j))+.5)/spillSize;
    vec4 info=texture2D(spillInfo,uv);
    float diff=abs(depth-info.a);
    float orientation=clamp(dot(n,info.rgb),.0,1.);
    vec2 ofs=(p-uv)*spillSize;
    float spatial=dot(ofs,ofs);
    float w=orientation*orientation*orientation*exp2(-spatial*.347-diff/tolerance);
    vec4 irradiance=texture2D(spillLight,uv);
    accum+=irradiance*w;
    weight+=w;
  }
  incoming=accum.rgb/weight;
  return 1.-clamp(accum.a/weight,.0,.81);
}
`
export function bounce(lens){
  const shader=lens.quad.material
  const {uniforms:u,renderer:r}=lens
  const half=r.extensions.has('EXT_color_buffer_float')
  const pre=shader.fragmentShader
  const code=half?filter:transfer
  shader.fragmentShader=pre.replace(/float obscured\([\s\S]*?(?=vec3 original\()/,code)
    .replace('radiance*ao*shade*light','(radiance*ao+incoming)*shade*light')
    .replace('original(radiance*ao*shade)','original((radiance*ao+incoming)*shade)')
  if(!shader.fragmentShader.includes('incoming='))throw Error('Lighting calibration')
  if(!half)return
  const light=new T.WebGLRenderTarget(1,1,{count:2,depthBuffer:false,
    type:T.HalfFloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter})
  const lib=pre.slice(pre.indexOf('uniform sampler2D picture;'),pre.indexOf('float obscured('))
  const gather=new T.ShaderMaterial({
    glslVersion:T.GLSL3,uniforms:u,depthTest:false,depthWrite:false,
    vertexShader:'out vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform float noisePhase;
      layout(location=0) out vec4 flux;
      layout(location=1) out vec4 info;
      ${lib.replace('varying vec2 uv0;','in vec2 uv0;')}
      ${transfer}
      void main(){
        vec2 snap=(floor(uv0/pixel)+.5)*pixel;
        float depth=rangeAt(snap);
        float ao=1.;
        if(occlusion>.01&&depth<focus+470.){
          float phase=grain(gl_FragCoord.xy+noisePhase)*6.283185;
          ao=obscured(snap,depth,phase);
        }
        flux=vec4(incoming,1.-ao);
        info=vec4(orientation,depth);
      }`
  })
  const pass=new T.Mesh(lens.quad.geometry,gather);pass.frustumCulled=false
  u.spillSize={value:new T.Vector2(1,1)}
  u.spillLight={value:light.textures[0]};u.spillInfo={value:light.textures[1]}
  // Unresolved water and the opaque rig go through the same lighting path.
  // The gather runs at half resolution. Reject opposite normals and depth
  // jumps when reconstructing the final radiance at the native film size.
  lens.draw=function(scene,camera,distance){
    const {buffer}=lens
    u.focus.value=distance
    u.worldView.value.copy(camera.matrixWorld)
    u.clip.value.set(camera.near,camera.far)
    u.zoomRange.value=Math.tan(camera.fov*Math.PI/360)
    r.setRenderTarget(buffer);r.render(scene,camera)
    const factor=buffer.width*buffer.height<=1120000?.625:.5
    const width=Math.ceil(buffer.width*factor),height=Math.ceil(buffer.height*factor)
    u.spillSize.value.set(width,height)
    light.setSize(width,height)
    r.setRenderTarget(light);r.render(pass,lens.camera)
    if(lens.film?.exposing)lens.film.resolve()
    else{r.setRenderTarget(null);r.render(lens.quad,lens.camera)}
  }
}
