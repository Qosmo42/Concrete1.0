import * as T from 'three'

const vertexShader = `
varying vec2 st;
void main(){
 st=uv;
 gl_Position=vec4(position.xy,0.,1.);
}`
const reduce = `
varying vec2 st;
uniform sampler2D image;
uniform vec2 px;
uniform float knee;
vec3 fetch(vec2 pos){
 vec3 c=texture2D(image,pos).rgb;
 float l=max(max(c.x,c.y),c.z);
 return min(c,vec3(17.))*smoothstep(knee*.45-.005,knee*1.65+.001,l);
}
void main(){
 vec2 d=px*1.27;
 vec3 a=fetch(st)*4.;
 a+=fetch(st+vec2(d.x,0.))*2.;
 a+=fetch(st-vec2(d.x,0.))*2.;
 a+=fetch(st+vec2(0.,d.y))*2.;
 a+=fetch(st-vec2(0.,d.y))*2.;
 a+=fetch(st+d)+fetch(st-d);
 d.x=-d.x;
 a+=fetch(st+d)+fetch(st-d);
 gl_FragColor=vec4(a*.0625,1.);
}`

const grade = `
varying vec2 st;
uniform sampler2D image,depthMap,h0,h1,h2,h3,h4,h5;
uniform vec2 px;
uniform float glow,exposure,nearZ,farZ,occlusion;
uniform mat4 invProj;
vec3 view(vec2 p){
 vec4 v=invProj*vec4(p*2.-1.,texture2D(depthMap,p).r*2.-1.,1.);
 return v.xyz/v.w;
}
float contact(vec3 p,float r){
 vec3 dx=dFdx(p),dy=dFdy(p);
 vec3 n=normalize(cross(dx,dy));
 if(r<.0001||dot(n,n)<.5)return 1.;
 float v=0.;
 float a=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
 vec2 p0=vec2(cos(a),sin(a));
 mat2 turn=mat2(-.737368,.67549,-.67549,-.737368);
 float width=clamp(.26/(max(.4,-p.z)*invProj[1][1]),.013,.145);
 for(int j=0;j<13;j++){
  float t=(float(j)+.87)/13.;
  vec3 d=view(st+vec2(px.x/px.y,1.)*p0*width*t*.54)-p;
  float h=length(d);
  float g=dot(n,d)/max(.00001,h)-.061;
  v+=(1.-smoothstep(.048,.36,h))*max(g,0.);
  p0=turn*p0;
 }
 return max(.27,1.-r*v*.137);
}
vec3 tone(vec3 x){
 x=max(vec3(0.),x);
 vec3 a=x*(x+.0245786)-.000090537;
 vec3 b=x*(.983729*x+.432951)+.238081;
 return clamp(a/b,0.,1.);
}
vec3 film(vec3 c){
 const mat3 IN=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);
 const mat3 OUT=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
 return clamp(OUT*tone(IN*c),0.,1.);
}
void main(){
 vec2 t=st;
 vec3 src=texture2D(image,t).rgb;
 vec3 m=texture2D(image,t+vec2(px.x,0.)).rgb+texture2D(image,t-vec2(px.x,0.)).rgb;
 m+=texture2D(image,t+vec2(0.,px.y)).rgb+texture2D(image,t-vec2(0.,px.y)).rgb;
 vec3 p=view(t);
 float ao=contact(p,occlusion);
 float bright=max(max(src.r,src.g),src.b);
 src*=mix(ao,1.,smoothstep(.54,1.8,bright));
 src+=clamp((src-m*.25)*.179,-src*.096,src*.12);
 vec3 bloom=.092*texture2D(h0,t).rgb+.153*texture2D(h1,t).rgb+.212*texture2D(h2,t).rgb+.278*texture2D(h3,t).rgb+.324*texture2D(h4,t).rgb+.302*texture2D(h5,t).rgb;
 vec3 c=src+bloom*glow;
 vec2 d=(t-.5)*vec2(1.77,1.59);
 float fall=max(.27,1.-.59*dot(d,d));
 c*=fall*exposure;
 c=film(c);
 float y=dot(c,vec3(.213,.715,.072));
 c=mix(vec3(y),c,1.043);
 c=pow(max(vec3(.00026),c),vec3(.468,.462,.455));
 c+=vec3(.009,.011,.015);
 c+=.016*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5);
 gl_FragColor=vec4(c,1.);
}`

export function finishPass(renderer, { samples = 4 } = {}) {
  const supported = renderer.extensions.has('EXT_color_buffer_float')
  const type = supported ? T.HalfFloatType : T.UnsignedByteType
  const main = new T.WebGLRenderTarget(2, 2, {
    type,
    samples: Math.min(renderer.capabilities.maxSamples, samples),
    depthTexture: new T.DepthTexture(2, 2, T.UnsignedIntType),
  })
  const mips = Array.from(
    { length: 6 },
    () => new T.WebGLRenderTarget(2, 2, { type, depthBuffer: false }),
  )
  const screen = new T.OrthographicCamera(),
    quad = new T.Mesh(new T.PlaneGeometry(2, 2))
  quad.material.dispose()
  quad.frustumCulled = false
  function material(fragmentShader, map) {
    const uniforms = Object.fromEntries(Object.entries(map).map(([k, value]) => [k, { value }]))
    return new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
  }
  const blur = material(reduce, { px: new T.Vector2(), image: null, knee: 0.71 })
  const gradePass = material(grade, {
    px: new T.Vector2(),
    image: main.texture,
    depthMap: main.depthTexture,
    glow: 0.618,
    exposure: 1.22,
    nearZ: 0.12,
    farZ: 42,
    invProj: null,
    occlusion: 0.89,
    ...Object.fromEntries(mips.map((a, i) => ['h' + i, a.texture])),
  })
  const settings = gradePass.uniforms
  function resize(w, h) {
    if (w === main.width && h === main.height) return
    main.setSize(w, h)
    mips.forEach((d, i) => d.setSize(Math.ceil(w / (2 << i)), Math.ceil(h / (2 << i))))
    settings.px.value.set(1 / w, 1 / h)
  }
  function render(scene, camera, dst = null) {
    resize(renderer.domElement.width, renderer.domElement.height)
    renderer.setRenderTarget(main)
    renderer.render(scene, camera)
    let previous = main
    for (const mip of mips) {
      blur.uniforms.image.value = previous.texture
      blur.uniforms.knee.value = main === previous ? (supported ? 1.09 : 0.58) : 0
      blur.uniforms.px.value.set(1 / previous.width, 1 / previous.height)
      renderer.setRenderTarget(mip)
      quad.material = blur
      renderer.render(quad, screen)
      previous = mip
    }
    settings.nearZ.value = camera.near
    settings.farZ.value = camera.far
    settings.invProj.value = camera.projectionMatrixInverse
    quad.material = gradePass
    renderer.setRenderTarget(dst)
    renderer.render(quad, screen)
  }
  function dispose() {
    quad.geometry.dispose()
    blur.dispose()
    gradePass.dispose()
    main.dispose()
    mips.forEach((k) => k.dispose())
  }
  return { settings, render, dispose, main, mips }
}
