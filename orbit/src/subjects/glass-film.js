import {T,mesh} from '../../../src/core.js'

// Write the frontmost material point once. Expensive recursive optical
// transport then scales with visible pixels instead of the area of all
// the overlapping triangles of the shattered pile.
export function glassFilm(stage,high,parent,uniforms,shader){
  const {r,camera,lens}=stage
  const target=new T.WebGLRenderTarget(1,1,{
    type:T.HalfFloatType,count:2,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
    minFilter:T.NearestFilter,magFilter:T.NearestFilter
  })
  const m=new T.ShaderMaterial({
    uniforms:{glassParts:uniforms.glassParts},glslVersion:T.GLSL3,
    vertexShader:`
      uniform sampler2D glassParts;
      in vec3 rest;
      in vec2 tag;
      in float fragmentId;
      in float crease;
      out vec4 surface;
      out vec3 localP;
      flat out float id;
      void main(){
        int row=int(fragmentId);
        vec4 A=texelFetch(glassParts,ivec2(0,row),0);
        vec4 B=texelFetch(glassParts,ivec2(1,row),0);
        vec4 C=texelFetch(glassParts,ivec2(2,row),0);
        mat3 R=transpose(mat3(A.xyz,B.xyz,C.xyz));
        vec3 p=R*position+vec3(A.w,B.w,C.w);
        surface=vec4(normalMatrix*R*normal,crease*.002);
        localP=rest;
        id=(1.+fragmentId)*(tag.y>.5?-1.:1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      in vec4 surface;
      in vec3 localP;
      flat in float id;
      layout(location=0) out vec4 ref;
      layout(location=1) out vec4 detail;
      void main(){
        ref=vec4(localP,id);
        detail=surface;
      }`
  })
  const view=new T.Mesh(high.g,m)
  view.frustumCulled=false
  const film=mesh(parent,new T.PlaneGeometry(2,2),shader)
  film.frustumCulled=film.castShadow=film.receiveShadow=false
  const key=shader.customProgramCacheKey(),compile=shader.onBeforeCompile
  shader.customProgramCacheKey=()=>key+'-film'
  shader.onBeforeCompile=s=>{
    const vertex=s.vertexShader
    compile(s)
    s.vertexShader=vertex.replace('#include <project_vertex>',`
      #include <project_vertex>
      gl_Position=vec4(position.xy,0.,1.);`)
    Object.assign(s.uniforms,{
      frontFace:{value:target.textures[0]},frontRelief:{value:target.textures[1]},
      faceDepth:{value:target.depthTexture},clipToView:{value:camera.projectionMatrixInverse},
      cameraWorld:{value:camera.matrixWorld}
    })
    s.fragmentShader=s.fragmentShader.replace('void main() {',`
      uniform sampler2D frontFace;
      uniform sampler2D frontRelief;
      uniform highp sampler2D faceDepth;
      uniform mat4 clipToView;
      uniform mat4 cameraWorld;
      void main() {
        ivec2 px=ivec2(gl_FragCoord.xy);
        float distanceZ=texelFetch(faceDepth,px,0).r;
        if(distanceZ>=1.)discard;
        vec4 point=texelFetch(frontFace,px,0);
        vec4 relief=texelFetch(frontRelief,px,0);
        vec2 ndc=gl_FragCoord.xy/vec2(textureSize(faceDepth,0))*2.-1.;
        vec4 eye=clipToView*vec4(ndc,distanceZ*2.-1.,1.);
        vec3 cam=-eye.xyz/eye.w;
        vec3 sceneP=cameraPosition-mat3(cameraWorld)*cam;
        float part=abs(point.w)-1.;
        vec3 rec=vec3(part,plate(int(part),3).y,step(point.w,0.));
        gl_FragDepth=distanceZ;
        #define vRest point.xyz
        #define vEdge relief.www
        #define vIndex rec
        #define vNormal relief.xyz
        #define vWorldPosition sceneP
        #define vViewPosition cam
    `)
  }
  function prepare(use){
    film.visible=use
    if(!use)return
    const {width,height}=lens.buffer
    if(width!==target.width||height!==target.height)target.setSize(width,height)
    const rt=r.getRenderTarget()
    try{
      r.setRenderTarget(target);r.render(view,camera)
    }finally{r.setRenderTarget(rt)}
  }
  return {film,prepare,dispose(){m.dispose();target.dispose()}}
}
