import * as T from 'three'

const vertexShader = `
varying vec2 st;
void main(){
 st=uv;
 gl_Position=vec4(position.xy,0.,1.);
}`

const fragmentShader = `
varying vec2 st;
uniform sampler2D picture,depthMap;
uniform mat4 invProjection;
uniform vec2 stepSize;
vec3 viewPoint(vec2 p){
 float z=texture2D(depthMap,p).r;
 vec4 v=invProjection*vec4(2.*vec3(p,z)-1.,1.);
 return v.xyz/v.w;
}
float ambient(vec3 p){
 vec3 n=normalize(cross(dFdx(p),dFdy(p)));
 if(!(dot(n,n)>.9))return 1.;
 float occ=0.,count=0.;
 float theta=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
 vec2 dir=vec2(cos(theta),sin(theta));
 mat2 spiral=mat2(-.737369,-.67549,.67549,-.737369);
 float width=.205/(max(.35,-p.z)*invProjection[1][1]);
 for(int j=0;j<22;j++){
    float k=(float(j)+.55)/22.;
    vec2 u=st+vec2(stepSize.x/stepSize.y,1.)*dir*width*.59*k*(.67+.33*k);
    vec3 v=viewPoint(u)-p;
    float d=max(.0001,length(v));
    float cosine=dot(n,v)/d;
    float limit=.69+.31*(1.-k);
    occ+=(1.-smoothstep(.017,.208,d))*max(0.,cosine-.057)*limit;
    count+=limit;
    dir=spiral*dir;
 }
 return exp(-3.91*occ/count);
}
void main(){
 vec3 c=texture2D(picture,st).rgb;
 float z=texture2D(depthMap,st).r;
 vec3 p=viewPoint(st);
 vec3 dx=dFdx(p),dy=dFdy(p);
 if(z>=.999975){
   gl_FragColor=vec4(c,1.);return;
 }
 float occ=ambient(p);
 gl_FragColor=vec4(c*occ,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 float edge=smoothstep(.013,.095,max(abs(dx.z),abs(dy.z)));
 float glow=clamp(max(c.r,max(c.g,c.b)),0.,2.);
 gl_FragColor.rgb+=.052*edge*max(.0,glow-.61);
 gl_FragColor.a=1.;
}
`

export function finishStudio(renderer) {
  const supported = renderer.extensions.has('EXT_color_buffer_float')
  const target = new T.WebGLRenderTarget(2, 2, {
    samples: Math.min(4, renderer.capabilities.maxSamples),
    type: supported ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(2, 2, T.UnsignedIntType),
  })
  const u = {
    stepSize: { value: new T.Vector2() },
    invProjection: { value: null },
    picture: { value: target.texture },
    depthMap: { value: target.depthTexture },
  }
  const mat = new T.ShaderMaterial({
    uniforms: u,
    vertexShader,
    fragmentShader,
    depthWrite: false,
    depthTest: false,
  })
  const screen = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
  screen.frustumCulled = false
  const ortho = new T.OrthographicCamera()
  function render(scene, camera) {
    const { width, height } = renderer.domElement
    target.setSize(width, height)
    u.stepSize.value.set(1 / width, 1 / height)
    u.invProjection.value = camera.projectionMatrixInverse
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.render(screen, ortho)
  }
  function dispose() {
    screen.geometry.dispose()
    mat.dispose()
    target.dispose()
  }
  return { render, dispose, target }
}
